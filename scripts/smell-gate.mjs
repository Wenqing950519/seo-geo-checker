// 壞味道守門的自我檢查：守門仍接在 npm test 與 CI 上，而且豁免沒有變多。
// 規則見 AGENTS.md「壞味道守門」。
//
//   node scripts/smell-gate.mjs                 比對現況與 smell-budget.json
//   node scripts/smell-gate.mjs --base <ref>    另外確認預算沒有比 <ref> 寬鬆
//   node scripts/smell-gate.mjs --write         現況比預算少時，把預算下修到現況
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BUDGET_FILE = 'smell-budget.json';
const DEFAULT_TOOLS = ['eslint', 'jscpd', 'knip'];
const args = process.argv.slice(2);
const failures = [];

// 設定檔可以用整行的 // 註解寫下豁免原因。
const stripLineComments = (text) => text.replace(/^\s*\/\/.*$/gm, '');
const parseJson = (text) => JSON.parse(stripLineComments(text));
const readJson = (file) => parseJson(readFileSync(file, 'utf8'));
const countQuoted = (list) => (list.match(/['"`][^'"`]+['"`]/g) || []).length;

function measureSuppressions() {
  const totals = {};
  if (!existsSync('eslint-suppressions.json')) return totals;
  for (const rules of Object.values(readJson('eslint-suppressions.json'))) {
    for (const [rule, { count }] of Object.entries(rules)) totals[rule] = (totals[rule] || 0) + count;
  }
  return totals;
}

// 只讀設定檔的文字，不載入外掛：ignores 陣列裡的每個路徑、每條被關掉的規則都算一筆豁免。
function measureExemptions() {
  const eslint = stripLineComments(readFileSync('eslint.config.mjs', 'utf8'));
  if (!/noInlineConfig:\s*true/.test(eslint)) failures.push('eslint.config.mjs 必須設定 linterOptions.noInlineConfig: true。');
  const exemptions = {
    'eslint-ignores': [...eslint.matchAll(/\bignores:\s*\[([^\]]*)\]/g)].reduce((total, [, list]) => total + countQuoted(list), 0),
    'eslint-rules-off': (eslint.match(/:\s*\[?\s*(['"]off['"]|0\b)/g) || []).length,
  };

  if (existsSync('.jscpd.json')) {
    const jscpd = readJson('.jscpd.json');
    exemptions['jscpd-ignores'] = (jscpd.ignore || []).length;
    if (jscpd.threshold !== 0) failures.push('.jscpd.json 的 threshold 必須是 0。');
  }

  const knipFile = ['knip.json', 'knip.jsonc'].find((file) => existsSync(file));
  if (knipFile) {
    exemptions['knip-ignores'] = Object.entries(readJson(knipFile))
      .filter(([key, value]) => key.startsWith('ignore') && Array.isArray(value))
      .reduce((total, [, value]) => total + value.length, 0);
  }
  return exemptions;
}

function checkWiring(tools) {
  const scripts = readJson('package.json').scripts || {};
  const lint = scripts.lint || '';
  for (const tool of [...tools, 'smell-gate.mjs']) {
    if (!lint.includes(tool)) failures.push(`package.json 的 lint 指令必須執行 ${tool}。`);
  }
  if (!`${scripts.pretest || ''} ${scripts.test || ''}`.includes('npm run lint')) {
    failures.push('npm test 必須先執行 npm run lint（寫在 pretest 或 test）。');
  }
  const workflows = '.github/workflows';
  const ci = existsSync(workflows)
    ? readdirSync(workflows).map((name) => readFileSync(path.join(workflows, name), 'utf8')).join('\n')
    : '';
  if (!ci.includes('smell-gate.mjs --base')) failures.push('CI 必須執行 node scripts/smell-gate.mjs --base <基準提交>。');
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

function writeBudget(actual) {
  const previous = existsSync(BUDGET_FILE) ? readJson(BUDGET_FILE) : null;
  if (previous) compareAll('', actual, previous, { exact: false });
  if (failures.length) return;
  writeFileSync(BUDGET_FILE, `${JSON.stringify({ tools: previous?.tools || DEFAULT_TOOLS, ...actual }, null, 2)}\n`);
  console.log(`已寫入 ${BUDGET_FILE}`);
}

function readBaseBudget(ref) {
  try {
    return parseJson(execFileSync('git', ['show', `${ref}:${BUDGET_FILE}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    console.log(`${ref} 還沒有 ${BUDGET_FILE}，略過與基準提交的比較。`);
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

const actual = { suppressions: measureSuppressions(), exemptions: measureExemptions() };
if (args.includes('--write')) {
  writeBudget(actual);
} else {
  const budget = readJson(BUDGET_FILE);
  checkWiring(budget.tools);
  compareAll('', actual, budget, { exact: true });
  if (args.includes('--base')) checkAgainstBase(budget, args[args.indexOf('--base') + 1]);
}

if (failures.length) {
  console.error(`壞味道守門沒過：\n${failures.map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log('壞味道守門：通過。');
