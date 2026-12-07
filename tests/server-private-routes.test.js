const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { reportHtml, reportMarkdown } = require("../apps/web/report/report-render.js");

// Classic server (services/api/server.js) routes that must stay private or bounded. These assertions used to
// live in developer-api-http.test.js next to the Developer API checks; when the Platform code moved to
// ls-labs (products/platform, LSL-D-009) the Platform half went with it and this half stayed.
// The server no longer mounts any Developer API, so /v1 must answer like any unknown path.

const root = path.resolve(__dirname, "..");

async function availablePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function main() {
  const port = await availablePort();
  const child = spawn(process.execPath, ["services/api/server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      LEGACY_HOST: "unused.invalid",
      ADMIN_TOKEN: "admin-test-key-1234567890-abcdef"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += String(chunk); });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server readiness timeout: ${stderr}`)), 10_000);
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited ${code}: ${stderr}`));
      });
      child.stdout.on("data", (chunk) => {
        if (String(chunk).includes(`localhost:${port}`)) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const base = `http://127.0.0.1:${port}`;
    const paidProbe = await fetch(`${base}/api/test-provider`, { method: "POST" });
    assert.equal(paidProbe.status, 401, "paid provider probes must require admin authentication");
    const paidProbePreflight = await fetch(`${base}/api/test-provider`, { method: "OPTIONS" });
    assert.equal(paidProbePreflight.status, 204);
    assert.equal(paidProbePreflight.headers.get("access-control-allow-origin"), null);
    const rateState = await fetch(`${base}/api/rate-limit-state`);
    assert.equal(rateState.status, 401, "operational state must require admin authentication");
    const authorizedRateState = await fetch(`${base}/api/rate-limit-state`, {
      headers: { "X-Admin-Token": "admin-test-key-1234567890-abcdef" }
    });
    assert.equal(authorizedRateState.status, 200);
    assert.equal(authorizedRateState.headers.get("cache-control"), "no-store");
    assert.equal(authorizedRateState.headers.get("access-control-allow-origin"), null);
    const unsafeLeadSite = await fetch(`${base}/api/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "security@example.com", site: "javascript:alert(1)", consent: true })
    });
    assert.equal(unsafeLeadSite.status, 400);
    const oversizedLead = await fetch(`${base}/api/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "security@example.com", site: "https://example.com", consent: true, need: "x".repeat(1_010_000) })
    });
    assert.equal(oversizedLead.status, 413);
    // Platform moved out: this server must not answer the Developer API any more.
    const usage = await fetch(`${base}/v1/usage`);
    assert.notEqual(usage.status, 200, "/v1 belongs to the Platform Worker now");
    assert.notEqual(usage.status, 401, "/v1 must not reach a Developer API handler");
  } finally {
    const stopped = new Promise((resolve) => child.once("exit", resolve));
    child.kill();
    if (child.exitCode === null) await stopped;
  }
  await routeCases();
  console.log("classic server private route tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

// ---- Route by route, in this process: a fresh copy of the server whose collaborators that would reach
// the network, a provider, D1 or a ledger are stand-ins. The HTTP server never listens; each request goes
// straight into the request listener and the status, headers and body it wrote are read back. ----

const NOW = "2026-12-07T04:00:00.000Z";
const SITE = "https://example-noodle.tw/";
const ADMIN = { "x-admin-token": "admin-test-key-1234567890-abcdef" };
const ADMIN_PATH = "/admin-path-for-tests-0123456789";
const SECURITY_HEADERS = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" };
const JSON_HEADERS = { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token, Authorization, Idempotency-Key" };
const { "Access-Control-Allow-Origin": _open, ...PRIVATE_BASE } = JSON_HEADERS;
const PRIVATE_HEADERS = { ...PRIVATE_BASE, "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };
const pageHeaders = (contentType) => ({ ...SECURITY_HEADERS, "Content-Type": contentType, "Access-Control-Allow-Origin": "*" });
const HTML_HEADERS = pageHeaders("text/html; charset=utf-8");
const asJson = (data) => JSON.stringify(data, null, 2);
const publicFile = (name) => fs.readFileSync(path.join(root, "apps/web/public", name));

function loadServer(doubles) {
  const files = ["services/api/server.js", "services/api/guards/rate-limit.js"].map((file) => path.join(root, file));
  const cached = files.map((file) => [file, require.cache[file]]);
  for (const file of files) delete require.cache[file];
  const replaced = [];
  const replace = (file, name, value) => {
    const exports = require(path.join(root, file));
    replaced.push([exports, name, exports[name]]);
    exports[name] = value;
  };
  replace("packages/shared/env.js", "loadEnvFiles", () => {});
  replace("packages/crawler/url-safety.js", "assertSafePublicUrl", (...args) => doubles.assertSafePublicUrl(...args));
  replace("apps/web/report/real-lite-audit.js", "runRealLiteAudit", (...args) => doubles.runRealLiteAudit(...args));
  replace("packages/ai-providers/deepseek.js", "testDeepSeekProvider", (...args) => doubles.testDeepSeekProvider(...args));
  replace("packages/ai-providers/perplexity.js", "testPerplexityProvider", (...args) => doubles.testPerplexityProvider(...args));
  replace("packages/ai-providers/perplexity.js", "searchPerplexity", (...args) => doubles.searchPerplexity(...args));
  replace("packages/ai-providers/usage-meter.js", "getUsageSummary", (...args) => doubles.getUsageSummary(...args));
  replace("services/api/storage/d1-report-store.js", "createD1ReportStore", () => doubles.store);
  replace("apps/web/analytics/funnel-events.js", "createFunnelRecorder", () => ({ record: (event, properties) => { doubles.funnel.push([event, properties]); } }));
  const realCreateServer = http.createServer;
  let listener;
  http.createServer = (handler) => { listener = handler; return { listen() {} }; };
  try {
    require(files[0]);
  } finally {
    http.createServer = realCreateServer;
    for (const [exports, name, value] of replaced.reverse()) exports[name] = value;
    for (const [file, module] of cached) { if (module) require.cache[file] = module; else delete require.cache[file]; }
  }
  return listener;
}

// One server per case, with a frozen clock and test-only settings. Console output and the lead file are captured.
async function withServer(settings, run) {
  const names = ["GEOCHECK_SERVER_NO_LISTEN", "SITE_ORIGIN", "LEGACY_HOST", "ADMIN_TOKEN", "ADMIN_PATH_TOKEN", "GEOCHECK_METHOD", "GEOCHECK_MCAC_ENGINE", "TRUST_PROXY",
    "RATE_LIMIT_IP_WINDOW_MS", "RATE_LIMIT_IP_MAX", "RATE_LIMIT_URL_COOLDOWN_MS", "MAX_ACTIVE_AUDITS", "AUDIT_CACHE_TTL_MS"];
  const saved = names.map((name) => [name, process.env[name]]);
  for (const name of names) delete process.env[name];
  Object.assign(process.env, { SITE_ORIGIN: "https://geocheck.test/", LEGACY_HOST: "Legacy.GeoCheck.test", ADMIN_TOKEN: ADMIN["x-admin-token"], ADMIN_PATH_TOKEN: ADMIN_PATH.slice(1), ...settings });
  const real = { Date: global.Date, error: console.error, log: console.log, append: fs.appendFileSync };
  const fixed = real.Date.parse(NOW);
  global.Date = class extends real.Date {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  const state = { funnel: [], errors: [], logs: [], leads: [], audits: [], reports: new Map(), stored: [],
    assertSafePublicUrl: async (url) => url,
    runRealLiteAudit: async (url, options) => { state.audits.push([url, options]); return { id: `real_lite_${state.audits.length}`, url, createdAt: NOW, algorithmVersion: "3.0.0", provider: "gemini", model: "gemini-2.0", latencyMs: 1200, audit: {} }; },
    testDeepSeekProvider: async () => ({ json: { ok: true, provider: "deepseek", message: "api works" }, provider: "deepseek", model: "deepseek-v4-flash", latencyMs: 321, attempts: 1 }),
    testPerplexityProvider: async () => ({ enabled: true, provider: "perplexity", answer: "ok" }),
    searchPerplexity: async (query, options) => ({ query, options }),
    getUsageSummary: (options) => ({ usage: "summary", options }),
    store: { getByCacheKey: async () => null, getById: async (id) => state.reports.get(id) || null, set: async (key, report) => { state.stored.push([key, report.id]); return true; }, state: () => ({ enabled: false, ttlMs: 1 }) } };
  console.error = (...args) => state.errors.push(args);
  console.log = (...args) => state.logs.push(args);
  fs.appendFileSync = (file, text, ...rest) => path.basename(String(file)) === "leads.jsonl" ? state.leads.push([path.relative(root, String(file)).replace(/\\/g, "/"), text, rest]) : real.append(file, text, ...rest);
  try {
    const listener = loadServer(state);
    state.send = (method, target, { headers = {}, body, ip = "203.0.113.9" } = {}) => new Promise((resolve) => {
      const handlers = {};
      const emit = () => { if (body !== undefined) handlers.data(typeof body === "string" ? body : JSON.stringify(body)); handlers.end(); };
      const request = { method, url: target, headers: { host: "geocheck.test", ...headers }, socket: { remoteAddress: ip },
        on(event, handler) { handlers[event] = handler; if (event === "end") queueMicrotask(emit); } };
      const seen = { status: 0, headers: null, body: undefined };
      listener(request, { writeHead(status, written) { Object.assign(seen, { status, headers: written }); }, end(written) { seen.body = written; resolve(seen); } });
    });
    await run(state);
  } finally {
    Object.assign(global, { Date: real.Date });
    Object.assign(console, { error: real.error, log: real.log });
    fs.appendFileSync = real.append;
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
}

async function routeCases() {
  await publicRouteCases();
  await adminAndOperationCases();
  await auditCases();
  await reportAndLeadCases();
}

async function publicRouteCases() {
  await withServer({}, async (h) => {
    // The old host is redirected before anything else, whatever the method or path.
    for (const [method, target] of [["GET", "/report/abc?x=1"], ["OPTIONS", "/api/test-provider"], ["POST", "/api/audit-real-lite"]]) {
      assert.deepEqual(await h.send(method, target, { headers: { host: "legacy.geocheck.test:8443" } }),
        { status: 301, headers: { ...SECURITY_HEADERS, Location: `https://geocheck.test${target}`, "Cache-Control": "public, max-age=3600" }, body: undefined });
    }
    // Preflight: the private operations answer 204 without an open origin; everything else answers 200.
    const preflight = await h.send("OPTIONS", "/api/search-context");
    assert.deepEqual(preflight, { status: 204, headers: { ...PRIVATE_HEADERS, Allow: "GET, POST, OPTIONS" }, body: "null" });
    assert.deepEqual(Object.keys(preflight.headers), ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy", "Content-Type",
      "Access-Control-Allow-Methods", "Access-Control-Allow-Headers", "Cache-Control", "CDN-Cache-Control", "Allow"]);
    for (const target of ["/api/audit-real-lite", "/healthz", "/anything"]) assert.deepEqual(await h.send("OPTIONS", target), { status: 200, headers: JSON_HEADERS, body: asJson({ ok: true }) });

    const health = '{"ok":true,"service":"geocheck"}\n';
    assert.deepEqual(await h.send("GET", "/healthz?probe=1"), { status: 200, headers: { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Content-Length": 33,
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate", "CDN-Cache-Control": "no-store", "Surrogate-Control": "no-store", Pragma: "no-cache", Expires: "0", "Access-Control-Allow-Origin": "*" }, body: health });

    const robots = await h.send("GET", "/robots.txt");
    assert.deepEqual([robots.status, robots.headers], [200, pageHeaders("text/plain; charset=utf-8")]);
    assert.ok(robots.body.startsWith("# GEOCheck 歡迎搜尋引擎與 AI 爬蟲。\n") && robots.body.endsWith("User-agent: CCBot\nAllow: /\n\nSitemap: https://geocheck.test/sitemap.xml\n"));
    assert.deepEqual(await h.send("GET", "/sitemap.xml"), { status: 200, headers: pageHeaders("application/xml; charset=utf-8"), body: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://geocheck.test/</loc>
    <lastmod>2026-07-18</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
` });
    const llms = await h.send("GET", "/llms.txt");
    assert.deepEqual([llms.status, llms.headers], [200, pageHeaders("text/plain; charset=utf-8")]);
    assert.ok(llms.body.startsWith("# GEOCheck — AI 信任值（AI Trust Index）\n\n> GEOCheck(https://geocheck.test) 是") && llms.body.endsWith("- [學習資源](https://geocheck.test/#resources): GEO、AI 搜尋能見度、llms.txt 與 schema 說明\n"));

    // Pages and files are served from apps/web/public, byte for byte.
    for (const [target, file] of [["/", "home.html"], ["/privacy", "privacy.html"], ["/terms", "terms.html"], ["/brand", "brand.html"], ["/brand/", "brand.html"], ["/whitepaper", "whitepaper.html"], ["/whitepaper/", "whitepaper.html"]]) {
      assert.deepEqual(await h.send("GET", target), { status: 200, headers: HTML_HEADERS, body: publicFile(file).toString("utf8") }, target);
    }
    assert.deepEqual(await h.send("GET", "/analytics.js"), { status: 200, headers: pageHeaders("application/javascript; charset=utf-8"), body: publicFile("analytics.js").toString("utf8") });
    for (const target of ["/demo", "/demo/"]) assert.deepEqual(await h.send("GET", target), { status: 410, headers: HTML_HEADERS, body: '<h1>這個頁面已移除</h1><p><a href="/">回到 GeoCheck 首頁</a></p>' });
    const cached = { ...SECURITY_HEADERS, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" };
    for (const [target, file, type] of [["/og-image.png", "og-image.png", "image/png"], ["/favicon.png", "favicon.png", "image/png"], ["/favicon.ico", "favicon.png", "image/png"], ["/favicon.svg", "favicon.svg", "image/svg+xml"]]) {
      const asset = await h.send("GET", target);
      assert.deepEqual([asset.status, asset.headers, asset.body.equals(publicFile(file))], [200, { ...SECURITY_HEADERS, "Content-Type": type, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" }, true], target);
    }
    for (const method of ["GET", "HEAD"]) {
      const image = await h.send(method, "/assets/real-site-apoint.png");
      assert.deepEqual([image.status, image.headers, image.body.equals(publicFile("assets/real-site-apoint.png"))], [200, { ...cached, "Content-Type": "image/png" }, true]);
    }
    const missing = { status: 404, headers: pageHeaders("text/plain; charset=utf-8"), body: "Not found" };
    for (const target of ["/assets/no-such-file.png", "/assets/..%2fhome.html", "/assets/..%5c..%5cpackage.json"]) assert.deepEqual(await h.send("GET", target), missing, target);
    // Dot segments are resolved before routing, so these never reach the assets route.
    for (const target of ["/assets/../home.html", "/assets/%2e%2e/home.html"]) assert.deepEqual([(await h.send("GET", target)).status, (await h.send("GET", target)).headers], [404, HTML_HEADERS], target);
    // A directory under /assets passes the existence check and then cannot be read: a 500, as it stands.
    assert.deepEqual(await h.send("GET", "/assets/"), { status: 500, headers: JSON_HEADERS, body: asJson({ error: "Internal server error" }) });
    assert.deepEqual(h.errors.splice(0).map((entry) => entry[0].code), ["EISDIR"]);
    assert.deepEqual(await h.send("GET", "/home"), { status: 301, headers: { ...SECURITY_HEADERS, Location: "/", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" }, body: undefined });

    // Unknown pages get the HTML 404; unknown API paths and other methods get the JSON one.
    for (const target of ["/nope", "/home/", "/healthz/", "/report", "/api"]) {
      const page = await h.send("GET", target);
      assert.deepEqual([page.status, page.headers], [404, HTML_HEADERS], target);
      assert.ok(page.body.startsWith('<!doctype html>\n<html lang="zh-Hant">') && page.body.includes("<title>GeoCheck — 找不到頁面 (404)</title>") && page.body.endsWith('<a href="/">回首頁開始免費健檢</a></main></body></html>'));
    }
    for (const [method, target] of [["GET", "/api/nope"], ["GET", "/api/audit-real-lite"], ["POST", "/"], ["POST", "/healthz"], ["PUT", "/api/leads"], ["DELETE", "/report/x"], ["HEAD", "/"], ["POST", "/assets/real-site-apoint.png"]]) {
      assert.deepEqual(await h.send(method, target), { status: 404, headers: JSON_HEADERS, body: asJson({ error: "Not found" }) }, `${method} ${target}`);
    }
    assert.deepEqual(await h.send("POST", "/api/audit"), { status: 410, headers: JSON_HEADERS, body: asJson({
      error: "This mock audit endpoint is retired. Use /api/audit-real-lite for an evidence-backed AI Trust Index report.", code: "deprecated_endpoint", replacement: "/api/audit-real-lite" }) });
    // The job status route has no job to find: nothing creates one any more.
    assert.deepEqual(await h.send("GET", "/api/status/aud_1"), { status: 404, headers: JSON_HEADERS, body: asJson({ error: "Job not found" }) });
    assert.deepEqual([h.errors, h.logs, h.funnel], [[], [], []]);
  });
}

async function adminAndOperationCases() {
  const unauthorized = { status: 401, headers: PRIVATE_HEADERS, body: asJson({ error: "Unauthorized" }) };
  await withServer({}, async (h) => {
    // The admin page lives at the secret path only; its usage summary also needs the token.
    assert.deepEqual(await h.send("GET", ADMIN_PATH), { status: 200, headers: HTML_HEADERS, body: publicFile("admin.html").toString("utf8") });
    assert.deepEqual([(await h.send("GET", `${ADMIN_PATH}/`)).status, (await h.send("POST", ADMIN_PATH)).status, (await h.send("GET", "/admin")).status], [404, 404, 404]);
    assert.deepEqual(await h.send("GET", `${ADMIN_PATH}/usage?limit=5`), unauthorized);
    assert.deepEqual(await h.send("GET", `${ADMIN_PATH}/usage?limit=5`, { headers: { "x-admin-token": "wrong" } }), unauthorized);
    assert.deepEqual(await h.send("GET", `${ADMIN_PATH}/usage?limit=5`, { headers: ADMIN }), { status: 200, headers: PRIVATE_HEADERS, body: asJson({ usage: "summary", options: { limit: "5" } }) });
    assert.deepEqual(JSON.parse((await h.send("GET", `${ADMIN_PATH}/usage`, { headers: ADMIN })).body).options, { limit: null });

    for (const [method, target] of [["POST", "/api/test-provider"], ["POST", "/api/test-search-provider"], ["POST", "/api/search-context"], ["GET", "/api/rate-limit-state"]]) {
      assert.deepEqual(await h.send(method, target, { body: { query: "q" } }), unauthorized, target);
    }
    assert.deepEqual(await h.send("POST", "/api/test-provider", { headers: ADMIN }), { status: 200, headers: PRIVATE_HEADERS,
      body: asJson({ ok: true, provider: "deepseek", message: "api works", model: "deepseek-v4-flash", latencyMs: 321 }) });
    h.testDeepSeekProvider = async () => ({ json: {}, provider: "fallback-provider", model: "m", latencyMs: 1 });
    assert.deepEqual(JSON.parse((await h.send("POST", "/api/test-provider", { headers: ADMIN })).body), { ok: true, provider: "fallback-provider", message: "deepseek api works", model: "m", latencyMs: 1 });
    const providerDown = Object.assign(new Error("DeepSeek API error: HTTP 503"), { statusCode: 503, stage: "deepseek_api", retryable: true, details: { httpStatus: 503 } });
    h.testDeepSeekProvider = async () => { throw providerDown; };
    assert.deepEqual(await h.send("POST", "/api/test-provider", { headers: ADMIN }), { status: 503, headers: PRIVATE_HEADERS, body: asJson({ ok: false, error: "DeepSeek API error: HTTP 503", stage: "deepseek_api", retryable: true,
      details: { httpStatus: 503 }, hint: "DeepSeek may be rate limited, overloaded, or rejecting the request. Check DEEPSEEK_MODEL and DEEPSEEK_API_KEY." }) });
    assert.deepEqual(h.errors.splice(0), [["test-provider failed", providerDown]]);

    assert.deepEqual(await h.send("POST", "/api/test-search-provider", { headers: ADMIN }), { status: 200, headers: PRIVATE_HEADERS, body: asJson({ enabled: true, provider: "perplexity", answer: "ok" }) });
    const plain = new Error("search probe failed");
    h.testPerplexityProvider = async () => { throw plain; };
    assert.deepEqual(await h.send("POST", "/api/test-search-provider", { headers: ADMIN }), { status: 500, headers: PRIVATE_HEADERS,
      body: asJson({ ok: false, error: "search probe failed", stage: "unknown", retryable: false, hint: "Check server logs and retry with a smaller test URL." }) });
    assert.deepEqual(h.errors.splice(0), [["test-search-provider failed", plain]]);

    assert.deepEqual(await h.send("POST", "/api/search-context", { headers: ADMIN, body: { query: "  台北 牛肉麵  " } }), { status: 200, headers: PRIVATE_HEADERS,
      body: asJson({ query: "台北 牛肉麵", options: { maxTokens: 700, operation: "search_context" } }) });
    assert.deepEqual(JSON.parse((await h.send("POST", "/api/search-context", { headers: ADMIN, body: { query: "q", maxTokens: 50 } })).body).options, { maxTokens: 50, operation: "search_context" });
    for (const body of [{}, { query: "   " }, undefined]) assert.deepEqual(await h.send("POST", "/api/search-context", { headers: ADMIN, body }), { status: 400, headers: PRIVATE_HEADERS, body: asJson({ error: "query is required" }) });
    const garbled = await h.send("POST", "/api/search-context", { headers: ADMIN, body: "{not json" });
    assert.deepEqual([garbled.status, JSON.parse(garbled.body).stage, h.errors.splice(0).map((entry) => entry[0])], [500, "unknown", ["search-context failed"]]);
    const oversized = await h.send("POST", "/api/search-context", { headers: ADMIN, body: "x".repeat(1_000_001) });
    assert.deepEqual([oversized.status, JSON.parse(oversized.body).error, h.errors.splice(0).length], [413, "Request body too large", 1]);

    assert.deepEqual(await h.send("GET", "/api/rate-limit-state", { headers: ADMIN }), { status: 200, headers: PRIVATE_HEADERS, body: asJson({
      activeAudits: 0, ipEntries: 0, urlEntries: 0, config: { ipWindowMs: 600_000, ipMax: 10, urlCooldownMs: 1_800_000, maxActiveAudits: 2 },
      auditCache: { enabled: true, ttlMs: 604_800_000, entries: 0 }, reportStore: { enabled: false, ttlMs: 1 } }) });
  });
  // Without a token configured, or with one that is too short to be a path, nothing private answers.
  for (const settings of [{ ADMIN_TOKEN: "", ADMIN_PATH_TOKEN: "" }, { ADMIN_TOKEN: "", ADMIN_PATH_TOKEN: "short" }]) {
    await withServer(settings, async (h) => {
      assert.deepEqual([(await h.send("GET", "/short")).status, (await h.send("GET", "/short/usage", { headers: ADMIN })).status, (await h.send("GET", ADMIN_PATH)).status], [404, 404, 404]);
      assert.deepEqual([await h.send("POST", "/api/test-provider", { headers: ADMIN }), await h.send("GET", "/api/rate-limit-state", { headers: { "x-admin-token": "" } })], [unauthorized, unauthorized]);
    });
  }
}

async function auditCases() {
  const refused = (error, { stage = "unknown", details } = {}) => asJson({ ok: false, error, stage, retryable: false, details, hint: "Check server logs and retry with a smaller test URL." });
  await withServer({}, async (h) => {
    // A fresh audit: the report as the client sees it, what was cached and stored, and the funnel events.
    const first = await h.send("POST", "/api/audit-real-lite", { body: { url: "Example-Noodle.tw", source: "s".repeat(90), customQueries: [" 台北 牛肉麵 ", "", null, "大安區 宵夜"] } });
    const cache = { hit: false, key: JSON.parse(first.body).cache.key, ageSeconds: 0, expiresAt: "2026-12-14T04:00:00.000Z" };
    assert.match(cache.key, /^audit:[0-9a-f]{64}$/);
    assert.deepEqual(first, { status: 200, headers: JSON_HEADERS, body: asJson({ id: "real_lite_1", url: SITE, createdAt: NOW, algorithmVersion: "3.0.0", provider: "agnes", model: "agnes-2.0-flash", latencyMs: 1200, audit: {}, cache }) });
    assert.deepEqual(h.audits, [[SITE, { customQueries: ["台北 牛肉麵", "大安區 宵夜"] }]]);
    assert.deepEqual(h.stored, [[cache.key.slice("audit:".length), "real_lite_1"]]);
    assert.deepEqual(h.funnel.splice(0), [["audit_started", { host: "example-noodle.tw", source: "s".repeat(80) }],
      ["audit_completed", { host: "example-noodle.tw", reportId: "real_lite_1", algorithmVersion: "3.0.0", provider: "agnes", latencyMs: 1200, cacheHit: false, source: "s".repeat(80) }]]);

    // The same site and questions again, from another address: answered from memory without a second audit.
    const again = await h.send("POST", "/api/audit-real-lite", { body: { url: "https://example-noodle.tw/menu", customQueries: ["台北  牛肉麵", "大安區 宵夜"] }, ip: "198.51.100.7" });
    assert.deepEqual([again.status, JSON.parse(again.body).cache, JSON.parse(again.body).id, h.audits.length], [200, { ...cache, hit: true }, "real_lite_1", 1]);
    assert.deepEqual(h.funnel.splice(0), [["audit_started", { host: "example-noodle.tw", source: "direct" }], ["audit_cache_hit", { host: "example-noodle.tw", reportId: "real_lite_1", algorithmVersion: "3.0.0", ageSeconds: 0, source: "direct" }]]);
    // Asking again for a site just checked is refused for half an hour, cached or not.
    const cooling = await h.send("POST", "/api/audit-real-lite", { body: { url: "https://example-noodle.tw/menu" } });
    assert.deepEqual(cooling, { status: 429, headers: { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type", "Retry-After": "1800" }, body: asJson({ ok: false, error: "這個網址剛剛已經健檢過，請稍後再試。", code: "URL_COOLDOWN", retryAfterSeconds: 1800 }) });

    // A report D1 still holds is served, kept in memory, and its id answers the report routes.
    h.store.getByCacheKey = async (key) => ({ report: { id: "real_lite_from_d1", url: "https://second.example/", algorithmVersion: "3.0.0", model: "sonar", audit: {} }, cache: { hit: true, key, ageSeconds: 90, expiresAt: "2026-12-10T00:00:00.000Z" } });
    const fromStore = await h.send("POST", "/api/audit-real-lite", { body: { url: "second.example" } });
    assert.deepEqual([fromStore.status, JSON.parse(fromStore.body).id, JSON.parse(fromStore.body).provider, JSON.parse(fromStore.body).cache.ageSeconds, h.audits.length], [200, "real_lite_from_d1", "agnes", 90, 1]);
    assert.deepEqual(h.funnel.splice(0)[1], ["audit_cache_hit", { host: "second.example", reportId: "real_lite_from_d1", algorithmVersion: "3.0.0", ageSeconds: 90, source: "direct" }]);
    assert.equal(JSON.parse((await h.send("GET", "/api/report/real_lite_from_d1")).body).id, "real_lite_from_d1");
    // D1 failing on the way in or out is logged and does not fail the audit.
    h.store.getByCacheKey = async () => { throw new Error("D1 lookup timed out"); };
    h.store.set = async () => { throw new Error("D1 write refused"); };
    assert.equal((await h.send("POST", "/api/audit-real-lite", { body: { url: "third.example" } })).status, 200);
    assert.deepEqual(h.errors.splice(0), [["D1 report cache lookup failed", "D1 lookup timed out"], ["D1 report cache write failed", "D1 write refused"]]);
    assert.deepEqual([h.audits.at(-1), h.funnel.splice(0).map((entry) => entry[0])], [["https://third.example/", { customQueries: null }], ["audit_started", "audit_completed"]]);
  });

  await withServer({}, async (h) => {
    // Refusals before the audit: an unreadable body, no address, an address that does not parse, an unsafe target.
    for (const body of ["{not json", {}, { url: "http://[bad" }]) assert.equal((await h.send("POST", "/api/audit-real-lite", { body })).status, 500, JSON.stringify(body));
    assert.deepEqual(h.errors.splice(0).map((entry) => [entry[0], entry[1].name]).concat([h.errors.length]), [["audit-real-lite failed", "SyntaxError"], ["audit-real-lite failed", "Error"], ["audit-real-lite failed", "TypeError"], 0]);
    assert.deepEqual(JSON.parse((await h.send("POST", "/api/audit-real-lite", { body: {} })).body), JSON.parse(refused("URL is required")));
    h.errors.splice(0);
    h.assertSafePublicUrl = async () => { throw Object.assign(new Error("基於安全考量，不能檢測本機、私有網路或內部服務網址"), { statusCode: 400, stage: "url_safety" }); };
    assert.deepEqual(await h.send("POST", "/api/audit-real-lite", { body: { url: "http://127.0.0.1/" } }), { status: 400, headers: JSON_HEADERS, body: refused("基於安全考量，不能檢測本機、私有網路或內部服務網址", { stage: "url_safety" }) });
    h.assertSafePublicUrl = async (url) => url;
    assert.deepEqual([h.audits, h.funnel, h.errors.splice(0).length], [[], [], 1], "none of those reached the audit");

    // More than four questions, or two that differ only in case or spacing. The attempt still counts against the site's cooldown.
    for (const [url, customQueries] of [["a.example", ["1", "2", "3", "4", "5"]], ["b.example", ["Noodle  Shop", "noodle shop"]]]) {
      assert.deepEqual(await h.send("POST", "/api/audit-real-lite", { body: { url, customQueries } }), { status: 400, headers: JSON_HEADERS,
        body: asJson({ error: "自訂觀測題最多 4 題，且每題都必須不同；未填的題目會由系統依網站內容補足。", code: "invalid_custom_queries" }) });
    }
    assert.deepEqual([h.audits, h.funnel.splice(0).map((entry) => entry[0]), JSON.parse((await h.send("POST", "/api/audit-real-lite", { body: { url: "a.example" } })).body).code], [[], ["audit_started", "audit_started"], "URL_COOLDOWN"]);

    // The audit itself failing: its status and stage reach the client, and the slot is released.
    const crawlFailure = Object.assign(new Error("首頁資料不足，無法產生可信分數"), { statusCode: 422, stage: "crawl_quality", retryable: false, details: { fetchMethod: "http" } });
    h.runRealLiteAudit = async () => { throw crawlFailure; };
    assert.deepEqual(await h.send("POST", "/api/audit-real-lite", { body: { url: "c.example" } }), { status: 422, headers: JSON_HEADERS, body: refused("首頁資料不足，無法產生可信分數", { stage: "crawl_quality", details: { fetchMethod: "http" } }) });
    assert.deepEqual(h.errors.splice(0), [["audit-real-lite failed", crawlFailure]]);
    assert.equal(JSON.parse((await h.send("GET", "/api/rate-limit-state", { headers: ADMIN })).body).activeAudits, 0);
    // A limited report (the site could not be read) is answered but never cached.
    h.runRealLiteAudit = async (url) => ({ id: "real_lite_limited", url, model: "fetch-limited", homepage: { fetchBlocked: true }, audit: {} });
    const limited = JSON.parse((await h.send("POST", "/api/audit-real-lite", { body: { url: "d.example" } })).body);
    assert.deepEqual([limited.id, limited.model, "cache" in limited, JSON.parse((await h.send("GET", "/api/rate-limit-state", { headers: ADMIN })).body).auditCache.entries], ["real_lite_limited", "fetch-limited", false, 0]);
  });

  // The three ceilings, each with its Retry-After: audits in flight, requests per address, and the per-site cooldown above.
  await withServer({ MAX_ACTIVE_AUDITS: "1", RATE_LIMIT_IP_MAX: "2" }, async (h) => {
    let release;
    h.runRealLiteAudit = (url) => new Promise((resolve) => { release = () => resolve({ id: "real_lite_slow", url, audit: {} }); });
    const slow = h.send("POST", "/api/audit-real-lite", { body: { url: "slow.example" } });
    await new Promise((resolve) => setImmediate(resolve));
    const busy = await h.send("POST", "/api/audit-real-lite", { body: { url: "other.example" }, ip: "198.51.100.7" });
    assert.deepEqual([busy.status, busy.headers["Retry-After"], JSON.parse(busy.body)], [429, "30", { ok: false, error: "目前健檢請求較多，請稍後再試。", code: "CONCURRENCY_LIMIT", retryAfterSeconds: 30 }]);
    release();
    assert.equal((await slow).status, 200);
    h.runRealLiteAudit = async (url) => ({ id: "real_lite_quick", url, audit: {} });
    assert.equal((await h.send("POST", "/api/audit-real-lite", { body: { url: "second.example" } })).status, 200);
    const tooMany = await h.send("POST", "/api/audit-real-lite", { body: { url: "third.example" } });
    assert.deepEqual([tooMany.status, tooMany.headers["Retry-After"], JSON.parse(tooMany.body)], [429, "600", { ok: false, error: "你在短時間內送出太多健檢請求，請稍後再試。", code: "IP_RATE_LIMIT", retryAfterSeconds: 600 }]);
    assert.equal((await h.send("POST", "/api/audit-real-lite", { body: { url: "third.example" }, ip: "198.51.100.7" })).status, 200, "another address still has room");
  });
  // With the MCAC method selected the cache key belongs to the MCAC pipeline, so a Classic entry is not reused.
  await withServer({ GEOCHECK_METHOD: "mcac", GEOCHECK_MCAC_ENGINE: "perplexity" }, async (h) => {
    const mcac = JSON.parse((await h.send("POST", "/api/audit-real-lite", { body: { url: SITE } })).body).cache.key;
    await withServer({}, async (classic) => {
      assert.notEqual(JSON.parse((await classic.send("POST", "/api/audit-real-lite", { body: { url: SITE } })).body).cache.key, mcac);
    });
  });
}

async function reportAndLeadCases() {
  await withServer({}, async (h) => {
    const report = { id: "real lite/1", method: "mcac", url: "https://www.example-noodle.tw/menu", finalUrl: "https://www.example-noodle.tw/", createdAt: "2026-10-20T00:00:00Z", provider: "gemini", mcac: { probes: [] } };
    h.reports.set("real lite/1", report);
    h.reports.set("real%20lite%2F1", { id: "undecoded", url: SITE, audit: {} });
    h.reports.set("unrenderable", { id: "unrenderable", url: "not a url" });
    // The JSON route looks the id up as written; the page and the download decode it first.
    assert.deepEqual(await h.send("GET", "/api/report/real%20lite%2F1"), { status: 200, headers: JSON_HEADERS, body: asJson({ id: "undecoded", url: SITE, audit: {}, provider: "agnes", model: "agnes-2.0-flash" }) });
    assert.deepEqual(await h.send("GET", "/api/report/unknown"), { status: 404, headers: JSON_HEADERS, body: asJson({ error: "Report not found" }) });
    const page = await h.send("GET", "/report/real%20lite%2F1");
    assert.deepEqual([page.status, page.headers, page.body === reportHtml(report)], [200, HTML_HEADERS, true]);
    const download = await h.send("GET", "/report/real%20lite%2F1/markdown");
    assert.deepEqual([download.status, download.headers, download.body === reportMarkdown(report)], [200, { ...SECURITY_HEADERS, "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="example-noodle.tw-ai-visibility-report-2026-12-07.md"', "Access-Control-Allow-Origin": "*" }, true]);
    assert.equal((await h.send("GET", "/report/unrenderable/markdown")).headers["Content-Disposition"], 'attachment; filename="ai-visibility-report-ai-visibility-report-2026-12-07.md"');
    for (const target of ["/report/unknown", "/report/unknown/markdown"]) assert.deepEqual(await h.send("GET", target), { status: 404, headers: HTML_HEADERS, body: "<h1>Report not found</h1>" });
    // A D1 lookup that fails reads as not found; a report that cannot be rendered, or an id that cannot be decoded, is a 500.
    h.store.getById = async () => { throw new Error("D1 lookup timed out"); };
    assert.equal((await h.send("GET", "/report/elsewhere")).status, 404);
    assert.deepEqual(h.errors.splice(0), [["D1 report lookup failed", "D1 lookup timed out"]]);
    for (const target of ["/report/unrenderable", "/report/%E0%A4%A", "/report/%E0%A4%A/markdown"]) {
      assert.deepEqual(await h.send("GET", target), { status: 500, headers: JSON_HEADERS, body: asJson({ error: "Internal server error" }) }, target);
    }
    assert.deepEqual(h.errors.splice(0).map((entry) => entry[0].name), ["TypeError", "URIError", "URIError"]);
    assert.equal((await h.send("GET", "/api/report/%E0%A4%A")).status, 404, "the JSON route never decodes");
  });

  await withServer({}, async (h) => {
    const lead = { email: " owner@example-noodle.tw ", site: " https://example-noodle.tw/menu ", consent: true, name: " 王小明 ", need: " 想了解報告 ", interest: "i".repeat(90), source: "s".repeat(90), reportId: "r".repeat(130) };
    const refusals = [
      [{ email: undefined }, "email is required"], [{ email: 5 }, "email is required"], [{ site: "" }, "site is required"], [{ site: ["x"] }, "site is required"],
      [{ consent: "true" }, "請先同意本次聯絡所需的個人資料蒐集告知"], [{ email: "not-an-email" }, "email format is invalid"], [{ email: `${"a".repeat(250)}@example.com` }, "email too long"],
      [{ site: `https://example.com/${"p".repeat(500)}` }, "site URL too long"], [{ name: "n".repeat(101) }, "name too long"], [{ need: "n".repeat(1001) }, "need description too long (max 1000 chars)"],
      [{ site: "javascript:alert(1)" }, "site must be a valid http(s) URL"], [{ site: "example-noodle.tw" }, "site must be a valid http(s) URL"]
    ];
    for (const [change, error] of refusals) assert.deepEqual(await h.send("POST", "/api/leads", { body: { ...lead, ...change } }), { status: 400, headers: JSON_HEADERS, body: asJson({ error }) }, error);
    assert.deepEqual(await h.send("POST", "/api/leads", { body: "{not json" }), { status: 400, headers: JSON_HEADERS, body: asJson({ error: "Invalid JSON" }) });
    assert.deepEqual(await h.send("POST", "/api/leads", { body: JSON.stringify({ ...lead, need: "x".repeat(1_000_001) }) }), { status: 413, headers: JSON_HEADERS, body: asJson({ error: "Request body is too large" }) });
    assert.deepEqual([h.leads, h.funnel, h.errors, h.logs], [[], [], [], []]);

    const saved = await h.send("POST", "/api/leads", { body: lead });
    const [[file, line, rest]] = h.leads;
    const stored = JSON.parse(line);
    assert.match(stored.id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.deepEqual([file, rest, line.endsWith("}\n")], ["mock-api/leads.jsonl", ["utf8"], true]);
    assert.deepEqual(Object.keys(stored), ["id", "name", "email", "site", "need", "interest", "source", "reportId", "createdAt", "consentVersion", "consentedAt"]);
    assert.deepEqual(stored, { id: stored.id, name: "王小明", email: "owner@example-noodle.tw", site: "https://example-noodle.tw/menu", need: "想了解報告", interest: "i".repeat(80), source: "s".repeat(80), reportId: "r".repeat(120),
      createdAt: NOW, consentVersion: "2026-07-13", consentedAt: NOW });
    assert.deepEqual(saved, { status: 200, headers: JSON_HEADERS, body: asJson({ ok: true, leadId: stored.id, nextAction: "已收到資料；如需進一步了解，我們會透過 Email 聯絡" }) });
    assert.deepEqual(h.funnel.splice(0), [["lead_submitted", { leadId: stored.id, interest: "i".repeat(80), source: "s".repeat(80), reportId: "r".repeat(120) }]]);
    assert.deepEqual(h.logs.splice(0), [["New lead:", { ...stored, email: "[redacted]", name: "[redacted]" }]]);
    // Only the address, the site and consent are required; the rest takes its default.
    await h.send("POST", "/api/leads", { body: { email: "owner@example-noodle.tw", site: SITE, consent: true } });
    const minimal = JSON.parse(h.leads[1][1]);
    assert.deepEqual([minimal.name, minimal.need, minimal.interest, minimal.source, minimal.reportId, h.logs.splice(0)[0][1].name], ["", "", "diagnostic", "website", "", ""]);
    // The lead file refusing the write is a 500 that names nothing.
    fs.appendFileSync = () => { throw Object.assign(new Error("disk full"), { code: "ENOSPC" }); };
    assert.deepEqual(await h.send("POST", "/api/leads", { body: lead }), { status: 500, headers: JSON_HEADERS, body: asJson({ error: "Unable to save lead" }) });
    assert.deepEqual(h.errors.splice(0), [["lead submission failed", { code: "ENOSPC" }]]);
  });
}
