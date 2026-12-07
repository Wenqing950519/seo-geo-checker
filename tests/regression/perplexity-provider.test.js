const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.PERPLEXITY_API_KEY = "test-key";
process.env.PERPLEXITY_MODEL = "sonar";
process.env.PERPLEXITY_BASE_URL = "https://api.perplexity.ai";
process.env.PERPLEXITY_ENDPOINT = "/chat/completions";
process.env.PERPLEXITY_MIN_INTERVAL_MS = "0";

const ledger = path.resolve(__dirname, "../../mock-api/usage-events.jsonl");
const backup = fs.existsSync(ledger) ? fs.readFileSync(ledger) : null;
const originalFetch = global.fetch;
const originalSetTimeout = global.setTimeout;
const { getPerplexityGeoEvidence, searchPerplexity } = require("../../packages/ai-providers/perplexity.js");

const ledgerDir = fs.mkdtempSync(path.join(os.tmpdir(), "perplexity-provider-"));
const answerReply = (body) => new Response(JSON.stringify(body), { status: 200 });
const failureReply = (status, headers = {}, message = "upstream detail") => new Response(JSON.stringify({ error: { message } }), { status, headers });
const describe = (error) => ({ name: error.name, message: error.message, statusCode: error.statusCode, stage: error.stage, retryable: error.retryable, details: error.details });
const ledgerRow = ({ provider, model, operation, status, totalTokens, errorStage }) => ({ provider, model, operation, status, totalTokens, errorStage });

(async () => {
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    if (calls === 1) return new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429, headers: { "retry-after": "0" } });
    return new Response(JSON.stringify({
      model: "sonar",
      choices: [{ message: { content: "ok" } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const result = await searchPerplexity("test", { attempts: 2, retryBaseMs: 1, timeoutMs: 1000, operation: "test_retry" });
  assert.equal(calls, 2);
  assert.equal(result.attempts, 2);
  assert.equal(result.usage.totalTokens, 15);

  calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: "invalid request" } }), { status: 422 });
  };
  await assert.rejects(() => searchPerplexity("bad", { attempts: 3, retryBaseMs: 1, timeoutMs: 1000, operation: "test_no_retry" }), /HTTP 422/);
  assert.equal(calls, 1, "non-retryable 422 must not be retried");

  calls = 0;
  let activeCalls = 0;
  let maxActiveCalls = 0;
  global.fetch = async () => {
    calls += 1;
    activeCalls += 1;
    maxActiveCalls = Math.max(maxActiveCalls, activeCalls);
    await new Promise((resolve) => setTimeout(resolve, 5));
    activeCalls -= 1;
    return new Response(JSON.stringify({
      model: "sonar",
      choices: [{ message: { content: "ok" } }]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await Promise.all([
    searchPerplexity("parallel-a", { attempts: 1, minIntervalMs: 0, timeoutMs: 1000, operation: "test_queue_a" }),
    searchPerplexity("parallel-b", { attempts: 1, minIntervalMs: 0, timeoutMs: 1000, operation: "test_queue_b" })
  ]);
  assert.equal(calls, 2);
  assert.equal(maxActiveCalls, 1, "shared queue must serialize requests from concurrent callers");

  calls = 0;
  activeCalls = 0;
  maxActiveCalls = 0;
  const requestedQueries = [];
  global.fetch = async (_url, options) => {
    calls += 1;
    activeCalls += 1;
    maxActiveCalls = Math.max(maxActiveCalls, activeCalls);
    requestedQueries.push(JSON.parse(options.body).messages[1].content);
    await new Promise((resolve) => setTimeout(resolve, 5));
    activeCalls -= 1;
    return new Response(JSON.stringify({
      model: "sonar",
      choices: [{ message: { content: "Example Service" } }],
      citations: ["https://example.com/"],
      search_results: [{ title: "Example Service", snippet: "Example Service Taiwan", url: "https://example.com/" }],
      usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const evidence = await getPerplexityGeoEvidence({
    siteUrl: "https://example.com/", title: "Example Service", description: "Taipei service", siteType: "local_service", text: "Taipei local service repair quote",
    queryPlan: {
      query_set_version: "test-v1",
      queries: [
        { id: "q1", text: "台北居家維修服務推薦？", intent: "recommendation" },
        { id: "q2", text: "台北居家維修報價怎麼比較？", intent: "comparison" }
      ]
    }
  });
  assert.equal(calls, 3, "GEO evidence should use one entity query and two discovery queries");
  assert.equal(maxActiveCalls, 1, "GEO evidence requests must be serialized to avoid Perplexity bursts");
  assert.match(requestedQueries[0], /Verify the exact entity/);
  assert.deepEqual(requestedQueries.slice(1), ["台北居家維修服務推薦？", "台北居家維修報價怎麼比較？"]);
  assert.equal(evidence.authority.enabled, true);
  assert.equal(evidence.discovery.length, 2);
  assert.equal(evidence.discovery.every((item) => item.enabled), true);
  assert.deepEqual(evidence.discovery.map((item) => item.queryIntent), ["recommendation", "comparison"]);

  calls = 0;
  const rejected = await getPerplexityGeoEvidence({
    siteUrl: "https://example.com/", title: "Example Service", description: "Taipei service", siteType: "local_service", text: "Taipei local service repair quote"
  });
  assert.equal(calls, 0, "Perplexity must not run without a validated query plan");
  assert.equal(rejected.enabled, false);
  assert.match(rejected.reason, /validated DeepSeek or human-reviewed query plan/);

  await resultAndRetryCases();

  global.fetch = originalFetch;
  global.setTimeout = originalSetTimeout;
  delete process.env.AI_USAGE_LEDGER_FILE;
  fs.rmSync(ledgerDir, { recursive: true, force: true });
  fs.rmSync(ledger, { force: true });
  if (backup) fs.writeFileSync(ledger, backup);
  console.log("perplexity provider tests passed");
})().catch((error) => {
  global.fetch = originalFetch;
  global.setTimeout = originalSetTimeout;
  delete process.env.AI_USAGE_LEDGER_FILE;
  fs.rmSync(ledgerDir, { recursive: true, force: true });
  fs.rmSync(ledger, { force: true });
  if (backup) fs.writeFileSync(ledger, backup);
  console.error(error);
  process.exitCode = 1;
});

// Runs `run` against a scripted list of replies. Waits between attempts are recorded and
// skipped, so the delays are asserted without the test sleeping; the request timeout timer is
// left alone. Usage events go to a temporary ledger.
async function scripted(replies, run) {
  const requests = [];
  const waits = [];
  global.fetch = async (url, init) => {
    requests.push({ url, headers: init.headers, payload: JSON.parse(init.body) });
    const reply = replies[Math.min(requests.length, replies.length) - 1];
    if (reply instanceof Error) throw reply;
    return reply.clone();
  };
  global.setTimeout = (callback, ms, ...args) => {
    if (ms > 12_000) return originalSetTimeout(callback, ms, ...args);
    waits.push(ms);
    return originalSetTimeout(callback, 0, ...args);
  };
  const ledgerFile = path.join(ledgerDir, `ledger-${fs.readdirSync(ledgerDir).length}.jsonl`);
  process.env.AI_USAGE_LEDGER_FILE = ledgerFile;
  let result; let error;
  try { result = await run(); } catch (caught) { error = caught; }
  global.setTimeout = originalSetTimeout;
  const events = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { result, error, requests, waits, events };
}

async function resultAndRetryCases() {
  // A full reply keeps its answer, citations and search results; the request carries the fixed
  // sampling and language settings.
  const full = await scripted([answerReply({ model: "sonar-reported", choices: [{ message: { content: "answer [1]" } }], citations: ["https://example.com/"], search_results: [{ title: "Example", url: "https://example.com/" }], usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 } })],
    () => searchPerplexity("which shop?", { attempts: 1, maxTokens: 260, operation: "geo_authority" }));
  assert.deepEqual(Object.keys(full.result), ["enabled", "provider", "model", "query", "answer", "citations", "searchResults", "usage", "latencyMs", "attempts"]);
  assert.deepEqual({ ...full.result, latencyMs: 0 }, { enabled: true, provider: "perplexity", model: "sonar-reported", query: "which shop?", answer: "answer [1]", citations: ["https://example.com/"], searchResults: [{ title: "Example", url: "https://example.com/" }], usage: { inputTokens: 12, outputTokens: 4, totalTokens: 16 }, latencyMs: 0, attempts: 1 });
  assert.equal(full.requests[0].url, "https://api.perplexity.ai/chat/completions");
  assert.equal(full.requests[0].headers.Authorization, "Bearer test-key");
  const { messages, ...settings } = full.requests[0].payload;
  assert.deepEqual(settings, { model: "sonar", max_tokens: 260, temperature: 0, search_language_filter: ["zh", "en"], return_related_questions: false });
  assert.deepEqual([messages.length, messages[1]], [2, { role: "user", content: "which shop?" }]);
  assert.deepEqual(full.events.map(ledgerRow), [{ provider: "perplexity", model: "sonar-reported", operation: "geo_authority", status: "success", totalTokens: 16, errorStage: undefined }]);

  // A reply with nothing but an empty envelope still succeeds, with empty answer and lists.
  const empty = await scripted([answerReply({})], () => searchPerplexity("q", { attempts: 1 }));
  assert.deepEqual({ ...empty.result, latencyMs: 0 }, { enabled: true, provider: "perplexity", model: "sonar", query: "q", answer: "", citations: [], searchResults: [], usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, latencyMs: 0, attempts: 1 });
  assert.equal(empty.requests[0].payload.max_tokens, 700);
  assert.equal(empty.events[0].operation, "web_search");

  // Retry waits: the provider's Retry-After when it sends one, otherwise the base delay
  // doubling per attempt and capped at 12 seconds.
  const advised = await scripted([failureReply(429, { "retry-after": "2" }), answerReply({ choices: [{ message: { content: "ok" } }] })], () => searchPerplexity("q", { attempts: 2 }));
  assert.deepEqual([advised.result.attempts, advised.waits], [2, [2000]]);
  const backoff = await scripted([failureReply(503), failureReply(500), failureReply(408, {}, "slow")], () => searchPerplexity("q", { operation: "geo_discovery_1" }));
  assert.deepEqual(describe(backoff.error), { name: "AppError", message: "Perplexity API error: HTTP 408 slow", statusCode: 408, stage: "perplexity_api", retryable: true, details: { httpStatus: 408, retryAfterMs: 0 } });
  assert.deepEqual([backoff.requests.length, backoff.waits], [3, [1500, 3000]], "three attempts by default");
  assert.deepEqual(backoff.events.map(ledgerRow), [{ provider: "perplexity", model: "sonar", operation: "geo_discovery_1", status: "error", totalTokens: 0, errorStage: "perplexity_api" }]);
  const capped = await scripted([failureReply(503)], () => searchPerplexity("q", { attempts: 4, retryBaseMs: 4000 }));
  assert.deepEqual([capped.requests.length, capped.waits, capped.error.statusCode], [4, [4000, 8000, 12_000], 503]);

  // A 200 body that is not JSON, a network failure and a missing key.
  const garbled = await scripted([new Response("<html>gateway</html>", { status: 200 })], () => searchPerplexity("q", { attempts: 1 }));
  assert.deepEqual(describe(garbled.error), { name: "AppError", message: "Perplexity response was not valid JSON", statusCode: 502, stage: "perplexity_api", retryable: true, details: undefined });
  const offline = await scripted([new TypeError("fetch failed")], () => searchPerplexity("q", { attempts: 2, retryBaseMs: 10 }));
  assert.deepEqual(describe(offline.error), { name: "AppError", message: "fetch failed", statusCode: 502, stage: "perplexity_api", retryable: true, details: undefined });
  assert.deepEqual([offline.requests.length, offline.waits], [2, [10]]);
  delete process.env.PERPLEXITY_API_KEY;
  const unconfigured = await scripted([answerReply({})], () => searchPerplexity("q"));
  assert.deepEqual(describe(unconfigured.error), { name: "AppError", message: "PERPLEXITY_API_KEY is not configured", statusCode: 500, stage: "config", retryable: false, details: undefined });
  assert.deepEqual([unconfigured.requests.length, unconfigured.events.length], [0, 0]);
  const skipped = await scripted([answerReply({})], () => getPerplexityGeoEvidence({ siteUrl: "https://example.com/", queryPlan: { queries: ["q"] } }));
  assert.deepEqual(skipped.result, { enabled: false, provider: "perplexity", reason: "PERPLEXITY_API_KEY is not configured", authority: { enabled: false }, discovery: [] });
  process.env.PERPLEXITY_API_KEY = "test-key";

  // GEO evidence keeps going when a search fails: the failed entry carries the error, the rest
  // carry their answers, and plain-string queries get generated ids.
  const mixed = await scripted([failureReply(422, {}, "invalid request"), answerReply({ choices: [{ message: { content: "first" } }] }), failureReply(422, {}, "invalid request")],
    () => getPerplexityGeoEvidence({ siteUrl: "https://www.example.com/path", queryPlan: { queries: ["plain question", { text: "second question", intent: "comparison" }] } }));
  assert.deepEqual(Object.keys(mixed.result), ["enabled", "provider", "plan", "authority", "discovery"]);
  assert.deepEqual(mixed.result.plan, { location: null, category: null, querySetVersion: "custom", queries: ["plain question", "second question"], queryIds: ["q1", "q2"], queryIntents: [null, "comparison"] });
  assert.equal(mixed.result.enabled, true);
  assert.match(mixed.requests[0].payload.messages[1].content, /^Verify the exact entity represented by website example\.com \(title: unknown\)\./);
  assert.deepEqual(mixed.result.authority, { enabled: false, provider: "perplexity", query: mixed.requests[0].payload.messages[1].content, error: { message: "Perplexity API error: HTTP 422 invalid request", stage: "perplexity_api", retryable: false } });
  assert.deepEqual(mixed.result.discovery.map((item) => [item.enabled, item.query, item.queryId, item.queryIntent, item.answer]), [[true, "plain question", "q1", null, "first"], [false, "second question", "q2", "comparison", undefined]]);
  assert.deepEqual(mixed.requests.map((request) => request.payload.max_tokens), [260, 260, 260]);
  assert.deepEqual(mixed.events.map((event) => [event.operation, event.status]), [["geo_authority", "error"], ["geo_discovery_1", "success"], ["geo_discovery_2", "error"]]);
}
