const assert = require("node:assert/strict");
const { assessCrawlQuality, chooseBetterResult, shouldRenderWithBrowser } = require("../../packages/geo-core/site-analyzer/crawl-quality.js");
const { extractInternalLinks } = require("../../packages/crawler/html-v2.js");
const Module = require("node:module");
const { fetchHomepageWithBrowser, looksLikeBotChallenge, waitForBotChallengeToClear } = require("../../packages/crawler/browser-fetch-v2.js");
const { buildGoogleTranslateUrl, fetchHomepageWithGoogleTranslate } = require("../../packages/crawler/google-translate-fetch.js");
const { chooseRepresentativeUrls } = require("../../packages/crawler/technical-signals.js");
const { collectScoringSignals } = require("../../packages/geo-core/scoring/scoring-v2.js");

function result(overrides = {}) {
  return {
    statusCode: 200,
    text: "網站服務內容".repeat(150),
    html: "<html><body>網站服務內容</body></html>",
    metadata: { title: "測試網站", description: "網站服務說明", h1: "測試網站", canonical: "https://example.com/" },
    fetchMethod: "http",
    ...overrides
  };
}

assert.equal(assessCrawlQuality(result()).status, "complete");
assert.equal(assessCrawlQuality(result({ text: "短內容", metadata: {} })).scorable, false);
assert.equal(shouldRenderWithBrowser(result({ text: "短內容", metadata: {}, html: '<div id="root"></div><script src="app.js"></script>' })), true);

const http = result({ text: "首頁內容".repeat(30), metadata: { title: "首頁" }, fetchMethod: "http" });
const browser = result({ fetchMethod: "browser" });
assert.equal(chooseBetterResult(http, browser).fetchMethod, "browser");

assert.deepEqual(extractInternalLinks(`
  <a href="/about">About</a><a href="https://example.com/menu">Menu</a>
  <a href="https://other.example/store">External</a><a href="mailto:test@example.com">Mail</a>
`, "https://example.com/"), ["https://example.com/about", "https://example.com/menu"]);

assert.deepEqual(chooseRepresentativeUrls([
  "https://example.com/blog/1", "https://example.com/store", "https://example.com/about", "https://example.com/menu"
], "https://example.com/"), [
  "https://example.com/about", "https://example.com/menu", "https://example.com/store"
]);

assert.equal(looksLikeBotChallenge("<html>cloudflare analytics script</html>", "正常網站", 2000), false);
assert.equal(looksLikeBotChallenge("<html>Checking your browser</html>", "Just a moment", 20), true);

const restaurantSignals = collectScoringSignals({
  homepage: result({
    finalUrl: "https://restaurant.example/",
    text: "餐廳提供訂位、外帶與外送服務",
    metadata: { title: "測試餐廳", description: "台灣料理餐廳", h1: "", canonical: "", jsonLd: { validCount: 0, types: [] } }
  }),
  technical: { robots: { readable: true, botAccess: {} }, sitemap: {} },
  representativePages: [
    { url: "https://restaurant.example/menu", text: "完整菜單與料理介紹", metadata: { jsonLd: { validCount: 1, types: ["Restaurant"] } }, crawlQuality: { scorable: true } },
    { url: "https://restaurant.example/store", text: "店鋪地址、電話與營業時間", metadata: {}, crawlQuality: { scorable: true } },
    { url: "https://restaurant.example/about", text: "品牌故事、創立沿革與最新消息", metadata: {}, crawlQuality: { scorable: true } }
  ]
});
assert.equal(restaurantSignals.siteType, "restaurant");
assert.equal(restaurantSignals.representativePageCount, 3);
assert.equal(restaurantSignals.geoSignals.cases, false, "menu pages alone are not case evidence");
assert.equal(restaurantSignals.geoSignals.comparisons, false, "store pages alone are not comparison evidence");
assert.equal(restaurantSignals.geoSignals.proof, false, "about pages alone are not authority evidence");

(async () => {
  const challengePage = fakePage([
    { html: "<html>Checking your browser</html>", title: "Just a moment", bodyTextLength: 20 },
    { html: "<html>Checking your browser</html>", title: "Just a moment", bodyTextLength: 20 },
    { html: "<html><body>正常網站內容</body></html>", title: "正常網站", bodyTextLength: 1500 }
  ]);
  const settled = await waitForBotChallengeToClear(challengePage, { maxAttempts: 3, intervalMs: 10 });
  assert.equal(settled.title, "正常網站");
  assert.equal(settled.challengeWaitMs, 20);
  assert.equal(challengePage.waits, 2);

  assert.equal(buildGoogleTranslateUrl("https://buna.com.tw/menu?store=1"), "https://buna-com-tw.translate.goog/menu?store=1&_x_tr_sl=auto&_x_tr_tl=zh-TW&_x_tr_hl=zh-TW");
  const translated = await fetchHomepageWithGoogleTranslate("https://buna.com.tw/", {
    requestImpl: async (url) => {
      assert.match(url, /^https:\/\/buna-com-tw\.translate\.goog\//);
      return {
        ok: true,
        status: 200,
        headers: { get: (name) => name === "content-type" ? "text/html; charset=utf-8" : "" },
        text: "<html><head><title>BUNA CAF'E 布納咖啡館</title></head><body>布納咖啡館首頁內容</body></html>"
      };
    }
  });
  assert.equal(translated.fetchMethod, "google-translate");
  assert.match(translated.html, /布納咖啡館/);
  await browserFetchCases();
  console.log("crawler v2 tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

function fakePage(states) {
  let index = 0;
  return {
    waits: 0,
    async content() { return states[index].html; },
    async title() { return states[index].title; },
    locator() { return { innerText: async () => "x".repeat(states[index].bodyTextLength) }; },
    async waitForTimeout() {
      this.waits += 1;
      index = Math.min(index + 1, states.length - 1);
    }
  };
}

// A stand-in for the Playwright package. It answers from `plan` and records every call the fetch
// makes, in order, so no browser is started and nothing leaves the process.
function fakePlaywright(plan, calls) {
  const response = {
    status: () => plan.status,
    allHeaders: async () => {
      calls.push(["allHeaders"]);
      if (plan.headersError) throw plan.headersError;
      return plan.headers;
    }
  };
  const page = {
    async goto(url, options) {
      calls.push(["goto", url, options]);
      if (plan.gotoError) throw plan.gotoError;
      return plan.status === undefined ? null : response;
    },
    async waitForLoadState(state, options) { calls.push(["waitForLoadState", state, options]); throw new Error("never idle"); },
    async waitForFunction(check, argument, options) { calls.push(["waitForFunction", typeof check, argument, options]); throw new Error("never long enough"); },
    async waitForTimeout(ms) { calls.push(["waitForTimeout", ms]); },
    async content() { return plan.html; },
    async title() { return plan.title; },
    locator(selector) { return { innerText: async () => `${selector}:`.padEnd(plan.bodyTextLength + 2, "x").slice(0, plan.bodyTextLength) }; },
    url: () => plan.finalUrl
  };
  const context = {
    async route(pattern, handler) { calls.push(["route", pattern, typeof handler]); },
    async routeWebSocket(pattern, handler) {
      calls.push(["routeWebSocket", pattern]);
      handler({ close: () => calls.push(["socket closed"]) });
    },
    async newPage() { calls.push(["newPage"]); return page; }
  };
  const browser = {
    async newContext(options) { calls.push(["newContext", options]); return context; },
    async close() { calls.push(["close"]); if (plan.closeError) throw plan.closeError; }
  };
  return { chromium: { async launch(options) { calls.push(["launch", options]); if (plan.launchError) throw plan.launchError; return browser; } } };
}

// One browser fetch against the stand-in. `plan: null` makes the Playwright package unloadable.
async function browserFetch(plan, previousError) {
  const seen = { calls: [], result: undefined, error: undefined };
  const realLoad = Module._load;
  Module._load = function load(request, ...rest) {
    if (request !== "playwright" && !/[\\/]playwright$/.test(request)) return realLoad.call(this, request, ...rest);
    if (!plan) throw new Error("Cannot find module 'playwright'");
    return fakePlaywright(plan, seen.calls);
  };
  try {
    seen.result = await fetchHomepageWithBrowser("https://example.com/", previousError);
  } catch (error) {
    seen.error = { name: error.name, message: error.message, statusCode: error.statusCode, stage: error.stage, retryable: error.retryable, details: error.details };
  } finally {
    Module._load = realLoad;
  }
  return seen;
}

async function browserFetchCases() {
  const html = `<html><body>${"渲染後的內容".repeat(30)}</body></html>`;
  const rendered = { html, title: "測試網站", bodyTextLength: 1500, status: 203, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noarchive" }, finalUrl: "https://www.example.com/home" };
  const waits = [
    ["waitForLoadState", "networkidle", { timeout: 8_000 }],
    ["waitForFunction", "function", null, { timeout: 8_000 }],
    ["waitForTimeout", 750]
  ];

  // A page that renders: every Playwright call in order, then the result.
  const ok = await browserFetch(rendered);
  assert.deepEqual(ok.calls, [
    ["launch", { headless: true, args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] }],
    ["newContext", {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36",
      locale: "zh-TW",
      timezoneId: "Asia/Taipei",
      viewport: { width: 1366, height: 900 },
      serviceWorkers: "block",
      extraHTTPHeaders: { "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8" }
    }],
    ["route", "**/*", "function"],
    ["routeWebSocket", "**/*"],
    ["socket closed"],
    ["newPage"],
    ["goto", "https://example.com/", { waitUntil: "domcontentloaded", timeout: 40_000 }],
    ...waits,
    ["allHeaders"],
    ["allHeaders"],
    ["close"]
  ]);
  assert.deepEqual(Object.keys(ok.result), ["html", "fetchMethod", "statusCode", "finalUrl", "headers", "browserDiagnostics"]);
  assert.deepEqual(ok.result, {
    html,
    fetchMethod: "browser",
    statusCode: 203,
    finalUrl: "https://www.example.com/home",
    headers: { contentType: "text/html; charset=utf-8", xRobotsTag: "noarchive" },
    browserDiagnostics: { title: "測試網站", bodyTextLength: 1500, challengeWaitMs: 0, previousError: "", navigationError: "" }
  });

  // A navigation timeout is not fatal: the page is read anyway, with defaults for what is missing.
  const slow = await browserFetch({ ...rendered, status: undefined, finalUrl: "", gotoError: new Error("page.goto: Timeout 40000ms exceeded.") }, new Error("HTTP 403"));
  assert.deepEqual(slow.result, {
    html,
    fetchMethod: "browser",
    statusCode: 200,
    finalUrl: "https://example.com/",
    headers: { contentType: "text/html", xRobotsTag: "" },
    browserDiagnostics: { title: "測試網站", bodyTextLength: 1500, challengeWaitMs: 0, previousError: "HTTP 403", navigationError: "page.goto: Timeout 40000ms exceeded." }
  });
  assert.deepEqual(slow.calls.slice(7), [...waits, ["close"]], "no response, so no header lookups");
  const bare = await browserFetch({ ...rendered, status: 0, headers: {}, headersError: null });
  assert.deepEqual([bare.result.statusCode, bare.result.headers], [200, { contentType: "text/html", xRobotsTag: "" }]);
  const headless = await browserFetch({ ...rendered, headersError: new Error("response disposed") });
  assert.deepEqual(headless.result.headers, { contentType: "text/html", xRobotsTag: "" });
  assert.equal((await browserFetch({ ...rendered, closeError: new Error("already closed") })).result.statusCode, 203, "a failing close is ignored");

  // Any other navigation or launch failure is wrapped; only a timeout is retryable. The browser is still closed.
  const earlier = Object.assign(new Error("HTTP 429"), { statusCode: 429 });
  const refused = await browserFetch({ ...rendered, gotoError: new Error("net::ERR_CONNECTION_REFUSED") }, earlier);
  assert.deepEqual(refused.error, { name: "AppError", message: "瀏覽器渲染失敗：net::ERR_CONNECTION_REFUSED", statusCode: 429, stage: "browser_fetch", retryable: false, details: { previousError: "HTTP 429" } });
  assert.deepEqual(refused.calls.slice(7), [["close"]]);
  const noLaunch = await browserFetch({ ...rendered, launchError: new Error("browserType.launch: Timeout 180000ms exceeded.") });
  assert.deepEqual(noLaunch.error, { name: "AppError", message: "瀏覽器渲染失敗：browserType.launch: Timeout 180000ms exceeded.", statusCode: 502, stage: "browser_fetch", retryable: true, details: { previousError: "" } });
  assert.deepEqual(noLaunch.calls.map((call) => call[0]), ["launch"], "nothing to close when the launch fails");

  // A bot challenge that never clears is waited on six times, two seconds apart, then reported as 403.
  const challenged = await browserFetch({ ...rendered, html: `<html><body>Checking your browser${" ".repeat(100)}</body></html>`, title: "Just a moment...", bodyTextLength: 20 }, earlier);
  assert.deepEqual(challenged.error, { name: "AppError", message: "網站回傳了防機器人驗證頁，無法取得實際內容", statusCode: 403, stage: "browser_challenge", retryable: false, details: { title: "Just a moment...", bodyTextLength: 20, challengeWaitMs: 12_000, previousError: "HTTP 429" } });
  assert.deepEqual(challenged.calls.slice(10), [...Array.from({ length: 6 }, () => ["waitForTimeout", 2_000]), ["close"]]);

  // Rendered HTML under 100 characters is a retryable failure.
  const thin = await browserFetch({ ...rendered, html: "<html></html>" }, earlier);
  assert.deepEqual(thin.error, { name: "AppError", message: "瀏覽器渲染後仍沒有取得有效 HTML", statusCode: 429, stage: "browser_fetch", retryable: true, details: { previousError: "HTTP 429" } });
  assert.equal((await browserFetch({ ...rendered, html: "x".repeat(100) })).result.html.length, 100);

  // Without the Playwright package nothing is launched.
  const absent = await browserFetch(null, earlier);
  assert.deepEqual([absent.calls, absent.error], [[], { name: "AppError", message: "Playwright 瀏覽器執行環境不可用", statusCode: 429, stage: "browser_fetch", retryable: false, details: { previousError: "HTTP 429" } }]);
}
