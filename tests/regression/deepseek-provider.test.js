const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const originalFetch = global.fetch;
const originalSetTimeout = global.setTimeout;
const old = {
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseUrl: process.env.DEEPSEEK_BASE_URL,
  thinking: process.env.DEEPSEEK_THINKING
};
// The retry and failure cases below read these too; they run with the model overrides cleared
// and the usage ledger pointed at a temporary file.
const OVERRIDES = ["DEEPSEEK_MODEL", "DEEPSEEK_MODEL_RELEASE", "AI_USAGE_LEDGER_FILE", "AI_USAGE_RUN_ID"];
const oldOverrides = OVERRIDES.map((key) => [key, process.env[key]]);
const ledgerDir = fs.mkdtempSync(path.join(os.tmpdir(), "deepseek-provider-"));
process.env.DEEPSEEK_API_KEY = "test-deepseek";
process.env.DEEPSEEK_BASE_URL = "https://deepseek.example";
process.env.DEEPSEEK_THINKING = "disabled";

const { callDeepSeekJson } = require("../../packages/ai-providers/deepseek.js");

const completion = (content, extra = {}) => new Response(JSON.stringify({ choices: [{ message: { content } }], ...extra }), { status: 200 });
const failure = (status, message = "upstream detail") => new Response(JSON.stringify({ error: { message } }), { status });
const describe = (error) => ({ name: error.name, message: error.message, statusCode: error.statusCode, stage: error.stage, retryable: error.retryable, details: error.details });
const ledgerRow = ({ provider, model, operation, status, inputTokens, outputTokens, totalTokens, errorStage }) => ({ provider, model, operation, status, inputTokens, outputTokens, totalTokens, errorStage });

(async () => {
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({
      model: "deepseek-v4-flash",
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  try {
    const result = await callDeepSeekJson('{"task":"return json"}', { attempts: 1, timeoutMs: 1000 });
    const payload = JSON.parse(request.options.body);
    assert.equal(request.url, "https://deepseek.example/chat/completions");
    assert.equal(request.options.headers.Authorization, "Bearer test-deepseek");
    assert.deepEqual(payload.response_format, { type: "json_object" });
    assert.deepEqual(payload.thinking, { type: "disabled" });
    assert.equal(payload.temperature, 0);
    assert.deepEqual(result.json, { ok: true });
    assert.equal(result.provider, "deepseek");
    assert.equal(result.modelRelease, "unrecorded");
    assert.equal(result.usage.totalTokens, 16);
    const serverSource = fs.readFileSync(path.join(__dirname, "../../services/api/server.js"), "utf8");
    assert.doesNotMatch(serverSource, /\/api\/internal\/(?:query-plan|research-profile)/, "DeepSeek must not retain the retired Gemini proxy routes");
    assert.deepEqual(Object.keys(result), ["json", "latencyMs", "model", "modelRelease", "provider", "attempts", "usage"]);
    assert.deepEqual([result.model, result.attempts, result.usage], ["deepseek-v4-flash", 1, { inputTokens: 12, outputTokens: 4, totalTokens: 16 }]);
    assert.deepEqual([payload.model, payload.max_tokens, payload.messages[1]], ["deepseek-v4-flash", 4096, { role: "user", content: '{"task":"return json"}' }]);
    await retryAndFailureCases();
  } finally {
    global.fetch = originalFetch;
    global.setTimeout = originalSetTimeout;
    fs.rmSync(ledgerDir, { recursive: true, force: true });
    for (const [key, value] of oldOverrides) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    for (const [key, value] of Object.entries(old)) {
      const envKey = key === "apiKey" ? "DEEPSEEK_API_KEY" : key === "baseUrl" ? "DEEPSEEK_BASE_URL" : "DEEPSEEK_THINKING";
      if (value === undefined) delete process.env[envKey]; else process.env[envKey] = value;
    }
  }
  console.log("deepseek provider tests passed");
})().catch((error) => {
  global.fetch = originalFetch;
  global.setTimeout = originalSetTimeout;
  console.error(error);
  process.exitCode = 1;
});

// Runs one call against a scripted list of replies. Backoff waits are recorded and skipped, so
// the delays are asserted without the test sleeping; the request timeout timer is left alone.
async function scripted(replies, options = {}, prompt = "return json") {
  const requests = [];
  const waits = [];
  global.fetch = async (url, init) => {
    requests.push({ url, headers: init.headers, payload: JSON.parse(init.body) });
    const reply = replies[Math.min(requests.length, replies.length) - 1];
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply() : reply.clone();
  };
  global.setTimeout = (callback, ms, ...args) => {
    if (ms > 3000) return originalSetTimeout(callback, ms, ...args);
    waits.push(ms);
    return originalSetTimeout(callback, 0, ...args);
  };
  const ledger = path.join(ledgerDir, `ledger-${fs.readdirSync(ledgerDir).length}.jsonl`);
  process.env.AI_USAGE_LEDGER_FILE = ledger;
  let result; let error; let rejected = false;
  try { result = await callDeepSeekJson(prompt, options); } catch (caught) { error = caught; rejected = true; }
  global.setTimeout = originalSetTimeout;
  const events = fs.existsSync(ledger) ? fs.readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { result, error, rejected, requests, waits, events };
}

async function retryAndFailureCases() {
  for (const key of OVERRIDES) delete process.env[key];

  // A retryable status is tried again after 500 ms; the second answer is returned as attempt 2.
  const recovered = await scripted([failure(500), completion("```json\n{\"ok\":2}\n```", { model: "deepseek-reported", usage: { input_tokens: 7, output_tokens: 3, total_tokens: 10 } })]);
  assert.deepEqual({ ...recovered.result, latencyMs: 0 }, { json: { ok: 2 }, latencyMs: 0, model: "deepseek-reported", modelRelease: "unrecorded", provider: "deepseek", attempts: 2, usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10 } });
  assert.deepEqual([recovered.requests.length, recovered.waits], [2, [500]]);
  assert.deepEqual(recovered.events.map(ledgerRow), [{ provider: "deepseek", model: "deepseek-reported", operation: "structured_audit", status: "success", inputTokens: 7, outputTokens: 3, totalTokens: 10, errorStage: undefined }]);

  // Retryable statuses back off 500 ms then 1000 ms; the last error is thrown and recorded once.
  const exhausted = await scripted([failure(429), failure(503), failure(408, "slow")], { attempts: 3, operation: "query_plan" });
  assert.deepEqual(describe(exhausted.error), { name: "AppError", message: "DeepSeek API error: HTTP 408 slow", statusCode: 408, stage: "deepseek_api", retryable: true, details: { httpStatus: 408, attempt: 3 } });
  assert.deepEqual([exhausted.requests.length, exhausted.waits], [3, [500, 1000]]);
  assert.deepEqual(exhausted.events.map(ledgerRow), [{ provider: "deepseek", model: "deepseek-v4-flash", operation: "query_plan", status: "error", inputTokens: 0, outputTokens: 0, totalTokens: 0, errorStage: "deepseek_api" }]);
  const overloaded = await scripted([failure(503)], { attempts: 1 });
  assert.deepEqual(describe(overloaded.error), { name: "AppError", message: "DeepSeek API error: HTTP 503 upstream detail", statusCode: 503, stage: "deepseek_api", retryable: true, details: { httpStatus: 503, attempt: 1 } });
  const limited = await scripted([failure(429)], { attempts: 1 });
  assert.deepEqual([limited.error.statusCode, limited.error.retryable], [503, true]);

  // A client error is final: one request, no wait.
  const refused = await scripted([failure(400, "bad request")], { attempts: 3 });
  assert.deepEqual(describe(refused.error), { name: "AppError", message: "DeepSeek API error: HTTP 400 bad request", statusCode: 400, stage: "deepseek_api", retryable: false, details: { httpStatus: 400, attempt: 1 } });
  assert.deepEqual([refused.requests.length, refused.waits], [1, []]);

  // Three ways a 200 reply is still unusable; each is retryable and names its own stage.
  const garbled = await scripted([new Response("<html>gateway</html>", { status: 200 })]);
  assert.deepEqual(describe(garbled.error), { name: "AppError", message: "DeepSeek HTTP response was not valid JSON", statusCode: 502, stage: "deepseek_api", retryable: true, details: undefined });
  assert.equal(garbled.requests.length, 2, "the default is two attempts");
  const silent = await scripted([completion("   "), new Response(JSON.stringify({ choices: [] }), { status: 200 })]);
  assert.deepEqual(describe(silent.error), { name: "AppError", message: "DeepSeek response did not include model text", statusCode: 502, stage: "deepseek_api", retryable: true, details: { attempt: 2 } });
  const prose = await scripted([completion(`Sure: ${"x".repeat(600)}`)], { attempts: 1 });
  assert.deepEqual(describe(prose.error), { name: "AppError", message: "DeepSeek response was not valid JSON", statusCode: 502, stage: "deepseek_json", retryable: true, details: { attempt: 1, rawPreview: `Sure: ${"x".repeat(494)}` } });
  assert.deepEqual(prose.events.map(ledgerRow).map((row) => [row.status, row.errorStage]), [["error", "deepseek_json"]]);

  // A network failure and a timeout become retryable provider errors.
  const offline = await scripted([new TypeError("fetch failed")], { attempts: 2 });
  assert.deepEqual(describe(offline.error), { name: "AppError", message: "fetch failed", statusCode: 502, stage: "deepseek_api", retryable: true, details: undefined });
  assert.deepEqual([offline.requests.length, offline.waits], [2, [500]]);
  const aborted = await scripted([Object.assign(new Error("aborted"), { name: "AbortError" })], { attempts: 1 });
  assert.deepEqual(describe(aborted.error), { name: "AppError", message: "DeepSeek API request timed out", statusCode: 504, stage: "deepseek_api", retryable: true, details: undefined });

  // Request options: sampling settings are sent unless thinking mode is on, which drops temperature.
  const tuned = await scripted([completion("[]")], { maxTokens: 128, temperature: 0.3 });
  assert.deepEqual([tuned.requests[0].payload.max_tokens, tuned.requests[0].payload.temperature, tuned.result.json, tuned.result.model], [128, 0.3, [], "deepseek-v4-flash"]);
  assert.deepEqual(tuned.result.usage, { inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  process.env.DEEPSEEK_THINKING = "ENABLED";
  process.env.DEEPSEEK_MODEL = "deepseek-custom";
  process.env.DEEPSEEK_MODEL_RELEASE = "2026-09";
  const thinking = await scripted([completion("{}")], { temperature: 0.3 });
  assert.deepEqual(Object.keys(thinking.requests[0].payload), ["model", "messages", "response_format", "max_tokens", "thinking"]);
  assert.deepEqual([thinking.requests[0].payload.thinking, thinking.requests[0].payload.model, thinking.result.model, thinking.result.modelRelease], [{ type: "enabled" }, "deepseek-custom", "deepseek-custom", "2026-09"]);
  process.env.DEEPSEEK_THINKING = "disabled";

  // Without a key nothing is sent and nothing is recorded.
  delete process.env.DEEPSEEK_API_KEY;
  const unconfigured = await scripted([completion("{}")]);
  assert.deepEqual(describe(unconfigured.error), { name: "AppError", message: "DEEPSEEK_API_KEY is not configured", statusCode: 500, stage: "config", retryable: false, details: undefined });
  assert.deepEqual([unconfigured.requests.length, unconfigured.events.length], [0, 0]);
  process.env.DEEPSEEK_API_KEY = "test-deepseek";
}
