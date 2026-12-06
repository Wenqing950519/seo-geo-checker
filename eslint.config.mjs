// 壞味道守門。規則與處理方式見 AGENTS.md「壞味道守門」。
// 既有的結構性問題記在 eslint-suppressions.json，只能減少，不能新增。
import js from '@eslint/js';
import html from 'eslint-plugin-html';
import globals from 'globals';

// 機械式壞味道：一律為錯誤，不設基準。
const mechanical = {
  'no-unused-vars': ['error', { vars: 'all', args: 'after-used', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-unused-private-class-members': 'error',
  'no-useless-assignment': 'error',
  'no-useless-return': 'error',
  'no-useless-catch': 'error',
  'no-empty': ['error', { allowEmptyCatch: false }],
  'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'hack', 'xxx'], location: 'anywhere' }],
  // alert() 幾乎都是除錯遺留；confirm() 與 prompt() 是刻意的互動（例如刪除前的確認），不擋。
  'no-restricted-globals': ['error', { name: 'alert', message: '不要留下 alert()；需要提示就用頁面上的元件。' }],
  'no-var': 'error',
  'prefer-const': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-duplicate-imports': 'error',
  // 輸入驗證本來就要比對控制字元，這條規則在此只會誤報。
  'no-control-regex': 'off',
};

// 結構性壞味道：新程式一律受限；既有超標者列在 eslint-suppressions.json。
const structural = {
  complexity: ['error', 20],
  'max-depth': ['error', 4],
  'max-params': ['error', 5],
  'max-nested-callbacks': ['error', 4],
  'max-lines-per-function': ['error', { max: 120, skipBlankLines: true, skipComments: true }],
  'max-lines': ['error', { max: 800, skipBlankLines: true, skipComments: true }],
};

export default [
  // dist/ 是 npm run build 的產物，.wrangler/ 是 wrangler 的本機狀態，問題要回來源修。
  // research/ 是研究原始資料與凍結的研究程式（含各波 provenance 的原始碼快照），依研究標準保持位元組不變。
  // .agents/skills/geo-whitepaper-research/scripts/ 是白皮書批次的正式入口：各波 protocol.json 記錄它的
  // SHA-256，多支測試以原文比對它的契約，而且它會呼叫付費 API、無法執行驗證，視同凍結的研究程式。
  // home.html 與 brand.html 是正式網域的回復路徑，內容由測試釘住，2026-12-06 清理時規定不得修改；
  // 兩頁共 6 筆，其中 5 筆是只被行內 onclick 呼叫的函式，ESLint 看不到 HTML 屬性裡的呼叫。
  {
    ignores: [
      'node_modules/',
      'dist/',
      '.wrangler/',
      'research/',
      '.agents/skills/geo-whitepaper-research/scripts/',
      'apps/web/public/home.html',
      'apps/web/public/brand.html',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    // 不接受行內 eslint-disable：豁免只能寫在本檔或 eslint-suppressions.json，才看得見。
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
    rules: { ...mechanical, ...structural },
  },
  {
    // package.json 沒有 "type"，所以 .js 與 .cjs 都是 CommonJS。
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Cloudflare Worker 入口以 ES module 撰寫，執行環境是 workerd。
    files: ['services/cloudflare/audit/src/**/*.{js,mjs}', 'services/cloudflare/pages/worker.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.serviceworker } },
  },
  {
    // 首頁載入的 analytics.js 同時支援瀏覽器與 Node 測試（UMD）。
    files: ['apps/web/public/**/*.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // 手寫頁面的內嵌腳本一樣要檢查。dataLayer 由頁首的 Google Analytics 片段掛在 window 上。
    files: ['apps/web/public/**/*.html'],
    plugins: { html },
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, dataLayer: 'readonly' } },
  },
  {
    // Playwright 把 waitForFunction 的回呼送進受測頁面執行，document 是那一頁的全域。
    files: ['packages/crawler/browser-fetch-v2.js'],
    languageOptions: { globals: { document: 'readonly' } },
  },
  {
    // 測試以案例堆疊為主，檔案與函式長度不設限；其餘規則照常。
    files: ['tests/**/*.{js,mjs,cjs}'],
    rules: { 'max-lines': 'off', 'max-lines-per-function': 'off', 'max-nested-callbacks': 'off' },
  },
];
