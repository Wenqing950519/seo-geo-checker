import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const port = 18991;
const child = spawn(process.execPath, ["services/cloudflare/audit/container-server.cjs"], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(port), GEOCHECK_SERVER_NO_LISTEN: "true" },
  stdio: ["ignore", "pipe", "pipe"]
});

try {
  await waitForReady(child);
  const invalid = await fetch(`http://127.0.0.1:${port}/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ report: { id: "invalid-render-fixture" } })
  });
  assert.equal(invalid.status, 502);
  const invalidBody = await invalid.json();
  assert.equal(invalidBody.error, "ERR_INVALID_URL");
  // The 2026-10-21 launch failures left only `audit_failed` behind: the container must say
  // what went wrong, so the Worker can store it with the job.
  assert.match(invalidBody.message, /Invalid URL/);
  assert.equal(invalidBody.stage, null);

  // An audit whose browser HTML is too thin fails while building the homepage, before any
  // network or provider call. The container names that stage instead of a bare `audit_failed`.
  const thin = await fetch(`http://127.0.0.1:${port}/audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example-thin.tw/", report_id: "real_lite_thin", browser_html: "<html><body>hi</body></html>" })
  });
  assert.equal(thin.status, 502);
  const thinBody = await thin.json();
  assert.equal(thinBody.error, "fetch_homepage");
  assert.equal(thinBody.stage, "fetch_homepage");
  assert.match(thinBody.message, /empty or too short/);

  // The Worker's download link renders Markdown in the container (PR #6 finding 2).
  const markdown = await fetch(`http://127.0.0.1:${port}/render-markdown`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ report: { id: "real_lite_md", method: "mcac", url: "https://www.example-noodle.tw/", finalUrl: "https://www.example-noodle.tw/", requestedUrl: "https://example-noodle.tw/", createdAt: "2026-10-20T00:00:00Z", mcac: { probes: [] } } })
  });
  assert.equal(markdown.status, 200);
  assert.match(markdown.headers.get("content-type"), /text\/markdown/);
  const markdownText = await markdown.text();
  assert.match(markdownText, /AI 能見度檢測單/);
  // The Worker measured the www entry for a typed apex (noodle3.com.tw, 2026-10-21): both show.
  assert.match(markdownText, /受檢網站：example-noodle\.tw/);
  assert.match(markdownText, /實際入口 https:\/\/www\.example-noodle\.tw\/（輸入 https:\/\/example-noodle\.tw\/）/);

  const health = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });
  await handlerCases();
  console.log("cloudflare audit container tests passed");
} finally {
  child.kill();
}

// Loads a fresh copy of the container server in this process and returns its request handler.
// The audit is a stand-in and the HTTP server never listens, so each case can state exactly
// what arrives and read back exactly what the handler wrote.
function loadHandler(audit) {
  const require = createRequire(import.meta.url);
  const Module = require("node:module");
  const http = require("node:http");
  const target = require.resolve("../services/cloudflare/audit/container-server.cjs");
  const real = { load: Module._load, createServer: http.createServer, noListen: process.env.GEOCHECK_SERVER_NO_LISTEN };
  const signals = ["SIGTERM", "SIGINT"].map((signal) => [signal, process.listeners(signal)]);
  let handler;
  delete require.cache[target];
  process.env.GEOCHECK_SERVER_NO_LISTEN = "true";
  http.createServer = (listener) => { handler = listener; return { listen() {}, close() {} }; };
  Module._load = function load(request, parent, ...rest) {
    return parent?.filename === target && request.endsWith("/real-lite-audit.js") ? { runRealLiteAudit: audit } : real.load.call(this, request, parent, ...rest);
  };
  try {
    require(target);
  } finally {
    Module._load = real.load;
    http.createServer = real.createServer;
    if (real.noListen === undefined) delete process.env.GEOCHECK_SERVER_NO_LISTEN; else process.env.GEOCHECK_SERVER_NO_LISTEN = real.noListen;
    for (const [signal, before] of signals) {
      for (const listener of process.listeners(signal)) if (!before.includes(listener)) process.removeListener(signal, listener);
    }
    delete require.cache[target];
  }
  return handler;
}

async function handlerCases() {
  const audits = [];
  const handler = loadHandler(async (url, options) => {
    audits.push({ url, keys: Object.keys(options), options });
    const failure = new URL(url).searchParams.get("fail");
    if (failure === "stage") throw Object.assign(new Error("m".repeat(300)), { stage: "s".repeat(150) });
    if (failure === "code") throw Object.assign(new Error("quota used up"), { code: "quota_exhausted", stage: "provider" });
    if (failure === "plain") throw new Error("boom");
    if (failure === "nothing") throw null;
    return { id: "from-audit", url };
  });
  // One request straight into the handler: the status, headers and body it wrote, and what it logged.
  const send = async (method, url, chunks = []) => {
    const seen = { status: 0, headers: null, body: "", logged: [] };
    const realError = console.error;
    console.error = (...args) => seen.logged.push(args);
    try {
      await handler({ method, url, async *[Symbol.asyncIterator]() { yield* chunks; } }, {
        writeHead(status, headers) { Object.assign(seen, { status, headers }); },
        end(body) { seen.body = body; }
      });
    } finally {
      console.error = realError;
    }
    return seen;
  };
  const post = (url, body) => send("POST", url, [typeof body === "string" ? body : JSON.stringify(body)]);
  const jsonHeaders = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  const answered = (status, body) => ({ status, headers: jsonHeaders, body: JSON.stringify(body), logged: [] });
  const failed = (status, error, message, stage) => ({ status, headers: jsonHeaders, body: JSON.stringify({ error, message, stage }),
    logged: [[JSON.stringify({ event: "audit_container_error", code: error, stage, message })]] });

  // Routing: health first, then only POST, then the three paths.
  assert.deepEqual(await send("GET", "/healthz"), answered(200, { ok: true }));
  assert.deepEqual(await send("GET", "/audit"), answered(405, { error: "method_not_allowed" }));
  assert.deepEqual(await send("PUT", "/healthz"), answered(405, { error: "method_not_allowed" }));
  assert.deepEqual(await post("/healthz", {}), answered(404, { error: "not_found" }));
  assert.deepEqual(await send("POST", "/elsewhere"), answered(404, { error: "not_found" }), "an empty body reads as {}");

  // /audit without browser HTML: the options the audit receives and the answer's shape.
  const site = "https://example-noodle.tw/";
  const plain = await post("/audit", { url: "https://example-noodle.tw", custom_queries: "not a list", report_id: 42, requested_url: 7 });
  assert.deepEqual(plain, answered(200, { report: { id: "from-audit", url: site }, crawl_path: "container_fallback" }));
  assert.deepEqual(audits.pop(), { url: site, keys: ["customQueries", "reportId", "requestedUrl"], options: { customQueries: null, reportId: undefined, requestedUrl: undefined } });
  await post("/audit", { url: site, custom_queries: ["台北 牛肉麵 推薦"], report_id: "real_lite_1", requested_url: "http://example-noodle.tw" });
  assert.deepEqual(audits.pop().options, { customQueries: ["台北 牛肉麵 推薦"], reportId: "real_lite_1", requestedUrl: "http://example-noodle.tw/" });

  // With browser HTML the homepage is built here and handed over.
  const html = `<html><head><title>範例牛肉麵</title></head><body><h1>範例牛肉麵</h1><p>${"紅燒牛肉麵 ".repeat(120)}</p></body></html>`;
  const rendered = await post("/audit", { url: site, browser_html: html });
  assert.deepEqual(rendered, answered(200, { report: { id: "from-audit", url: site }, crawl_path: "browser_run" }));
  const handed = audits.pop();
  assert.deepEqual(handed.keys, ["customQueries", "reportId", "requestedUrl", "homepage"]);
  assert.deepEqual([handed.options.homepage.fetchMethod, handed.options.homepage.finalUrl, handed.options.homepage.metadata.title, handed.options.homepage.crawlDiagnostics.selectedMethod],
    ["browser-run", site, "範例牛肉麵", "browser-run"]);

  // Refusals before the audit runs: an unsafe target, an unsafe requested_url, thin browser HTML.
  assert.deepEqual(await post("/audit", { url: "http://127.0.0.1/" }), failed(502, "audit_failed", "unsafe_public_url", null));
  assert.deepEqual(await post("/audit", { url: site, requested_url: "https://user:secret@example-noodle.tw/" }), failed(502, "audit_failed", "unsafe_public_url", null));
  assert.deepEqual(await post("/audit", {}), failed(502, "ERR_INVALID_URL", "Invalid URL", null));
  assert.deepEqual(await post("/audit", { url: site, browser_html: "<html><body>hi</body></html>" }), failed(502, "fetch_homepage", "Homepage HTML was empty or too short", "fetch_homepage"));
  assert.deepEqual(audits, [], "none of those reached the audit");

  // What the audit throws: code before stage, each field bounded, and a throw of nothing at all.
  assert.deepEqual(await post("/audit", { url: `${site}?fail=stage` }), failed(502, "s".repeat(120), "m".repeat(240), "s".repeat(120)));
  assert.deepEqual(await post("/audit", { url: `${site}?fail=code` }), failed(502, "quota_exhausted", "quota used up", "provider"));
  assert.deepEqual(await post("/audit", { url: `${site}?fail=plain` }), failed(502, "audit_failed", "boom", null));
  assert.deepEqual(await post("/audit", { url: `${site}?fail=nothing` }), failed(502, "audit_failed", "", null));

  // A body that is not JSON, and one over 2 MiB (answered 413 as soon as the limit is crossed).
  const garbled = await post("/audit", "{not json");
  assert.deepEqual([garbled.status, JSON.parse(garbled.body).error, JSON.parse(garbled.body).stage, garbled.logged.length], [502, "audit_failed", null, 1]);
  const oversized = await send("POST", "/audit", ["x".repeat(1024 * 1024), "x".repeat(1024 * 1024), "x", "never read"]);
  assert.deepEqual(oversized, failed(413, "request_too_large", "request_too_large", null));

  // /render and /render-markdown: a report object is required; the page and the download carry their own headers.
  const report = { id: "real_lite_md", method: "mcac", url: site, finalUrl: site, createdAt: "2026-10-20T00:00:00Z", mcac: { probes: [] } };
  for (const path of ["/render", "/render-markdown"]) {
    assert.deepEqual(await post(path, {}), answered(400, { error: "report_required" }));
    assert.deepEqual(await post(path, { report: "text" }), answered(400, { error: "report_required" }));
  }
  const page = await post("/render", { report });
  assert.deepEqual([page.status, page.headers, page.logged], [200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }, []]);
  assert.match(page.body, /^<!doctype html>[\s\S]*real_lite_md/i);
  const download = await post("/render-markdown", { report });
  assert.deepEqual([download.status, download.headers, download.logged], [200, { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" }, []]);
  assert.match(download.body, /AI 能見度檢測單/);
}

async function waitForReady(process) {
  let stderr = "";
  process.stderr.on("data", (chunk) => { stderr += chunk; });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`container server did not start: ${stderr}`)), 10_000);
    process.stdout.on("data", (chunk) => {
      if (String(chunk).includes("audit fallback container listening")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    process.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`container server exited with ${code}: ${stderr}`));
    });
  });
}
