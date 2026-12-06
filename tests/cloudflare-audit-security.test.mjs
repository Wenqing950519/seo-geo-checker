import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { register } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { cacheKey, normalizeUrl, resolveEntryUrl } from "../services/cloudflare/audit/src/entry-url.mjs";
import { clientKey } from "../services/cloudflare/audit/src/limits.mjs";

register("./fixtures/cloudflare-worker-hooks.mjs", import.meta.url);
globalThis.__WORKER_ENV__ = {};
const { default: worker } = await import("../services/cloudflare/audit/src/worker.js");
const admissionSchema = await (await import("node:fs/promises")).readFile(new URL("../services/api/migrations/0007_audit_request_admissions.sql", import.meta.url), "utf8");

test("public audit rejects internal literals, credentials and non-web ports before fetching", async () => {
  for (const target of ["http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fc00::1]/", "http://[fe80::1]/", "http://100.64.0.1/", "http://127.0.0.1./", "https://user:secret@example.com/", "http://example.com:8080/"]) {
    assert.throws(() => normalizeUrl(target), /invalid_target_url/, target);
  }
  const calls = [];
  const result = await resolveEntryUrl("https://example.com/", { fetch: async (url) => {
    calls.push(url);
    return new Response(null, { status: 302, headers: { Location: "http://[::ffff:127.0.0.1]/" } });
  } });
  assert.equal(result.reachable, false);
  assert.ok(calls.every((url) => !url.includes("[")), "IPv6 redirect must not be fetched");
});

test("concurrent public requests cannot exceed the per-client or daily paid-job ceiling", async () => {
  for (const limits of [{ daily: 20, per_ip: 2 }, { daily: 2, per_ip: 20 }]) {
    const sql = new DatabaseSync(":memory:");
    sql.exec(admissionSchema);
    sql.exec(`CREATE TABLE audit_jobs (job_id TEXT PRIMARY KEY, report_id TEXT, cache_key TEXT, site_url TEXT, custom_queries_json TEXT, status TEXT, created_at TEXT, updated_at TEXT, completed_at TEXT, diagnostics_json TEXT);
      CREATE TABLE audit_reports (report_id TEXT, cache_key TEXT, expires_at TEXT, created_at TEXT);`);
    const d1 = { prepare(query) {
      return { bind(...args) {
        return {
          async first() {
            const row = sql.prepare(query).get(...args) || null;
            // Model separate requests observing the same count before a remote D1 read returns.
            if (query.startsWith("SELECT COUNT")) await new Promise((resolve) => setTimeout(resolve, 20));
            return row;
          },
          async run() { return { meta: { changes: sql.prepare(query).run(...args).changes } }; }
        };
      } };
    } };
    const queued = [];
    const env = { REPORTS_DB: d1, AUDIT_ADMISSION_ENABLED: "true", AUDIT_LIMITS: JSON.stringify({ ...limits, per_ip_hours: 1 }), AUDIT_IP_PEPPER: "test-pepper-never-production", AUDIT_JOBS: { async send(job) { queued.push(job); } } };
    const previousFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response("public page");
    try {
      const results = await Promise.all(Array.from({ length: 8 }, (_, index) => worker.fetch(new Request("https://geocheck.example/api/audit-real-lite", {
        method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ url: `https://site${index}.example/` })
      }), env)));
      assert.equal(results.filter((response) => response.status === 202).length, 2, JSON.stringify(limits));
      assert.equal(results.filter((response) => response.status === 429).length, 6);
      assert.equal(queued.length, 2, "only atomically admitted jobs reach the paid queue");
      assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM audit_jobs").get().n, 2);
    } finally { globalThis.fetch = previousFetch; sql.close(); }
  }
});

test("public status excludes private failure details and all audit responses discourage indexing", async () => {
  const env = { REPORTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ status: "failed", report_id: "dummy-report", error_code: "provider_failed", diagnostics_json: JSON.stringify({ cache_hit: false, client: "private-client-hash", failure: { message: "private provider response" }, browser_error: "private-runtime-detail" }) }) }) }) } };
  const response = await worker.fetch(new Request("https://geocheck.example/api/status/dummy-job"), env);
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.doesNotMatch(body, /private-/);
  assert.doesNotMatch(body, /private provider response/);
  assert.match(response.headers.get("X-Robots-Tag") || "", /noindex/);
  assert.equal(JSON.parse(body).diagnostics.cache_hit, false, "keep the frontend's cache-hit indication");
});

test("oversized chunked audit requests stop reading at the byte ceiling", async () => {
  let pulls = 0;
  const body = new ReadableStream({ pull(controller) { pulls += 1; if (pulls <= 8) controller.enqueue(new Uint8Array(8192)); else controller.close(); } });
  const response = await worker.fetch(new Request("https://geocheck.example/api/audit-real-lite", { method: "POST", body, duplex: "half" }), {
    AUDIT_ADMISSION_ENABLED: "true", AUDIT_LIMITS: JSON.stringify({ daily: 2, per_ip: 2, per_ip_hours: 1 }), AUDIT_IP_PEPPER: "test-pepper-never-production"
  });
  assert.equal(response.status, 413);
  assert.ok(pulls <= 4, `read ${pulls} chunks after a 16 KiB limit`);
});

// ---- Route by route: the Worker against SQLite standing in for D1, a frozen clock, and stand-ins
// for the queue, the audit container and the network. Nothing here leaves the process. ----

const NOW = "2026-12-07T04:00:00.000Z";
const SITE = "https://example-noodle.tw/";
const LIMITS = { daily: 20, per_ip: 5, per_ip_hours: 1 };
const schemaFiles = ["0001_audit_reports.sql", "0002_audit_jobs_and_leads.sql", "0007_audit_request_admissions.sql"];
const fullSchema = (await Promise.all(schemaFiles.map((name) => readFile(new URL(`../services/api/migrations/${name}`, import.meta.url), "utf8")))).join("\n");

// One Worker environment per case. `stale` makes the early COUNT reads answer 0, the way separate
// requests see an old count; the conditional INSERT still reads the real rows.
function harness({ limits = LIMITS, vars = {}, stale = false } = {}) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(fullSchema);
  const real = { Date: globalThis.Date, fetch: globalThis.fetch, error: console.error, log: console.log };
  const state = { sql, queued: [], containers: [], logged: [], probes: [], container: null, site: () => new Response("<html></html>", { status: 200 }) };
  const fixed = real.Date.parse(NOW);
  globalThis.Date = class extends real.Date {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.startsWith("https://cloudflare-dns.com/dns-query?")) return Response.json({ Status: 0, Answer: [{ type: 1, data: "93.184.215.14" }] });
    state.probes.push(url);
    return state.site(url);
  };
  console.error = (...args) => state.logged.push(JSON.parse(args[0]));
  console.log = () => {};
  const bound = (query, args) => ({
    first: async () => {
      if (stale && query.startsWith("SELECT COUNT")) return { n: 0 };
      const row = sql.prepare(query).get(...args);
      return row ? { ...row } : null;
    },
    run: async () => ({ meta: { changes: sql.prepare(query).run(...args).changes } })
  });
  state.env = {
    REPORTS_DB: { prepare: (query) => ({ ...bound(query, []), bind: (...args) => bound(query, args) }), batch: async (statements) => { for (const statement of statements) await statement.run(); } },
    AUDIT_ADMISSION_ENABLED: "true",
    AUDIT_LIMITS: limits && JSON.stringify(limits),
    AUDIT_IP_PEPPER: "test-pepper-never-production",
    AUDIT_PIPELINE_VERSION: "pipeline-under-test",
    AUDIT_JOBS: { send: async (message) => { state.queued.push(message); } },
    AUDIT_FALLBACK: { get: (name) => ({ fetch: async (request) => {
      state.containers.push({ name, url: request.url, method: request.method, type: request.headers.get("content-type"), body: await request.json() });
      return state.container();
    } }) },
    ...vars
  };
  state.rows = (table) => sql.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map((row) => ({ ...row }));
  state.send = async (method, path, body, ip = "203.0.113.9") => {
    const init = { method, headers: { "CF-Connecting-IP": ip } };
    if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
    const response = await worker.fetch(new Request(`https://geocheck.example${path}`, init), state.env);
    const text = await response.text();
    return { status: response.status, headers: Object.fromEntries(response.headers), text, json: text.startsWith("{") ? JSON.parse(text) : undefined };
  };
  state.deliver = async (body, attempts = 1) => {
    const outcome = [];
    await worker.queue({ messages: [{ body, attempts, ack: () => outcome.push("ack"), retry: (options) => outcome.push(["retry", options]) }] }, state.env);
    return outcome;
  };
  state.close = () => { Object.assign(globalThis, { Date: real.Date, fetch: real.fetch }); console.error = real.error; console.log = real.log; sql.close(); };
  return state;
}

async function withHarness(options, run) {
  const state = harness(options);
  try { await run(state); } finally { state.close(); }
}

const JSON_RESPONSE_HEADERS = {
  "cache-control": "no-store", "cdn-cache-control": "no-store", "content-type": "application/json; charset=utf-8", "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow"
};
const PAUSED = { error: "New audits are temporarily paused", code: "service_unavailable" };
const RATE_LIMITED = { error: "檢測次數太頻繁，請稍後再試。", code: "rate_limited" };
const DAILY_LIMIT = { error: "今日免費檢測額度已滿，請明天再試。", code: "daily_limit_reached" };
const REFUSED = { error: "Unable to process audit", code: "internal_error" };
// Seconds from the frozen clock (12:00 in Taipei) to the next Taipei midnight.
const UNTIL_TAIPEI_MIDNIGHT = "43200";
const hmacClient = (ip) => clientKey(ip, "test-pepper-never-production");
const storedReport = (sql, id, { cacheKey: key = "unrelated", expires = "2026-12-08T00:00:00.000Z", created = "2026-12-01T00:00:00.000Z", json = JSON.stringify({ id, url: SITE }) } = {}) => sql.prepare(
  "INSERT INTO audit_reports VALUES (?, ?, 'https://example-noodle.tw', 'automatic', 'v', 'p', 'a', 'e', ?, ?, ?, 'hash', ?)").run(id, key, created, created, expires, json);
const storedJob = (sql, id, { status = "queued", site = SITE, queries = "[]", diagnostics = "{}", created = NOW, reportId = `report-of-${id}` } = {}) => sql.prepare(
  "INSERT INTO audit_jobs (job_id, report_id, cache_key, site_url, custom_queries_json, status, diagnostics_json, created_at, updated_at) VALUES (?, ?, 'job-cache-key', ?, ?, ?, ?, ?, ?)").run(id, reportId, site, queries, status, diagnostics, created, created);

test("health reports each dependency and turns 503 when D1 does not answer", async () => {
  await withHarness({}, async (h) => {
    const up = await h.send("GET", "/healthz");
    assert.deepEqual([up.status, up.headers, up.text], [200, JSON_RESPONSE_HEADERS,
      JSON.stringify({ ok: true, d1: true, queue: true, browser: false, egress_policy: "cloudflare-gateway-v1", container: true, admission_enabled: true, limits_configured: true })]);
    Object.assign(h.env, { AUDIT_ADMISSION_ENABLED: "TRUE", AUDIT_LIMITS: "not json", AUDIT_JOBS: undefined, AUDIT_FALLBACK: undefined });
    assert.deepEqual((await h.send("GET", "/healthz")).json, { ok: true, d1: true, queue: false, browser: false, egress_policy: "cloudflare-gateway-v1", container: false, admission_enabled: true, limits_configured: false });
    Object.assign(h.env, { AUDIT_ADMISSION_ENABLED: "yes", REPORTS_DB: { prepare: () => { throw new Error("D1 is down"); } } });
    const down = await h.send("GET", "/healthz");
    assert.deepEqual([down.status, down.json.ok, down.json.d1, down.json.admission_enabled, h.logged], [503, false, false, false, []]);
  });
});

test("routes are matched by method and exact path; everything else is a JSON 404", async () => {
  await withHarness({}, async (h) => {
    for (const [method, path] of [["POST", "/healthz"], ["GET", "/api/audit-real-lite"], ["GET", "/api/leads"], ["DELETE", "/api/status/job"], ["POST", "/report/x"], ["GET", "/api/status/a/b"], ["GET", "/report/a/markdown/extra"], ["GET", "/"], ["GET", "/healthz/"]]) {
      const missing = await h.send(method, path, method === "GET" ? undefined : "{}");
      assert.deepEqual([missing.status, missing.headers, missing.json], [404, JSON_RESPONSE_HEADERS, { error: "Not found" }], `${method} ${path}`);
    }
    assert.deepEqual([h.rows("audit_request_admissions"), h.logged], [[], []]);
  });
});

test("a new audit is refused before any work while paused, unconfigured, malformed or over the request ceiling", async () => {
  await withHarness({ vars: { AUDIT_ADMISSION_ENABLED: "false" } }, async (h) => {
    assert.deepEqual([(await h.send("POST", "/api/audit-real-lite", "{not json")).status, (await h.send("POST", "/api/audit-real-lite", { url: SITE })).json, h.logged], [503, PAUSED, []]);
  });
  await withHarness({ limits: null }, async (h) => {
    const unconfigured = await h.send("POST", "/api/audit-real-lite", { url: SITE });
    assert.deepEqual([unconfigured.status, unconfigured.json, h.logged], [503, PAUSED, [{ event: "audit_limits_missing" }]]);
  });
  await withHarness({}, async (h) => {
    // The body, then the target, then the custom questions; each failure names nothing internal.
    const garbled = await h.send("POST", "/api/audit-real-lite", "{not json");
    assert.deepEqual([garbled.status, garbled.headers, garbled.json], [500, JSON_RESPONSE_HEADERS, REFUSED]);
    assert.deepEqual([(await h.send("POST", "/api/audit-real-lite", "x".repeat(17_000))).status, (await h.send("POST", "/api/audit-real-lite", {})).status], [413, 400]);
    for (const url of ["http://127.0.0.1/", "https://user:secret@example.com/", "https://example.com:8443/", "ftp://example.com/"]) {
      const unsafe = await h.send("POST", "/api/audit-real-lite", { url });
      assert.deepEqual([unsafe.status, unsafe.json], [400, REFUSED], url);
    }
    for (const customQueries of [["a", "b", "c", "d", "e"], ["台北牛肉麵", " 台北牛肉麵 "], ["Noodle", "noodle"]]) {
      const invalid = await h.send("POST", "/api/audit-real-lite", { url: SITE, customQueries });
      assert.deepEqual([invalid.status, invalid.json], [400, { error: "自訂觀測題最多 4 題，且每題都必須不同。", code: "invalid_custom_queries" }]);
    }
    assert.deepEqual([h.probes, h.queued, h.rows("audit_jobs"), h.rows("audit_request_admissions")], [[], [], [], []], "none of those probed the site, wrote a row or queued a job");
    assert.deepEqual(h.logged, Array.from({ length: 7 }, () => ({ event: "audit_api_error", code: "internal_error" })));
    // Twenty requests from one client inside five minutes; the twenty-first is turned away before the probe.
    const client = await hmacClient("203.0.113.9");
    for (let index = 0; index < 20; index += 1) h.sql.prepare("INSERT INTO audit_request_admissions VALUES (?, ?, ?)").run(`earlier-${index}`, client, Date.now() - 60_000);
    const flooded = await h.send("POST", "/api/audit-real-lite", { url: SITE });
    assert.deepEqual([flooded.status, flooded.json, flooded.headers["retry-after"], h.probes, h.rows("audit_jobs")], [429, RATE_LIMITED, undefined, [], []]);
  });
});

test("an admitted audit stores what was typed, the entry that answered and the keyed client, then queues one job", async () => {
  await withHarness({}, async (h) => {
    h.site = (url) => url === "https://www.example-noodle.tw/" ? new Response("ok") : Response.redirect("https://www.example-noodle.tw/", 301);
    const accepted = await h.send("POST", "/api/audit-real-lite", { url: "Example-Noodle.tw", customQueries: [" 台北 牛肉麵 推薦 ", "", null, "大安區 宵夜"] });
    const [job] = h.rows("audit_jobs");
    assert.match(job.job_id, /^aud_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.match(job.report_id, /^real_lite_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.deepEqual([accepted.status, accepted.headers, accepted.text], [202, { ...JSON_RESPONSE_HEADERS, location: `/api/status/${job.job_id}` },
      JSON.stringify({ job_id: job.job_id, report_id: job.report_id, status: "queued", poll_url: `/api/status/${job.job_id}` })]);
    assert.deepEqual(h.probes, ["https://example-noodle.tw/", "https://www.example-noodle.tw/"]);
    assert.deepEqual(job, {
      job_id: job.job_id, report_id: job.report_id,
      cache_key: await cacheKey("https://www.example-noodle.tw/", ["台北 牛肉麵 推薦", "大安區 宵夜"], "pipeline-under-test"),
      site_url: SITE, custom_queries_json: '["台北 牛肉麵 推薦","大安區 宵夜"]', status: "queued", attempt_count: 0, lease_token: null, lease_expires_at: null, error_code: null,
      diagnostics_json: JSON.stringify({ cache_hit: false, entry_url: "https://www.example-noodle.tw/", entry_reachable: true, client: await hmacClient("203.0.113.9") }),
      created_at: NOW, updated_at: NOW, completed_at: null
    });
    assert.deepEqual([h.queued, h.rows("audit_request_admissions").length, h.logged], [[{ job_id: job.job_id }], 1, []]);
    // A site nothing reaches is still admitted, with the typed address as its entry; a non-list of questions means none.
    h.site = () => { throw new TypeError("fetch failed"); };
    await h.send("POST", "/api/audit-real-lite", { url: "dead.example", customQueries: "台北牛肉麵" });
    const dead = h.rows("audit_jobs")[1];
    assert.deepEqual([dead.site_url, dead.custom_queries_json, JSON.parse(dead.diagnostics_json).entry_url, JSON.parse(dead.diagnostics_json).entry_reachable, h.queued.length],
      ["https://dead.example/", "[]", "https://dead.example/", false, 2]);
  });
});

test("an unexpired report for the same site, questions and pipeline is reused without a job, a client mark or a limit check", async () => {
  await withHarness({ limits: { daily: 1, per_ip: 1, per_ip_hours: 1 } }, async (h) => {
    const key = await cacheKey(SITE, [], "pipeline-under-test");
    storedReport(h.sql, "report-expired", { cacheKey: key, expires: NOW, created: "2026-12-06T00:00:00.000Z" });
    storedReport(h.sql, "report-older", { cacheKey: key, created: "2026-12-02T00:00:00.000Z" });
    storedReport(h.sql, "report-newest", { cacheKey: key, created: "2026-12-05T00:00:00.000Z" });
    storedReport(h.sql, "report-other-questions", { cacheKey: await cacheKey(SITE, ["台北牛肉麵"], "pipeline-under-test"), created: "2026-12-06T12:00:00.000Z" });
    // The one fresh job the limits allow is already used up.
    storedJob(h.sql, "aud_earlier", { diagnostics: JSON.stringify({ cache_hit: false, client: await hmacClient("203.0.113.9") }) });
    for (const typed of ["example-noodle.tw", "https://example-noodle.tw/menu?x=1"]) {
      const hit = await h.send("POST", "/api/audit-real-lite", { url: typed });
      const job = h.rows("audit_jobs").at(-1);
      assert.deepEqual([hit.status, hit.json], [202, { job_id: job.job_id, report_id: "report-newest", status: "completed", poll_url: `/api/status/${job.job_id}` }]);
      assert.deepEqual([job.status, job.completed_at, job.report_id, job.diagnostics_json], ["completed", NOW, "report-newest", JSON.stringify({ cache_hit: true, entry_url: new URL(typed.startsWith("http") ? typed : SITE).href, entry_reachable: true })]);
    }
    assert.deepEqual([h.queued, h.rows("audit_jobs").length], [[], 3]);
    // Different questions miss the cache and meet the limits.
    assert.deepEqual((await h.send("POST", "/api/audit-real-lite", { url: SITE, customQueries: ["另一題"] })).json, RATE_LIMITED);
  });
});

test("fresh audits stop at the per-client ceiling and at the daily ceiling; cached answers never count", async () => {
  await withHarness({ limits: { daily: 20, per_ip: 2, per_ip_hours: 3 } }, async (h) => {
    const mine = await hmacClient("203.0.113.9");
    storedJob(h.sql, "aud_cached", { diagnostics: JSON.stringify({ cache_hit: true, client: mine }) });
    storedJob(h.sql, "aud_old", { diagnostics: JSON.stringify({ cache_hit: false, client: mine }), created: "2026-12-07T00:59:59.999Z" });
    storedJob(h.sql, "aud_recent", { diagnostics: JSON.stringify({ client: mine }), created: "2026-12-07T01:00:00.000Z" });
    storedJob(h.sql, "aud_other", { diagnostics: JSON.stringify({ cache_hit: false, client: await hmacClient("198.51.100.7") }) });
    assert.equal((await h.send("POST", "/api/audit-real-lite", { url: "first.example" })).status, 202, "one job inside the three-hour window so far");
    const third = await h.send("POST", "/api/audit-real-lite", { url: "second.example" });
    assert.deepEqual([third.status, third.json, third.headers["retry-after"]], [429, RATE_LIMITED, undefined]);
    assert.equal((await h.send("POST", "/api/audit-real-lite", { url: "second.example" }, "198.51.100.7")).status, 202, "another client still has room");
    // An IPv6 client is counted by its /64.
    assert.deepEqual([await hmacClient("2001:db8:1:2:aaaa::1"), (await h.send("POST", "/api/audit-real-lite", { url: "v6.example" }, "2001:db8:1:2:aaaa::1")).status], [await hmacClient("2001:db8:1:2::9"), 202]);
    assert.equal(JSON.parse(h.rows("audit_jobs").at(-1).diagnostics_json).client, await hmacClient("2001:db8:1:2::"));
  });
  await withHarness({ limits: { daily: 2, per_ip: 9, per_ip_hours: 1 } }, async (h) => {
    // The day starts at Taipei midnight: 16:00 UTC the day before.
    storedJob(h.sql, "aud_yesterday", { created: "2026-12-06T15:59:59.999Z" });
    storedJob(h.sql, "aud_today", { created: "2026-12-06T16:00:00.000Z" });
    storedJob(h.sql, "aud_today_cached", { created: "2026-12-07T03:00:00.000Z", diagnostics: JSON.stringify({ cache_hit: true }) });
    assert.equal((await h.send("POST", "/api/audit-real-lite", { url: "first.example" })).status, 202);
    const full = await h.send("POST", "/api/audit-real-lite", { url: "second.example" }, "198.51.100.7");
    assert.deepEqual([full.status, full.json, full.headers["retry-after"], h.queued.length], [429, DAILY_LIMIT, UNTIL_TAIPEI_MIDNIGHT, 1]);
  });
});

test("the conditional insert, not the early counts, decides admission", async () => {
  // The early reads see nothing, as concurrent requests would; the insert sees the real rows.
  for (const limits of [{ daily: 1, per_ip: 9, per_ip_hours: 1 }, { daily: 9, per_ip: 1, per_ip_hours: 1 }]) {
    await withHarness({ limits, stale: true }, async (h) => {
      storedJob(h.sql, "aud_earlier", { diagnostics: JSON.stringify({ cache_hit: false, client: await hmacClient("203.0.113.9") }) });
      const late = await h.send("POST", "/api/audit-real-lite", { url: SITE });
      assert.deepEqual([late.status, late.json, late.headers["retry-after"], h.queued, h.rows("audit_jobs").length], [429, RATE_LIMITED, undefined, [], 1], JSON.stringify(limits));
    });
  }
  // With a true count after the refusal, a full day is reported as such, with its Retry-After.
  await withHarness({ limits: { daily: 1, per_ip: 9, per_ip_hours: 1 } }, async (h) => {
    storedJob(h.sql, "aud_earlier");
    const early = [0, 0];
    const realPrepare = h.env.REPORTS_DB.prepare;
    h.env.REPORTS_DB.prepare = (query) => {
      const statement = realPrepare(query);
      return !query.startsWith("SELECT COUNT") ? statement : { bind: (...args) => ({ first: async () => early.length ? { n: early.pop() } : statement.bind(...args).first() }) };
    };
    const late = await h.send("POST", "/api/audit-real-lite", { url: SITE });
    assert.deepEqual([late.status, late.json, late.headers["retry-after"], h.queued], [429, DAILY_LIMIT, UNTIL_TAIPEI_MIDNIGHT, []]);
  });
});

test("status, stored report, download and page routes read D1 and nothing else", async () => {
  await withHarness({}, async (h) => {
    const report = { id: "real lite/1", method: "mcac", url: SITE, finalUrl: SITE, createdAt: "2026-10-20T00:00:00Z", provider: "gemini", mcac: { probes: [] } };
    storedReport(h.sql, "real lite/1", { json: JSON.stringify(report) });
    storedReport(h.sql, "damaged", { json: "{not json" });
    storedJob(h.sql, "aud 1", { status: "failed", diagnostics: JSON.stringify({ cache_hit: true, client: "keyed-client", failure: { message: "provider detail" } }) });
    h.sql.prepare("UPDATE audit_jobs SET error_code = 'audit_container_http_502' WHERE job_id = 'aud 1'").run();
    storedJob(h.sql, "aud_2", { diagnostics: JSON.stringify({ cache_hit: "true" }) });
    storedJob(h.sql, "aud_3", { diagnostics: "{not json" });

    const failed = await h.send("GET", "/api/status/aud%201");
    assert.deepEqual([failed.status, failed.headers, failed.text], [200, JSON_RESPONSE_HEADERS, JSON.stringify({ status: "failed", reportId: "report-of-aud 1", error_code: "audit_container_http_502", diagnostics: { cache_hit: true } })]);
    assert.deepEqual((await h.send("GET", "/api/status/aud_2")).json, { status: "queued", reportId: "report-of-aud_2", error_code: null, diagnostics: { cache_hit: false } });
    assert.deepEqual([(await h.send("GET", "/api/status/unknown")).status, (await h.send("GET", "/api/status/unknown")).json], [404, { error: "Job not found" }]);
    assert.deepEqual([(await h.send("GET", "/api/status/aud_3")).json, (await h.send("GET", "/api/status/%E0%A4%A")).status], [REFUSED, 500]);

    const stored = await h.send("GET", "/api/report/real%20lite%2F1");
    assert.deepEqual([stored.status, stored.headers, stored.json], [200, JSON_RESPONSE_HEADERS, report]);
    for (const id of ["unknown", "damaged"]) assert.deepEqual([(await h.send("GET", `/api/report/${id}`)).status, (await h.send("GET", `/api/report/${id}`)).json], [404, { error: "Report not found" }]);

    const download = await h.send("GET", "/report/real%20lite%2F1/markdown");
    assert.deepEqual([download.status, download.headers], [200, {
      "cache-control": "no-store", "content-disposition": 'attachment; filename="geocheck-reallite1.md"', "content-type": "text/markdown; charset=utf-8",
      "referrer-policy": "strict-origin-when-cross-origin", "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow"
    }]);
    assert.match(download.text, /AI 能見度檢測單/);
    assert.deepEqual([(await h.send("GET", "/report/unknown/markdown")).status, (await h.send("GET", "/report/unknown/markdown")).json], [404, { error: "Report not found" }]);

    const page = await h.send("GET", "/report/real%20lite%2F1");
    assert.deepEqual([page.status, page.headers], [200, {
      "cache-control": "no-store", "content-type": "text/html; charset=utf-8",
      "referrer-policy": "strict-origin-when-cross-origin", "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow"
    }]);
    assert.ok(page.text.startsWith("<!doctype html>") && page.text.includes("G-CBTTKVLT82") && page.text.endsWith("</html>"));
    const absent = await h.send("GET", "/report/damaged");
    assert.deepEqual([absent.status, absent.text, absent.headers["content-type"], absent.headers["x-robots-tag"], absent.headers["cache-control"]], [404, "<h1>Report not found</h1>", "text/html; charset=utf-8", "noindex, nofollow", undefined]);
    assert.deepEqual([h.containers, h.queued, h.probes, h.rows("audit_request_admissions")], [[], [], [], []]);
  });
});

test("a lead is checked field by field, counted against the request ceiling and stored trimmed", async () => {
  await withHarness({}, async (h) => {
    const lead = { email: " owner@example-noodle.tw ", site: "example-noodle.tw", consent: true, name: " 王小明 ", need: " 想了解報告 ", interest: "i".repeat(90), source: "s".repeat(90), reportId: "r".repeat(130) };
    const required = { error: "email 與個人資料同意為必填" };
    const tooLong = { error: "欄位長度超過限制" };
    for (const [change, status, body] of [
      [{ site: "http://127.0.0.1/" }, 400, REFUSED], [{ site: undefined, email: "bad" }, 400, REFUSED],
      [{ email: "not-an-email" }, 400, required], [{ email: "a b@example.com" }, 400, required], [{ consent: "true" }, 400, required], [{ consent: undefined }, 400, required],
      [{ email: `${"a".repeat(250)}@example.com` }, 400, tooLong], [{ need: "n".repeat(1001) }, 400, tooLong], [{ name: "n".repeat(101) }, 400, tooLong]
    ]) {
      const refused = await h.send("POST", "/api/leads", { ...lead, ...change });
      assert.deepEqual([refused.status, refused.json], [status, body], JSON.stringify(change).slice(0, 60));
    }
    assert.deepEqual([h.rows("audit_leads"), h.rows("audit_request_admissions")], [[], []]);

    const saved = await h.send("POST", "/api/leads", lead);
    const [row] = h.rows("audit_leads");
    assert.match(row.lead_id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.deepEqual([saved.status, saved.headers, saved.text], [200, JSON_RESPONSE_HEADERS, JSON.stringify({ ok: true, leadId: row.lead_id, nextAction: "已收到資料；如需進一步了解，我們會透過 Email 聯絡" })]);
    assert.deepEqual(row, { lead_id: row.lead_id, name: "王小明", email: "owner@example-noodle.tw", site_url: SITE, need: "想了解報告", interest: "i".repeat(80), source: "s".repeat(80), report_id: "r".repeat(120),
      consent_version: "2026-07-13", consented_at: NOW, created_at: NOW });
    await h.send("POST", "/api/leads", { email: "owner@example-noodle.tw", site: SITE, consent: true });
    assert.deepEqual(Object.values(h.rows("audit_leads")[1]).slice(1, 8), ["", "owner@example-noodle.tw", SITE, "", "diagnostic", "website", ""]);
    assert.equal(h.rows("audit_request_admissions").length, 2);

    const client = await hmacClient("203.0.113.9");
    for (let index = 0; index < 18; index += 1) h.sql.prepare("INSERT INTO audit_request_admissions VALUES (?, ?, ?)").run(`earlier-${index}`, client, Date.now());
    const flooded = await h.send("POST", "/api/leads", lead);
    assert.deepEqual([flooded.status, flooded.json, h.rows("audit_leads").length], [429, { error: "請稍後再試。", code: "rate_limited" }, 2]);
    h.env.AUDIT_LIMITS = "";
    const unconfigured = await h.send("POST", "/api/leads", lead, "198.51.100.7");
    assert.deepEqual([unconfigured.status, unconfigured.json], [503, { error: "Unable to process request", code: "service_unavailable" }]);
  });
});

const containerReport = (extra = {}) => ({ id: "id-from-container", method: "mcac", url: "https://www.example-noodle.tw/", createdAt: "2026-12-07T03:59:00.000Z", ...extra });

test("a queued job is leased, measured in the one audit container and stored under its own report id", async () => {
  await withHarness({}, async (h) => {
    globalThis.__WORKER_ENV__.AUDIT_PIPELINE_VERSION = "pipeline-from-worker-env";
    const client = await hmacClient("203.0.113.9");
    storedJob(h.sql, "aud_1", { site: "https://example-noodle.tw/", queries: '["台北 牛肉麵 推薦"]', diagnostics: JSON.stringify({ cache_hit: false, entry_url: "https://WWW.Example-Noodle.tw/menu", entry_reachable: true, client }) });
    const report = containerReport({ pipelineVersion: "pipeline-from-report", probeSetVersion: "probes-1", algorithmVersion: "mcac-0.2.0", entity: { name: "範例牛肉麵" } });
    h.container = () => Response.json({ report, crawl_path: "container_fallback" });

    assert.deepEqual(await h.deliver({ job_id: "aud_1" }), ["ack"]);
    assert.deepEqual(h.containers, [{ name: "audit-runner", url: "http://audit-container/audit", method: "POST", type: "application/json",
      body: { url: "https://www.example-noodle.tw/menu", requested_url: "https://example-noodle.tw/", report_id: "report-of-aud_1", custom_queries: ["台北 牛肉麵 推薦"] } }]);
    const [job] = h.rows("audit_jobs");
    assert.match(job.lease_token, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.deepEqual({ ...job, lease_token: "" }, {
      job_id: "aud_1", report_id: "report-of-aud_1", cache_key: "job-cache-key", site_url: "https://example-noodle.tw/", custom_queries_json: '["台北 牛肉麵 推薦"]',
      status: "completed", attempt_count: 1, lease_token: "", lease_expires_at: "2026-12-07T04:15:00.000Z", error_code: null,
      diagnostics_json: JSON.stringify({ cache_hit: false, entry_url: "https://WWW.Example-Noodle.tw/menu", entry_reachable: true, client, egress_policy: "cloudflare-gateway-v1", browser_run: "disabled", crawl_path: "container_fallback" }),
      created_at: NOW, updated_at: NOW, completed_at: NOW
    });
    const storedJson = JSON.stringify({ ...report, id: "report-of-aud_1" });
    assert.deepEqual(h.rows("audit_reports"), [{
      report_id: "report-of-aud_1", cache_key: "job-cache-key", site_origin: "https://www.example-noodle.tw", query_mode: "custom", query_set_version: "probes-1", pipeline_version: "pipeline-from-report",
      algorithm_version: "mcac-0.2.0", entity_name: "範例牛肉麵", created_at: "2026-12-07T03:59:00.000Z", stored_at: NOW, expires_at: "2026-12-14T04:00:00.000Z",
      report_hash: createHash("sha256").update(storedJson).digest("hex"), report_json: storedJson
    }]);
    assert.deepEqual((await h.send("GET", "/api/report/report-of-aud_1")).json.id, "report-of-aud_1");

    // A Classic report names its versions elsewhere; a bare one falls back to the Worker's pipeline and "unknown".
    storedJob(h.sql, "aud_2", { site: "https://example.com/a", diagnostics: JSON.stringify({ entry_url: "not a url" }) });
    h.container = () => Response.json({ report: { queryPlanning: { queryPlan: { query_set_version: "plan-7" } }, probeSetVersion: "ignored", audit: { score: { algorithm_version: "ai-trust-1.0.0" }, query_planning: { entity_name: "Example" } }, algorithmVersion: "ignored", entity: { name: "ignored" }, limited: true } });
    await h.deliver({ job_id: "aud_2" });
    const classic = h.rows("audit_reports")[1];
    assert.deepEqual([classic.site_origin, classic.query_mode, classic.query_set_version, classic.pipeline_version, classic.algorithm_version, classic.entity_name, classic.created_at],
      ["https://example.com", "automatic", "plan-7", "pipeline-from-worker-env", "ai-trust-1.0.0", "Example", NOW]);
    assert.deepEqual([h.containers[1].body, h.rows("audit_jobs")[1].status, JSON.parse(h.rows("audit_jobs")[1].diagnostics_json)],
      [{ url: "https://example.com/a", requested_url: "https://example.com/a", report_id: "report-of-aud_2", custom_queries: [] }, "completed_with_limitations", { entry_url: "not a url", egress_policy: "cloudflare-gateway-v1", browser_run: "disabled", crawl_path: "unknown" }]);
    delete globalThis.__WORKER_ENV__.AUDIT_PIPELINE_VERSION;
    for (const [id, limitedReport] of [["aud_3", { model: "fetch-limited" }], ["aud_4", { homepage: { fetchBlocked: true } }], ["aud_5", { limited: "yes", homepage: { fetchBlocked: "true" } }]]) {
      storedJob(h.sql, id);
      h.container = () => Response.json({ report: limitedReport, crawl_path: "browser_run" });
      await h.deliver({ job_id: id });
    }
    assert.deepEqual(h.rows("audit_jobs").slice(2).map((row) => row.status), ["completed_with_limitations", "completed_with_limitations", "completed"]);
    assert.deepEqual(h.rows("audit_reports").slice(2).map((row) => [row.query_set_version, row.pipeline_version, row.algorithm_version, row.entity_name]), Array.from({ length: 3 }, () => ["unknown", "unknown", "unknown", "unknown"]));

    // Storing again under the same report id refreshes the stored copy and keeps the first row's descriptive columns.
    storedJob(h.sql, "aud_6", { reportId: "report-of-aud_1", queries: "[]" });
    h.container = () => Response.json({ report: containerReport({ entity: { name: "改名後" } }) });
    await h.deliver({ job_id: "aud_6" });
    const [refreshed] = h.rows("audit_reports");
    assert.deepEqual([h.rows("audit_reports").length, refreshed.entity_name, refreshed.query_mode, JSON.parse(refreshed.report_json).entity.name], [5, "範例牛肉麵", "custom", "改名後"]);
    assert.deepEqual(h.logged, []);
  });
});

test("a delivery with nothing to do is acknowledged without touching the container", async () => {
  await withHarness({}, async (h) => {
    storedJob(h.sql, "aud_done", { status: "completed" });
    storedJob(h.sql, "aud_failed", { status: "failed" });
    storedJob(h.sql, "aud_running", { status: "running" });
    for (const body of [{ job_id: "aud_done" }, { job_id: "aud_failed" }, { job_id: "aud_running" }, { job_id: "unknown" }, {}, undefined]) assert.deepEqual(await h.deliver(body), ["ack"]);
    assert.deepEqual([h.containers, h.logged, h.rows("audit_jobs").map((row) => [row.status, row.attempt_count, row.lease_token])], [[], [], [["completed", 0, null], ["failed", 0, null], ["running", 0, null]]]);
  });
});

test("a failed attempt goes back to the queue once with its reason; the second failure ends the job", async () => {
  await withHarness({}, async (h) => {
    storedJob(h.sql, "aud_1", { diagnostics: JSON.stringify({ cache_hit: false, client: "keyed-client" }) });
    h.container = () => Response.json({ error: "crawl_quality", message: "首頁資料不足，無法產生可信分數", stage: "crawl_quality" }, { status: 502 });
    assert.deepEqual(await h.deliver({ job_id: "aud_1" }, 1), [["retry", { delaySeconds: 60 }]]);
    const first = { code: "audit_container_http_502", message: "首頁資料不足，無法產生可信分數", stage: "crawl_quality", container_error: "crawl_quality", attempt: 1 };
    assert.deepEqual(h.logged, [{ event: "audit_job_failed", job_id: "aud_1", ...first }]);
    let [job] = h.rows("audit_jobs");
    assert.deepEqual([job.status, job.attempt_count, job.lease_token, job.lease_expires_at, job.error_code, job.completed_at, JSON.parse(job.diagnostics_json)],
      ["queued", 1, null, null, "audit_container_http_502", null, { cache_hit: false, client: "keyed-client", egress_policy: "cloudflare-gateway-v1", browser_run: "disabled", failure: { ...first, at: NOW }, first_failure: { ...first, at: NOW } }]);

    h.container = () => new Response("upstream timeout", { status: 503 });
    assert.deepEqual(await h.deliver({ job_id: "aud_1" }, 2), ["ack"]);
    // json_patch is a merge patch: the null stage and container_error of the second failure remove those keys.
    const last = { code: "audit_container_http_503", message: "container responded 503", attempt: 2 };
    [job] = h.rows("audit_jobs");
    assert.deepEqual([job.status, job.attempt_count, job.lease_token, job.error_code, job.completed_at, JSON.parse(job.diagnostics_json).failure, JSON.parse(job.diagnostics_json).first_failure],
      ["failed", 2, null, "audit_container_http_503", NOW, { ...last, at: NOW }, { ...first, at: NOW }]);
    assert.deepEqual([h.rows("audit_reports"), h.containers.length, h.logged.length], [[], 2, 2]);
    assert.deepEqual(await h.deliver({ job_id: "aud_1" }, 3), ["ack"], "a failed job is not picked up again");
    assert.equal(h.containers.length, 2);
  });
});

test("a container answer that is not a usable report fails the attempt with its own code", async () => {
  await withHarness({}, async (h) => {
    const answers = [
      [() => new Response("<html>gateway</html>", { status: 200 }), "container payload is not JSON: "],
      [() => Response.json({ crawl_path: "browser_run" }), "container payload has no report object"],
      [() => Response.json({ report: "text" }), "container payload has no report object"],
      [() => Response.json(null), "container payload has no report object"]
    ];
    for (const [index, [answer, message]] of answers.entries()) {
      storedJob(h.sql, `aud_${index}`);
      h.container = answer;
      assert.deepEqual(await h.deliver({ job_id: `aud_${index}` }, 2), ["ack"]);
      const failure = h.logged.at(-1);
      assert.deepEqual([failure.code, failure.stage, failure.container_error, failure.attempt, failure.message.startsWith(message)], ["audit_container_invalid_result", null, null, 2, true]);
    }
    h.container = () => { throw Object.assign(new Error("Durable Object reset"), { code: "do_reset", stage: "container_start" }); };
    storedJob(h.sql, "aud_thrown");
    assert.deepEqual(await h.deliver({ job_id: "aud_thrown" }, 1), [["retry", { delaySeconds: 60 }]]);
    assert.deepEqual(h.logged.at(-1), { event: "audit_job_failed", job_id: "aud_thrown", code: "do_reset", message: "Durable Object reset", stage: "container_start", container_error: null, attempt: 1 });
    assert.deepEqual([h.rows("audit_reports"), h.rows("audit_jobs").map((row) => row.status)], [[], ["failed", "failed", "failed", "failed", "queued"]]);
  });
});

test("stored diagnostics that are not JSON break the failure bookkeeping itself", async () => {
  // Current behaviour, kept visible: json_patch refuses the row, so the first UPDATE after the lease throws, the
  // queue handler's own UPDATE throws again, and the job stays leased with nothing acknowledged or retried.
  await withHarness({}, async (h) => {
    storedJob(h.sql, "aud_1", { diagnostics: "{not json" });
    h.container = () => Response.json({ report: containerReport() });
    const outcome = [];
    await assert.rejects(() => worker.queue({ messages: [{ body: { job_id: "aud_1" }, attempts: 1, ack: () => outcome.push("ack"), retry: () => outcome.push("retry") }] }, h.env));
    const [job] = h.rows("audit_jobs");
    assert.deepEqual([outcome, job.status, job.attempt_count, job.diagnostics_json, h.containers, h.logged.map((entry) => entry.event)], [[], "running", 1, "{not json", [], ["audit_job_failed"]]);
  });
});
