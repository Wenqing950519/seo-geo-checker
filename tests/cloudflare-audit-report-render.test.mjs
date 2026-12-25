import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

// Report pages and Markdown downloads used to cold-start the Playwright container just to turn
// stored JSON into HTML. That rendering is plain JavaScript, so it lives in its own module that
// the audit Worker imports directly; only audits still need the container (2026-11-15 cost check).

const require = createRequire(import.meta.url);
const render = require("../apps/web/report/report-render.js");
for (const name of ["normalizeReportForClient", "reportHtml", "reportMarkdown"]) {
  assert.equal(typeof render[name], "function", `report-render.js must export ${name}`);
}

const report = render.normalizeReportForClient({
  id: "real_lite_md", method: "mcac", url: "https://www.example-noodle.tw/", finalUrl: "https://www.example-noodle.tw/",
  requestedUrl: "https://example-noodle.tw/", createdAt: "2026-10-20T00:00:00Z", mcac: { probes: [] }
});
assert.match(render.reportHtml(report), /<\/html>/i);
assert.match(render.reportHtml(report), /G-CBTTKVLT82/, "report page keeps the GA tag");
const header = render.reportHtml(report).match(/<header class="gc-header">[\s\S]*?<\/header>/)?.[0] || "";
assert.ok(header.includes('<img src="https://geocheck.lslabs.tw/entry/favicon.svg?v=geocheck-1" alt="" width="40" height="40">GeoCheck'));
assert.doesNotMatch(header, /brand-wordmark|gc-brand__product/);
assert.ok(header.includes('href="https://lslabs.tw/"'));
assert.ok(header.includes('onclick="window.print()"'));
assert.match(render.reportMarkdown(report), /AI 能見度檢測單/);

// The Node server keeps serving the same functions instead of a second copy.
const server = await readFile("services/api/server.js", "utf8");
assert.match(server, /require\("\.\.\/\.\.\/apps\/web\/report\/report-render\.js"\)/);
assert.doesNotMatch(server, /function realLiteReportHtml\(/, "render code must not be duplicated in server.js");

const worker = await readFile("services/cloudflare/audit/src/worker.js", "utf8");
assert.doesNotMatch(worker, /RENDER_CONTAINER/, "report routes must not wake the audit container");
assert.doesNotMatch(worker, /render-markdown|"\/render"/);

classicReportCases();
console.log("cloudflare audit report render tests passed");

// The Classic (AI Trust Index) report page and its Markdown download. The page is pinned twice:
// by the fragments a reader would look for, and by a digest of the whole document, so a change
// anywhere in the markup shows up. createdAt is unparseable in the digest fixtures because the
// formatted time depends on the runtime's locale data.
function classicReportCases() {
  const classic = {
    id: "real_lite_classic<&>", url: "https://www.example-noodle.tw/menu?a=1&b=2", createdAt: "not a date", algorithmVersion: "3.0.0",
    homepage: { crawlQuality: { status: "partial", robotsReadable: true } },
    representativePages: [{ crawlQuality: { scorable: true } }, { crawlQuality: { scorable: false } }, {}],
    audit: {
      score: { value: 62, label: "穩定", evidence_status: "measured", site_readiness_value: 71, algorithm_version: "ai-trust-1.0.0", summary_zh: "AI 有一定機會提到你。",
        breakdown: { answer_adoption: { value: 50 }, source_evidence: { value: null } }, denominator: { total_runs: 4, valid_runs: 3 } },
      perplexity_observation: { measuredQueryCount: 3, queryCount: 4, mentionRate: 50, citationRate: 25, observations: [
        { query: "台北 <牛肉麵> 推薦", brandMentioned: true, firstPartyCited: true, answer: "範例牛肉麵 & 其他店家", sourceDomains: ["example-noodle.tw", "food.example"] },
        { query: "大安區 牛肉麵", brandMentioned: true, firstPartyCited: false },
        { brandMentioned: false, firstPartyCited: false, sourceDomains: [] }
      ] },
      authority_evidence: { entityGrounded: true, matchedExternalDomains: ["news.example", "food.example", "a.example", "b.example", "c.example"] },
      technical_seo: { issues: [
        { severity: "high", check: "Googlebot access", detail_zh: "網站設定擋住了 Google。", impact_zh: "Google 找不到你。" },
        { severity: "medium", check: "Sitemap", detail_zh: "沒有網站地圖。", impact_zh: "找不齊重要頁面。" },
        { severity: "low", check: "Canonical", detail_zh: "沒有指定主要網址。" },
        { severity: "urgent", check: "Unlisted check", detail_zh: "清單外的項目。" },
        { severity: "high", check: "Homepage fetchability", detail_zh: "讀不到首頁。", impact_zh: "AI 也讀不到。", target_zh: "圖片替代文字" },
        { severity: "high", check: "HTML title", detail_zh: "沒有標題。" },
        { severity: "medium", check: "Meta description", detail_zh: "沒有摘要。" },
        { severity: "medium", check: "Structured data", detail_zh: "沒有商家標記。" }
      ] },
      content_citeability: { gaps_zh: ["補上常見問答（FAQ）", "補上價格與菜單", "補上地址與交通", "補上評價或案例"] },
      priority_actions: [
        { type: "technical", target_zh: "首頁抓取與收錄設定", recommendation_zh: "拿掉 <noindex> 限制。" },
        { type: "Sitemap", target_zh: "sitemap.xml", recommendation_zh: "建立網站地圖。" },
        { type: "content", target_zh: "圖片替代文字" },
        { type: "positioning" },
        { type: "technical", target_zh: "第五項", recommendation_zh: "頁面只顯示前四項。" }
      ],
      limitations_zh: ["測試題目不含你的店名 <品牌>。", "這份報告是一次檢查。"]
    }
  };
  const unmeasured = {
    id: "real_lite_unmeasured", url: "https://example.com/", createdAt: "not a date", homepage: { crawlQuality: { status: "insufficient" } },
    audit: { score: { value: null, label: "目前無可用證據", evidence_status: "unknown", site_readiness_value: 55, breakdown: { answer_adoption: { value: 0 }, source_evidence: { value: 100 } }, denominator: { total_runs: 0, valid_runs: 0 } },
      authority_evidence: { entityGrounded: false } }
  };
  const bare = { url: "https://www.example.com/path" };
  const digest = (text) => createHash("sha256").update(text).digest("hex");
  // The page as a reader meets it: icons dropped, whitespace collapsed.
  const page = (value) => render.reportHtml(value).replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/ style="[^"]*"/g, "").replace(/\s+/g, " ");
  const count = (text, piece) => text.split(piece).length - 1;

  const full = page(classic);
  for (const piece of [
    '<meta name="robots" content="noindex,nofollow"/>', "G-CBTTKVLT82", "<title>GeoCheck — AI 信任值報告</title>",
    "受測網址：https://www.example-noodle.tw/menu?a=1&amp;b=2 · 檢測時間：—",
    '<div class="score-big-num">62</div> <div> <div>評級：AI 有一定機會提到你</div>',
    "現在愈來愈多人直接問 AI「有沒有推薦的店」。",
    "AI 回答裡有提到你的品牌 (占 65%)：<strong>50%</strong>", "AI 回答裡有引用你的官網 (占 35%)：<strong>資料不足</strong>",
    "這次一共問了 4 題，其中 3 題拿到可以判讀的回答。",
    '<div class="score-big-num">71 <span>/ 100</span></div> <div> <div>體質評級：優良（高可讀性）</div> <p>只讀到部分內容；另外成功讀取 1 個代表性內頁。</p>',
    "機器人存取 (robots.txt)：<strong>正常開放 (Pass)</strong>",
    "<span>情境問題 1</span> <strong>「台北 &lt;牛肉麵&gt; 推薦」</strong>",
    '<div><span class="status-pill success">提到品牌 (內文採用 ✓)</span></div> <div><span class="status-pill success">引用官網 (官方 URL ✓)</span></div>',
    '<br>範例牛肉麵 &amp; 其他店家</p> <div class="transcript-tag-box"> <span class="t-tag self">受測店家：主動採用 ✓</span> <span class="t-tag source">引述來源：example-noodle.tw、food.example</span>',
    '<span>情境問題 2</span> <strong>「大安區 牛肉麵」</strong>', "<br>AI 於檢索答案中直接提及受測品牌相關服務與特色。</p>",
    '<span>情境問題 3</span> <strong>「」</strong>', '<div><span class="status-pill muted">✕ 未明確採用品牌名</span></div> <div><span class="status-pill muted">✕ 未引用官網</span></div>',
    '<br>AI 於本次檢索中未將受測店家列為主要推薦，多提及同業品牌。</p> <div class="transcript-tag-box"> <span class="t-tag self">受測店家：未在正文被點名 ✕</span> <span class="t-tag source">引述來源：無外部引用記錄</span>',
    '<span class="chk-badge chk-fail">缺失</span> <div><b>robots.txt 存取權限</b><br><span>部分 AI 搜尋爬蟲存取受阻</span>',
    '<span class="chk-badge chk-warn">待修</span> <div><b>sitemap.xml 索引清單</b><br><span>網站地圖未設定或格式不全</span>',
    '<span class="chk-badge chk-fail">異常</span> <div><b>HTTP 伺服器響應速度</b><br><span>伺服器讀取異常或連線逾時</span>',
    '<span class="chk-badge chk-warn">待修</span> <div><b>首頁 Title 服務屬性</b>', '<span class="chk-badge chk-warn">待修</span> <div><b>Meta Description 說明</b>',
    '<span class="chk-badge chk-warn">待修</span> <div><b>規範網址與 OpenGraph</b>', '<span class="chk-badge chk-fail">缺失</span> <div><b>LocalBusiness 結構化資料</b>',
    '<span class="chk-badge chk-fail">缺失</span> <div><b>常見問答 (FAQ) 模組</b>', '<span class="chk-badge chk-warn">待修</span> <div><b>文字化服務與價格表</b>',
    '<span class="chk-badge chk-warn">待補</span> <div><b>地理位置與聯絡資訊</b>', '<span class="chk-badge chk-warn">待補</span> <div><b>顧客好評與客觀背書</b>',
    '<div class="auth-grid"> <div class="auth-card"> <strong>news.example</strong>',
    '<span class="action-tag">第 1 項 · 最優先 (P1)</span> <h3>首頁抓取與收錄設定</h3> <div>改善類別：網站設定</div> <p>拿掉 &lt;noindex&gt; 限制。</p>',
    "<strong>❌ 當前具體缺失：</strong> <p>網站設定擋住了 Google。</p> </div> <div class=\"diag-block impact\"> <strong>⚠️ 對 AI 推薦的負面影響：</strong> <p>Google 找不到你。</p>",
    // The second card finds its issue by check name, the third by target; the fourth has neither and takes the first issue.
    '<div class="action-card p2"> <div> <span class="action-tag">第 2 項 · 最優先 (P2)</span> <h3>sitemap.xml</h3> <div>改善類別：網站內容</div>',
    '<h3>圖片替代文字</h3> <div>改善類別：網站內容</div> <p></p>', "<p>讀不到首頁。</p>", "<strong>💡 具體改善方向：</strong> <p>依循規範補齊相關內容與標籤。</p>",
    '<div class="action-card p4"> <div> <span class="action-tag">第 4 項 · 最優先 (P4)</span> <h3>核心診斷項目</h3> <div>改善類別：品牌說明</div>',
    "<li>測試題目不含你的店名 &lt;品牌&gt;。</li><li>這份報告是一次檢查。</li>",
    'href="/report/real_lite_classic%3C%26%3E/markdown" data-track-action="download_report">下載這份報告</a>',
    'href="https://tally.so/r/obxVMX" target="_blank" rel="noopener" data-track-action="book_report_interpretation">找人幫你解讀報告</a>',
    'const analysisId="real_lite_classic<&>";', "recommendation_clicked"
  ]) assert.ok(full.includes(piece), `the Classic report page is missing: ${piece}`);
  assert.deepEqual([count(full, 'class="query-obs-card"'), count(full, 'class="auth-card"'), count(full, 'class="action-card p'), count(full, "chk-badge chk-pass"), count(full, "第五項")], [3, 4, 4, 0, 0]);
  assert.deepEqual([...full.matchAll(/<div class="auth-card"> <strong>([^<]*)<\/strong>/g)].map((match) => match[1]), ["news.example", "food.example", "a.example", "b.example"], "the first four distinct sources, matched domains first");

  // Nothing measured: no score, friendlier wording, every check passing, and the fallbacks for empty sections.
  const empty = page(unmeasured);
  for (const piece of [
    '<div class="score-big-num">—</div> <div> <div>評級：這次資料不足，暫不評分</div>', "這次沒有拿到足夠可判讀的 AI 回答，所以先不給分數。",
    "(占 65%)：<strong>0%</strong>", "(占 35%)：<strong>100%</strong>", "這次一共問了 0 題，其中 0 題拿到可以判讀的回答。",
    '<div class="score-big-num">55 <span>/ 100</span></div> <div> <div>體質評級：良好（內容可讀）</div> <p>幾乎讀不到內容；另外成功讀取 0 個代表性內頁。</p>',
    "機器人存取 (robots.txt)：<strong>受限或未知</strong>",
    '<div class="query-obs-card"><p>本次檢測尚未產出足夠的有效觀測題目。</p></div>',
    '<span class="chk-badge chk-pass">通過</span> <div><b>robots.txt 存取權限</b><br><span>未封鎖主串流 AI 搜尋爬蟲</span>',
    '<div class="auth-card"> <strong>店家官網 (example.com)</strong> <span>目前主要依據第一方官方網站進行基礎解析。</span>',
    '<div class="action-card p1"><p>目前暫無重大缺失需立即處理。</p></div>'
  ]) assert.ok(empty.includes(piece), `the unmeasured Classic report page is missing: ${piece}`);
  assert.deepEqual(["pass", "fail", "warn"].map((kind) => count(empty, `chk-badge chk-${kind}`)), [11, 0, 1]);
  const minimal = page(bare);
  for (const piece of ['<div class="score-big-num">—</div>', "(占 65%)：<strong>—</strong>", '<div class="score-big-num">— <span>/ 100</span></div> <div> <div>體質評級：待加強（讀取受限）</div> <p>這次沒有取得讀取結果；另外成功讀取 0 個代表性內頁。</p>',
    "<strong>店家官網 (example.com)</strong>", 'href="/report/undefined/markdown"', 'const analysisId="";']) assert.ok(minimal.includes(piece), `the bare Classic report page is missing: ${piece}`);
  // Labels outside the tables fall back: an unknown score label is shown as it is, an unknown crawl status as "no result".
  const odd = page({ ...bare, homepage: { crawlQuality: { status: "weird" } }, audit: { score: { label: "自訂評級", site_readiness_value: 49 } } });
  assert.ok(odd.includes("評級：自訂評級") && odd.includes("體質評級：待加強（讀取受限）") && odd.includes("<p>這次沒有取得讀取結果；"));
  // A real timestamp is shown in Taipei time, 24-hour.
  const stamped = "2026-10-20T00:00:00Z";
  assert.ok(render.reportHtml({ ...bare, createdAt: stamped }).includes(`檢測時間：${new Date(stamped).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })}`));
  // With no outside source to list, the page names the site's own host, so the URL must parse.
  assert.throws(() => render.reportHtml({ url: "not a url" }), { code: "ERR_INVALID_URL" });
  assert.ok(render.reportHtml({ url: "not a url", audit: { authority_evidence: { matchedExternalDomains: ["news.example"] } } }).includes("news.example"));

  assert.deepEqual([classic, unmeasured, bare].map((value) => digest(render.reportHtml(value))), [
    "f56b73ed43ee7c3a3d9fcecd030acbc495431ce8e9b981db7d3a96f0e2ae902b",
    "ea3c6c47d6455479a5b67279dd3245b0c3f5caafb17bdd2f020d4819cef43330",
    "94a0ea5aeeb1dece923beb72e634c9baa31ca628ce0adaa0212bc3d8c896b4d3"
  ]);

  // The Markdown download, whole.
  assert.equal(render.reportMarkdown(classic), `# 你的網站在 AI 搜尋裡的表現

- 網址：https://www.example-noodle.tw/menu?a=1&b=2
- 檢測時間：—
- 報告編號：real_lite_classic<&>
- 版本：ai-trust-1.0.0

## AI 信任值

- AI 信任值：62
- AI 回答裡有提到你的品牌：50%（占分數 65%）
- AI 回答裡有引用你的官網：資料不足（占分數 35%）
- 拿到可判讀回答的題數：3 / 4（沒拿到回答的題目不算 0 分）
- 網站基礎體質：71 / 100（不計入 AI 信任值）

AI 有一定機會提到你。

## 顧客這樣問的時候，AI 怎麼回答

下面這些問題都沒有寫出你的店名或品牌名，模擬顧客還不認識你時會怎麼問。

- 拿到回答的題數：3 / 4
- 有提到你的比例：50%
- 有連到你官網的比例：25%
- 網路上有沒有其他網站在談你：有找到
- 找到的相關網站：news.example、food.example、a.example、b.example、c.example

- 台北 <牛肉麵> 推薦：有提到你；有連到官網
- 大安區 牛肉麵：有提到你；沒有連到官網
- undefined：沒提到你；沒有連到官網

## 網站上建議修正的地方

- [最優先] Google 讀取權限：網站設定擋住了 Google。
- [建議處理] 網站地圖：沒有網站地圖。
- [有空再做] 主要網址設定：沒有指定主要網址。
- [建議處理] Unlisted check：清單外的項目。
- [最優先] 首頁能不能被讀取：讀不到首頁。
- [最優先] 頁面標題：沒有標題。
- [建議處理] 頁面摘要說明：沒有摘要。
- [建議處理] 商家資料標記：沒有商家標記。

## 網站內容還少了什麼

- 補上常見問答（FAQ）
- 補上價格與菜單
- 補上地址與交通
- 補上評價或案例

## 如果只做三件事，先做這些

- 第 1 件（網站設定）首頁抓取與收錄設定：拿掉 <noindex> 限制。
- 第 2 件（網站內容）sitemap.xml：建立網站地圖。
- 第 3 件（網站內容）圖片替代文字：undefined
- 第 4 件（品牌說明）undefined：undefined
- 第 5 件（網站設定）第五項：頁面只顯示前四項。

## 這份報告不能保證什麼

- 測試題目不含你的店名 <品牌>。
- 這份報告是一次檢查。
`);
  assert.equal(render.reportMarkdown(bare), `# 你的網站在 AI 搜尋裡的表現

- 網址：https://www.example.com/path
- 檢測時間：—
- 報告編號：undefined
- 版本：

## AI 信任值

- AI 信任值：這次資料不足，暫不評分
- AI 回答裡有提到你的品牌：資料不足（占分數 65%）
- AI 回答裡有引用你的官網：資料不足（占分數 35%）
- 拿到可判讀回答的題數：0 / 0（沒拿到回答的題目不算 0 分）
- 網站基礎體質：資料不足 / 100（不計入 AI 信任值）



## 顧客這樣問的時候，AI 怎麼回答

下面這些問題都沒有寫出你的店名或品牌名，模擬顧客還不認識你時會怎麼問。

- 拿到回答的題數：0 / 0
- 有提到你的比例：資料不足%
- 有連到你官網的比例：資料不足%
- 網路上有沒有其他網站在談你：這次沒有找到足夠的資料
- 找到的相關網站：無



## 網站上建議修正的地方



## 網站內容還少了什麼



## 如果只做三件事，先做這些



## 這份報告不能保證什麼


`);
  const partial = render.reportMarkdown({ ...unmeasured, algorithmVersion: "3.0.0", audit: { ...unmeasured.audit, score: { ...unmeasured.audit.score, value: 0 }, perplexity_observation: { measuredQueryCount: 1, queryCount: 2, mentionRate: 0, citationRate: 0 } } });
  for (const piece of ["- 版本：3.0.0\n", "- AI 信任值：0\n", "的品牌：0%（", "的官網：100%（", "- 網站基礎體質：55 / 100", "- 拿到回答的題數：1 / 2\n- 有提到你的比例：0%\n- 有連到你官網的比例：0%\n- 網路上有沒有其他網站在談你：這次沒有找到足夠的資料\n- 找到的相關網站：無\n"]) {
    assert.ok(partial.includes(piece), `the Classic Markdown is missing: ${JSON.stringify(piece)}`);
  }

  // The stored provider and model names shown to clients.
  assert.deepEqual(["gemini", "GEMINI", "perplexity", "", undefined].map((provider) => render.normalizeReportForClient({ provider }).provider), ["agnes", "agnes", "perplexity", "agnes", "agnes"]);
  assert.deepEqual(["gemini-2.0-flash", "Gemini-pro", "sonar", " ", undefined].map((model) => render.normalizeReportForClient({ model }).model), ["agnes-2.0-flash", "agnes-2.0-flash", "sonar", "agnes-2.0-flash", "agnes-2.0-flash"]);
  assert.deepEqual([render.normalizeReportForClient(null), render.normalizeReportForClient("text"), Object.keys(render.normalizeReportForClient({ id: 1, model: "m", extra: true }))], [null, "text", ["id", "model", "extra", "provider"]]);
}
