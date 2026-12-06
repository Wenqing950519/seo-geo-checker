// 壞味道守門的自我檢查：守門仍接在 npm test 與 CI 上，設定沒有比標準寬鬆，而且豁免沒有變多。
// 規則見 AGENTS.md 或 README 的「壞味道守門」。這支程式各 repo 內容相同，不寫任何一個 repo 專屬的路徑。
//
//   node scripts/smell-gate.mjs                 比對現況與 smell-budget.json
//   node scripts/smell-gate.mjs --base <ref>    另外確認預算沒有比 <ref> 寬鬆（CI 用 origin/<預設分支>）
//   node scripts/smell-gate.mjs --write         現況比預算少時，把預算下修到現況
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BUDGET_FILE = 'smell-budget.json';
const DEFAULT_TOOLS = ['eslint', 'jscpd', 'knip'];
// 標準規則集與門檻。設定檔少了任何一條、沒有設成 error，或門檻寫得比這裡寬，都算放寬。
const MECHANICAL_RULES = [
  'no-unused-vars', 'no-unused-private-class-members', 'no-useless-assignment', 'no-useless-return', 'no-useless-catch',
  'no-empty', 'no-warning-comments', 'no-restricted-globals', 'no-var', 'prefer-const', 'eqeqeq', 'no-duplicate-imports',
];
const STRUCTURAL_LIMITS = {
  complexity: 20, 'max-depth': 4, 'max-params': 5, 'max-nested-callbacks': 4, 'max-lines-per-function': 120, 'max-lines': 800,
};
// 不是結構性規則、但修起來要補型別的既有債務：可以登記在基準檔，同樣只能減少。
const BASELINE_DEBT_RULES = ['no-explicit-any'];
const JSCPD_LIMITS = { minTokens: 70, minLines: 8 };
const RUFF_CONFIG_FILES = ['ruff.toml', '.ruff.toml', 'pyproject.toml'];
const RUFF_MAX_COMPLEXITY = 20;
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|css)$/;
const PACKAGE_RUN = String.raw`\b(?:p?npm|yarn|bun)\b[^\n&|;]*?\s`;
const args = process.argv.slice(2);
const failures = [];

// 設定檔可以用整行的 // 註解寫下豁免原因。
const stripLineComments = (text) => text.replace(/^\s*\/\/.*$/gm, '');
const parseJson = (text) => JSON.parse(stripLineComments(text));
const readJson = (file) => parseJson(readFileSync(file, 'utf8'));
const countQuoted = (list) => (list.match(/['"`][^'"`]+['"`]/g) || []).length;

// jscpd 讀到帶註解的設定檔會安靜地改用預設值，所以這個檔必須是純 JSON。
function readStrictJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    failures.push(`${file} 必須是不含註解的純 JSON，否則工具會忽略它。`);
    return {};
  }
}
const countMatches = (text, pattern) => (text.match(pattern) || []).length;
const git = (gitArgs) => execFileSync('git', gitArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });

// 基準檔只收結構性規則與上面列出的既有債務；其他規則的問題要直接修掉，不能登記。
function measureSuppressions() {
  const totals = {};
  if (!existsSync('eslint-suppressions.json')) return totals;
  for (const rules of Object.values(readJson('eslint-suppressions.json'))) {
    for (const [rule, { count }] of Object.entries(rules)) totals[rule] = (totals[rule] || 0) + count;
  }
  for (const rule of Object.keys(totals)) {
    const name = rule.replace(/^@?[\w-]+\//, '');
    if (!Object.hasOwn(STRUCTURAL_LIMITS, name) && !BASELINE_DEBT_RULES.includes(name)) {
      failures.push(`eslint-suppressions.json 只能登記結構性規則，不能登記「${rule}」：這類問題要直接修掉。`);
    }
  }
  return totals;
}

// 找出設定檔裡把某條規則設成 error 的每一處；結構性規則同時取出寫在後面的門檻數字。
const ruleAtError = (rule) => new RegExp(
  `(?<![\\w-])${rule}['"\`]?\\s*:\\s*\\[?\\s*['"\`]error['"\`](?:\\s*,\\s*(?:\\{[^}]*?\\bmax\\s*:\\s*)?(\\d+))?`, 'g');

function checkEslintConfig(eslint) {
  if (!/noInlineConfig:\s*true/.test(eslint)) failures.push('eslint.config.mjs 必須設定 linterOptions.noInlineConfig: true。');
  if (/noInlineConfig:\s*false/.test(eslint)) failures.push('eslint.config.mjs 不得在任何區塊把 noInlineConfig 設回 false。');
  for (const rule of MECHANICAL_RULES) {
    if (!ruleAtError(rule).test(eslint)) failures.push(`eslint.config.mjs 必須以 error 啟用 ${rule}。`);
  }
  for (const [rule, limit] of Object.entries(STRUCTURAL_LIMITS)) {
    const settings = [...eslint.matchAll(ruleAtError(rule))];
    if (!settings.length) failures.push(`eslint.config.mjs 必須以 error 啟用 ${rule}，門檻 ${limit}。`);
    for (const [, threshold] of settings) {
      if (threshold === undefined || Number(threshold) > limit) {
        failures.push(`eslint.config.mjs 的 ${rule} 必須明寫門檻，而且不得高於 ${limit}（現在是 ${threshold ?? '沒有寫'}）。`);
      }
    }
  }
}

// knip 的豁免可以寫在任何一層（workspaces 底下也算）：ignore 開頭的選項、exclude、tags，以及 rules 裡不是 error 的項目。
function countKnipExemptions(node, key = '') {
  const size = (value) => (Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : value ? 1 : 0);
  if (key.startsWith('ignore') || key === 'exclude' || key === 'tags') return size(node);
  if (!node || typeof node !== 'object' || Array.isArray(node)) return 0;
  if (key === 'rules') return Object.values(node).filter((level) => level !== 'error').length;
  return Object.entries(node).reduce((total, [name, value]) => total + countKnipExemptions(value, name), 0);
}

// jscpd 與 knip 都認得寫在程式裡的豁免記號（ESLint 的已由 noInlineConfig 擋掉）。逐檔數出來，和設定檔裡的豁免一樣不能變多。
function measureInlineMarkers() {
  const counts = { 'jscpd-inline-ignores': 0, 'knip-inline-tags': 0 };
  let listed;
  try {
    listed = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  } catch {
    failures.push('git ls-files 無法列出原始碼，沒辦法檢查寫在程式裡的豁免記號。');
    return counts;
  }
  const self = fileURLToPath(import.meta.url);
  for (const file of listed.split('\0')) {
    if (!SOURCE_FILE.test(file) || !existsSync(file) || path.resolve(file) === self) continue;
    const text = readFileSync(file, 'utf8');
    counts['jscpd-inline-ignores'] += countMatches(text, /jscpd:ignore-start/g);
    // knip 只認 JSDoc 註解裡的標籤，所以只數 /** … */ 裡面的。
    for (const block of text.match(/\/\*\*[\s\S]*?\*\//g) || []) counts['knip-inline-tags'] += countMatches(block, /(?:^|[\s*])@(?:public|beta)\b/gm);
  }
  return counts;
}

// ruff（Python）的豁免：全域 ignore、exclude，以及 per-file-ignores 每個檔案關掉的每條規則。
function measureRuffExemptions() {
  const file = RUFF_CONFIG_FILES.find((name) => existsSync(name) && /^\s*(?:\[tool\.ruff|\[lint|select\s*=)/m.test(readFileSync(name, 'utf8')));
  if (!file) {
    failures.push('找不到 ruff 的設定（ruff.toml，或 pyproject.toml 的 [tool.ruff]）。');
    return 0;
  }
  const toml = readFileSync(file, 'utf8').replace(/^\s*#.*$/gm, '');
  const complexity = toml.match(/max-complexity\s*=\s*(\d+)/);
  if (!complexity || Number(complexity[1]) > RUFF_MAX_COMPLEXITY) {
    failures.push(`${file} 的 max-complexity 必須明寫，而且不得高於 ${RUFF_MAX_COMPLEXITY}。`);
  }
  const lists = [...toml.matchAll(/^\s*(?:extend-)?(?:ignore|exclude)\s*=\s*\[([^\]]*)\]/gm)];
  const perFile = [...toml.matchAll(/^\s*"[^"\n]+"\s*=\s*\[([^\]]*)\]/gm)];
  return [...lists, ...perFile].reduce((total, [, list]) => total + countQuoted(list), 0);
}

// 只讀設定檔的文字，不載入外掛：ignores 陣列裡的每個路徑、每條被關掉或降級的規則都算一筆豁免。
function measureExemptions(tools) {
  const eslint = stripLineComments(readFileSync('eslint.config.mjs', 'utf8'));
  checkEslintConfig(eslint);
  const exemptions = {
    'eslint-ignores': [...eslint.matchAll(/\b(?:ignores:|globalIgnores\()\s*\[([^\]]*)\]/g)].reduce((total, [, list]) => total + countQuoted(list), 0),
    'eslint-rules-off': countMatches(eslint, /:\s*\[?\s*(['"`]off['"`]|0\b)/g),
    'eslint-rules-warn': countMatches(eslint, /:\s*\[?\s*(['"`]warn['"`]|1\b)/g),
    'eslint-ignore-patterns': countMatches(eslint, /\b\w*IgnorePattern\b/g),
  };

  if (existsSync('.jscpd.json')) {
    const jscpd = readStrictJson('.jscpd.json');
    exemptions['jscpd-ignores'] = (jscpd.ignore || []).length + (jscpd.ignorePattern || []).length;
    if (jscpd.threshold !== 0) failures.push('.jscpd.json 的 threshold 必須是 0。');
    for (const [option, limit] of Object.entries(JSCPD_LIMITS)) {
      if (!(jscpd[option] <= limit)) failures.push(`.jscpd.json 的 ${option} 必須明寫，而且不得高於 ${limit}。`);
    }
  } else if (tools.includes('jscpd')) {
    failures.push('找不到 .jscpd.json：jscpd 的門檻必須寫在這個檔案。');
  }

  const knipFile = ['knip.json', 'knip.jsonc'].find((file) => existsSync(file));
  if (knipFile) exemptions['knip-ignores'] = countKnipExemptions(readJson(knipFile));
  if (tools.includes('ruff')) exemptions['ruff-ignores'] = measureRuffExemptions();
  return { ...exemptions, ...measureInlineMarkers() };
}

function checkWiring(tools) {
  const scripts = readJson('package.json').scripts || {};
  const lint = scripts.lint || '';
  for (const tool of [...tools, 'smell-gate.mjs']) {
    if (!lint.includes(tool)) failures.push(`package.json 的 lint 指令必須執行 ${tool}。`);
  }
  if (tools.includes('ruff') && !lint.includes('--ignore-noqa')) {
    failures.push('lint 指令裡的 ruff 必須加 --ignore-noqa，行內 noqa 才會無效。');
  }
  if (!new RegExp(`${PACKAGE_RUN}lint(?![\\w:.-])`).test(`${scripts.pretest || ''} ${scripts.test || ''}`)) {
    failures.push('npm test 必須先執行 npm run lint（寫在 pretest 或 test）。');
  }
  const workflows = '.github/workflows';
  const ci = existsSync(workflows)
    ? readdirSync(workflows).map((name) => readFileSync(path.join(workflows, name), 'utf8')).join('\n')
    : '';
  // 比對預設分支而不是前一個提交：一次推多個提交時，放寬藏在前面的提交也查得到。
  if (!/smell-gate\.mjs --base origin\/[\w./-]+/.test(ci)) failures.push('CI 必須執行 node scripts/smell-gate.mjs --base origin/<預設分支>。');
  if (!new RegExp(`${PACKAGE_RUN}(?:test|lint)(?![\\w:.-])`).test(ci)) failures.push('CI 必須執行 npm test 或 npm run lint，守門才會在 CI 上跑。');
}

function compare(label, actual, budget, { exact }) {
  for (const key of new Set([...Object.keys(actual), ...Object.keys(budget)])) {
    const now = actual[key] || 0;
    const allowed = budget[key] || 0;
    if (now > allowed) failures.push(`${label}「${key}」從 ${allowed} 變成 ${now}：不得新增豁免，請修掉壞味道本身。`);
    else if (exact && now < allowed) failures.push(`${label}「${key}」已降到 ${now}，請執行 node scripts/smell-gate.mjs --write 下修預算（原為 ${allowed}）。`);
  }
}

function compareAll(label, current, reference, options) {
  compare(`${label}基準`, current.suppressions, reference.suppressions, options);
  compare(`${label}豁免`, current.exemptions, reference.exemptions, options);
}

function writeBudget(actual, previous) {
  if (previous) compareAll('', actual, previous, { exact: false });
  if (failures.length) return;
  writeFileSync(BUDGET_FILE, `${JSON.stringify({ tools: previous?.tools || DEFAULT_TOOLS, ...actual }, null, 2)}\n`);
  console.log(`已寫入 ${BUDGET_FILE}`);
}

// 基準提交讀不到時不能當成「沒有舊預算」放行：只有提交存在、裡面確實沒有預算檔，才略過比較。
function readBaseBudget(ref) {
  if (!ref || ref.startsWith('--')) {
    failures.push('--base 後面要接基準提交，例如 origin/main。');
    return null;
  }
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    failures.push(`找不到基準提交 ${ref}，無法確認預算沒有放寬（CI 的 checkout 要設 fetch-depth: 0 才拿得到預設分支）。`);
    return null;
  }
  // 用目錄清單判斷基準提交有沒有預算檔：不含檔案內容的精簡 checkout 也查得到。
  if (!git(['ls-tree', '--name-only', ref, '--', BUDGET_FILE]).trim()) {
    console.log(`${ref} 還沒有 ${BUDGET_FILE}，略過與基準提交的比較。`);
    return null;
  }
  // 有檔卻讀不到（精簡 checkout 沒有先把它抓下來）不能當成沒有，否則預算被改時剛好查不到。
  try {
    return parseJson(git(['show', `${ref}:./${BUDGET_FILE}`]));
  } catch {
    failures.push(`${ref} 有 ${BUDGET_FILE} 但讀不到內容，無法確認預算沒有放寬（精簡 checkout 要先把這個檔抓下來）。`);
    return null;
  }
}

function checkAgainstBase(budget, ref) {
  const base = readBaseBudget(ref);
  if (!base) return;
  compareAll(`相對 ${ref} 的`, budget, base, { exact: false });
  for (const tool of base.tools) {
    if (!budget.tools.includes(tool)) failures.push(`守門工具 ${tool} 被移除了。`);
  }
}

const budget = existsSync(BUDGET_FILE) ? readJson(BUDGET_FILE) : null;
const actual = { suppressions: measureSuppressions(), exemptions: measureExemptions(budget?.tools || DEFAULT_TOOLS) };
if (args.includes('--write')) {
  writeBudget(actual, budget);
} else if (!budget) {
  failures.push(`找不到 ${BUDGET_FILE}：第一次建立時執行 node scripts/smell-gate.mjs --write。`);
} else {
  checkWiring(budget.tools);
  compareAll('', actual, budget, { exact: true });
  if (args.includes('--base')) checkAgainstBase(budget, args[args.indexOf('--base') + 1]);
}

if (failures.length) {
  console.error(`壞味道守門沒過：\n${failures.map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log('壞味道守門：通過。');
