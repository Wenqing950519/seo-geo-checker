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
  await homepageFallbackCases();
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

// Loads a fresh copy of html-v2.js whose four network-facing imports are stand-ins. Each stage
// answers from `script` (a raw result, a Response for the HTTP stage, or an Error to throw) and
// every call is recorded, so the fallback order is visible and nothing leaves the process.
function homepageFetcher(script) {
  const calls = [];
  const answer = (stage) => {
    const reply = script[stage];
    if (reply === undefined) throw new Error(`unexpected ${stage} fetch`);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const doubles = {
    "./public-fetch.js": { fetchPublicUrl: async (url, options) => {
      calls.push(["http", url, options.headers, options.redirect, options.signal instanceof AbortSignal]);
      return answer("http");
    } },
    "./browser-fetch-v2.js": { fetchHomepageWithBrowser: async (url, previousError) => {
      calls.push(["browser", url, previousError?.message]);
      return answer("browser");
    } },
    "./scrapling-fetch.js": { fetchHomepageWithScrapling: async (url, previousError, options) => {
      calls.push([`scrapling-${options.mode}`, url, previousError?.message, options]);
      return answer(options.mode);
    } },
    "./google-translate-fetch.js": { fetchHomepageWithGoogleTranslate: async (...args) => {
      calls.push(["translate", ...args]);
      return answer("translate");
    } }
  };
  const target = require.resolve("../../packages/crawler/html-v2.js");
  const cached = require.cache[target];
  const realLoad = Module._load;
  delete require.cache[target];
  Module._load = function load(request, parent, ...rest) {
    return parent?.filename === target && Object.hasOwn(doubles, request) ? doubles[request] : realLoad.call(this, request, parent, ...rest);
  };
  try {
    return { calls, fetchHomepage: require(target).fetchHomepage };
  } finally {
    Module._load = realLoad;
    require.cache[target] = cached;
  }
}

async function fetchHomepageWith(script) {
  const { calls, fetchHomepage } = homepageFetcher(script);
  const seen = { calls, result: undefined, error: undefined };
  try { seen.result = await fetchHomepage("https://example.com/"); } catch (error) { seen.error = error; }
  return seen;
}

function sitePage({ title = "", description = "", words, shell = "" }) {
  const head = `${title && `<title>${title}</title>`}${description && `<meta name="description" content="${description}">`}`;
  return `<html><head>${head}</head><body>${shell}<a href="/menu">菜單</a><p>${"字".repeat(words)}</p></body></html>`;
}

function htmlResponse(html, { status = 200, contentType = "text/html; charset=utf-8", finalUrl = "", robots = "" } = {}) {
  const response = new Response(new TextEncoder().encode(html), { status, headers: { ...(contentType && { "content-type": contentType }), ...(robots && { "x-robots-tag": robots }) } });
  if (finalUrl) Object.defineProperty(response, "url", { value: finalUrl });
  return response;
}

async function homepageFallbackCases() {
  const names = ["DISABLE_BROWSER_FETCH", "DISABLE_SCRAPLING_FETCH", "DISABLE_GOOGLE_TRANSLATE_FETCH"];
  const saved = names.map((name) => [name, process.env[name]]);
  for (const name of names) delete process.env[name];
  const complete = sitePage({ title: "測試餐廳", description: "台北牛肉麵專賣", words: 600 });
  const partial = sitePage({ title: "測試餐廳", words: 200 });
  const thin = sitePage({ title: "測試餐廳", words: 60 });
  const raw = (html, fetchMethod, extra = {}) => ({ html, fetchMethod, statusCode: 200, finalUrl: "https://example.com/", headers: { contentType: "text/html", xRobotsTag: "" }, ...extra });
  const unused = { status: "not_used", error: "" };
  const httpCall = ["http", "https://example.com/", {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache"
  }, "follow", true];
  try {
    // A complete page over plain HTTP: no other fetcher runs.
    const direct = await fetchHomepageWith({ http: htmlResponse(complete, { finalUrl: "https://www.example.com/", robots: "noarchive" }) });
    assert.deepEqual(direct.calls, [httpCall]);
    assert.deepEqual(Object.keys(direct.result), ["html", "metadata", "text", "fetchMethod", "statusCode", "finalUrl", "headers", "internalLinks", "crawlQuality",
      "initialHtml", "initialText", "initialTextLength", "renderAttempted", "renderGain", "renderError", "crawlDiagnostics"]);
    const { metadata, text, crawlQuality, ...rest } = direct.result;
    assert.deepEqual([metadata.title, metadata.description, text.length, crawlQuality.status], ["測試餐廳", "台北牛肉麵專賣", 608, "complete"]);
    assert.deepEqual(rest, {
      html: complete, fetchMethod: "http", statusCode: 200, finalUrl: "https://www.example.com/",
      headers: { contentType: "text/html; charset=utf-8", xRobotsTag: "noarchive" },
      internalLinks: ["https://www.example.com/menu"],
      initialHtml: complete, initialText: text, initialTextLength: 608, renderAttempted: false, renderGain: 0, renderError: "",
      crawlDiagnostics: { http: crawlQuality, browser: { status: "not_needed" }, scraplingDynamic: unused, scraplingStealth: unused, googleTranslate: unused, selectedMethod: "http" }
    });

    // A partial page is rendered; the fuller browser result wins and ends the chain.
    const rendered = await fetchHomepageWith({ http: htmlResponse(partial), browser: raw(complete, "browser", { browserDiagnostics: { title: "測試餐廳" } }) });
    assert.deepEqual(rendered.calls, [httpCall, ["browser", "https://example.com/", undefined]]);
    assert.deepEqual(Object.keys(rendered.result).slice(0, 10), ["html", "metadata", "text", "fetchMethod", "statusCode", "finalUrl", "headers", "browserDiagnostics", "internalLinks", "crawlQuality"]);
    assert.deepEqual([rendered.result.fetchMethod, rendered.result.initialHtml, rendered.result.initialTextLength, rendered.result.renderAttempted, rendered.result.renderGain, rendered.result.renderError],
      ["browser", partial, 208, true, 400, ""]);
    assert.deepEqual(rendered.result.crawlDiagnostics, { http: assessCrawlQuality(result({ text: "字".repeat(208), metadata: { title: "測試餐廳" } })), browser: rendered.result.crawlQuality, scraplingDynamic: unused, scraplingStealth: unused, googleTranslate: unused, selectedMethod: "browser" });
    assert.equal(rendered.result.crawlDiagnostics.http.status, "partial");
    // A page that only looks like a client-rendered shell is rendered too, even when it reads as complete.
    const shell = sitePage({ title: "測試餐廳", description: "台北牛肉麵專賣", words: 600, shell: '<div id="root"></div><script src="/app.js"></script>' });
    const hydrated = await fetchHomepageWith({ http: htmlResponse(shell), browser: new Error("browser crashed") });
    assert.deepEqual([hydrated.calls.map((call) => call[0]), hydrated.result.fetchMethod, hydrated.result.renderAttempted, hydrated.result.renderGain, hydrated.result.renderError, hydrated.result.crawlDiagnostics.browser],
      [["http", "browser"], "http", true, 0, "browser crashed", { status: "failed", error: "browser crashed" }]);

    // Every stage failing: each later stage is told the most recent failure, and the last error is the one thrown.
    const failures = { http: htmlResponse("gone", { status: 503 }), browser: new Error("browser failed"), dynamic: new Error("dynamic failed"), stealth: new Error("stealth failed"), translate: new Error("translate failed") };
    const allFailed = await fetchHomepageWith(failures);
    assert.deepEqual(allFailed.calls.slice(1), [
      ["browser", "https://example.com/", "Failed to fetch homepage: HTTP 503"],
      ["scrapling-dynamic", "https://example.com/", "browser failed", { mode: "dynamic" }],
      ["scrapling-stealth", "https://example.com/", "dynamic failed", { mode: "stealth" }],
      ["translate", "https://example.com/"]
    ]);
    assert.equal(allFailed.error, failures.translate);
    // With later stages switched off, the error thrown is the latest one that did run.
    process.env.DISABLE_GOOGLE_TRANSLATE_FETCH = "true";
    assert.equal((await fetchHomepageWith(failures)).error, failures.stealth);
    process.env.DISABLE_SCRAPLING_FETCH = "true";
    assert.equal((await fetchHomepageWith(failures)).error, failures.browser);
    process.env.DISABLE_BROWSER_FETCH = "true";
    const httpOnly = await fetchHomepageWith(failures);
    assert.deepEqual([httpOnly.calls.length, httpOnly.error.message, httpOnly.error.statusCode, httpOnly.error.stage, httpOnly.error.retryable, httpOnly.error.details],
      [1, "Failed to fetch homepage: HTTP 503", 502, "fetch_homepage", true, { url: "https://example.com/", httpStatus: 503 }]);
    // Rendering was needed but switched off: the diagnostics say the browser was unavailable.
    const noBrowser = await fetchHomepageWith({ http: htmlResponse(partial) });
    assert.deepEqual([noBrowser.result.renderAttempted, noBrowser.result.crawlDiagnostics.browser, noBrowser.result.crawlDiagnostics.selectedMethod], [true, { status: "failed", error: "unavailable" }, "http"]);
    for (const name of names) delete process.env[name];

    // The HTTP stage's own failures.
    for (const name of names) process.env[name] = "true";
    const stageError = async (reply) => { const { error } = await fetchHomepageWith({ http: reply }); return [error.message, error.statusCode, error.retryable, error.details]; };
    assert.deepEqual(await stageError(htmlResponse("missing", { status: 404 })), ["Failed to fetch homepage: HTTP 404", 400, false, { url: "https://example.com/", httpStatus: 404 }]);
    assert.deepEqual(await stageError(htmlResponse("slow down", { status: 429 })), ["Failed to fetch homepage: HTTP 429", 400, true, { url: "https://example.com/", httpStatus: 429 }]);
    assert.deepEqual(await stageError(htmlResponse("%PDF", { contentType: "application/pdf" })), ["Target URL did not return HTML (application/pdf)", 400, false, { url: "https://example.com/", contentType: "application/pdf" }]);
    assert.deepEqual(await stageError(new Error("getaddrinfo ENOTFOUND")), ["Failed to fetch homepage: getaddrinfo ENOTFOUND", 502, true, { url: "https://example.com/" }]);
    assert.deepEqual(await stageError(Object.assign(new Error("aborted"), { name: "AbortError" })), ["Failed to fetch homepage: timeout", 502, true, { url: "https://example.com/" }]);
    assert.deepEqual(await stageError(htmlResponse("<html></html>", { contentType: "" })), ["Homepage HTML was empty or too short", 502, true, { fetchMethod: "http", length: 13 }]);
    // Too little to score and nothing else allowed to run: a 422 that carries each stage's message.
    const unreadable = await fetchHomepageWith({ http: htmlResponse(thin) });
    assert.deepEqual([unreadable.error.message, unreadable.error.statusCode, unreadable.error.stage, unreadable.error.retryable], ["首頁資料不足，無法產生可信分數", 422, "crawl_quality", false]);
    for (const name of names) delete process.env[name];

    // Thin everywhere: scrapling runs twice and the translate fallback last; the 422 lists what each stage said.
    const challenge = Object.assign(new Error("驗證頁"), { stage: "browser_challenge", details: { title: "Just a moment..." } });
    const blocked = Object.assign(new Error("translate blocked"), { stage: "translate_challenge", details: { url: "https://example.com/" } });
    const starved = await fetchHomepageWith({ http: htmlResponse(thin), browser: challenge, dynamic: raw("<html></html>", "scrapling-dynamic"), stealth: new Error("stealth failed"), translate: blocked });
    assert.deepEqual(starved.calls.map((call) => call.slice(0, 3)), [httpCall.slice(0, 3), ["browser", "https://example.com/", undefined],
      ["scrapling-dynamic", "https://example.com/", "驗證頁"], ["scrapling-stealth", "https://example.com/", "Homepage HTML was empty or too short"], ["translate", "https://example.com/"]]);
    assert.deepEqual(Object.keys(starved.error.details), ["crawlQuality", "httpError", "browserError", "browserErrorStage", "browserErrorDetails", "scraplingDynamicError", "scraplingStealthError",
      "translateError", "translateErrorStage", "translateErrorDetails", "fetchMethod"]);
    assert.deepEqual({ ...starved.error.details, crawlQuality: starved.error.details.crawlQuality.reason }, {
      crawlQuality: "insufficient_readable_text", httpError: undefined, browserError: "驗證頁", browserErrorStage: "browser_challenge", browserErrorDetails: { title: "Just a moment..." },
      scraplingDynamicError: "Homepage HTML was empty or too short", scraplingStealthError: "stealth failed",
      translateError: "translate blocked", translateErrorStage: "translate_challenge", translateErrorDetails: { url: "https://example.com/" }, fetchMethod: "http"
    });

    // A partial page that rendering cannot improve goes to scrapling; the translate fallback is only for unscorable pages.
    const rescued = await fetchHomepageWith({ http: htmlResponse(partial), browser: raw(partial, "browser"), dynamic: raw(partial, "scrapling-dynamic"), stealth: raw(complete, "scrapling-stealth", { scraplingDiagnostics: { mode: "stealth" } }) });
    assert.deepEqual(rescued.calls.map((call) => [call[0], call[2]]), [["http", httpCall[2]], ["browser", undefined], ["scrapling-dynamic", undefined], ["scrapling-stealth", undefined]]);
    assert.deepEqual([rescued.result.fetchMethod, rescued.result.scraplingDiagnostics, rescued.result.renderGain, rescued.result.crawlDiagnostics.selectedMethod], ["scrapling-stealth", { mode: "stealth" }, 0, "scrapling-stealth"]);
    assert.deepEqual([rescued.result.crawlDiagnostics.scraplingDynamic.status, rescued.result.crawlDiagnostics.scraplingStealth.status, rescued.result.crawlDiagnostics.googleTranslate], ["partial", "complete", unused]);
    const translated = await fetchHomepageWith({ ...failures, translate: raw(complete, "google-translate", { sourceUrl: "https://example-com.translate.goog/" }) });
    assert.deepEqual([translated.result.fetchMethod, translated.result.sourceUrl, translated.result.initialHtml, translated.result.initialText, translated.result.initialTextLength, translated.result.renderGain, translated.result.renderError],
      ["google-translate", "https://example-com.translate.goog/", "", "", 0, 0, "browser failed"]);
    assert.deepEqual(translated.result.crawlDiagnostics, { http: { status: "failed", error: "Failed to fetch homepage: HTTP 503" }, browser: { status: "failed", error: "browser failed" },
      scraplingDynamic: { status: "not_used", error: "dynamic failed" }, scraplingStealth: { status: "not_used", error: "stealth failed" }, googleTranslate: translated.result.crawlQuality, selectedMethod: "google-translate" });
  } finally {
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
}
