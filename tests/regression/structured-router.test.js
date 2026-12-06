const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const originalFetch = global.fetch;
// Model and endpoint overrides change the request and the reported model, so the cases below
// run with them cleared and with the usage ledger pointed at a temporary file.
const MODEL_ENV = ["DEEPSEEK_MODEL", "DEEPSEEK_MODEL_RELEASE", "DEEPSEEK_BASE_URL", "DEEPSEEK_THINKING", "OPENAI_MODEL", "OPENAI_BASE_URL", "GEMINI_MODEL", "GEMINI_BASE_URL", "AI_USAGE_LEDGER_FILE", "AI_USAGE_RUN_ID"];
const old = { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY, OPENAI_API_KEY: process.env.OPENAI_API_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY, ...Object.fromEntries(MODEL_ENV.map((key) => [key, process.env[key]])) };
process.env.DEEPSEEK_API_KEY = "deepseek-test";
process.env.OPENAI_API_KEY = "openai-test";
process.env.GEMINI_API_KEY = "gemini-test";
const { callStructuredJson } = require("../../packages/ai-providers/structured-router.js");

const ledgerDir = fs.mkdtempSync(path.join(os.tmpdir(), "structured-router-"));
const RESULT_KEYS = ["json", "provider", "model", "modelRelease", "usage", "latencyMs", "attempts", "fallbackUsed", "failedProviders"];
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

(async () => {
  let requests = [];
  global.fetch = async (url, options) => {
    requests.push({ url: String(url), body: JSON.parse(options.body) });
    if (String(url).includes("deepseek")) return new Response(JSON.stringify({ error: { message: "busy" } }), { status: 503 });
    return new Response(JSON.stringify({ model: "gpt-6-luna", output: [{ type: "message", content: [{ type: "output_text", text: "{\"ok\":true}" }] }], usage: { input_tokens: 3, output_tokens: 2, total_tokens: 5 } }), { status: 200 });
  };
  try {
    const result = await callStructuredJson('{"task":"json"}', { attempts: 1, timeoutMs: 1000 });
    assert.equal(result.provider, "openai");
    assert.equal(result.fallbackUsed, true);
    assert.deepEqual(result.failedProviders, [{ provider: "deepseek", stage: "deepseek_api" }]);
    assert.equal(requests.length, 2);
    assert.equal(requests[1].body.model, "gpt-6-luna");
    requests = [];
    await assert.rejects(() => callStructuredJson('{"task":"json"}', { allowFallback: false, timeoutMs: 1000 }));
    assert.equal(requests.length, 1);
    assert.deepEqual(result.usage, { inputTokens: 3, outputTokens: 2, totalTokens: 5 });
    assert.equal(result.modelRelease, null);
    await providerResultCases();
  } finally {
    fs.rmSync(ledgerDir, { recursive: true, force: true });
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
  console.log("structured router tests passed");
})().catch((error) => { global.fetch = originalFetch; console.error(error); process.exitCode = 1; });

// Each provider's reply is reduced to the same result shape, and each success writes one usage
// event. The routes map a provider's hostname fragment to the reply it gives.
async function routed(routes, options = {}) {
  const requests = [];
  global.fetch = async (url, init) => {
    requests.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    const key = Object.keys(routes).find((fragment) => String(url).includes(fragment));
    return routes[key]();
  };
  const ledger = path.join(ledgerDir, `ledger-${fs.readdirSync(ledgerDir).length}.jsonl`);
  process.env.AI_USAGE_LEDGER_FILE = ledger;
  let result; let error;
  try { result = await callStructuredJson('{"task":"json"}', { timeoutMs: 1000, ...options }); } catch (caught) { error = caught; }
  const events = fs.existsSync(ledger) ? fs.readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { result, error, requests, events };
}

async function providerResultCases() {
  for (const key of MODEL_ENV) delete process.env[key];

  // DeepSeek answers first: a fenced JSON reply is unwrapped, its usage names are mapped, and
  // the model the API reports wins over the configured default.
  const primary = await routed({ deepseek: () => reply({ model: "deepseek-v4-flash-0915", choices: [{ message: { content: "```json\n{\"ok\":1}\n```" } }], usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 } }) });
  assert.deepEqual(Object.keys(primary.result), RESULT_KEYS);
  assert.equal(typeof primary.result.latencyMs, "number");
  assert.deepEqual({ ...primary.result, latencyMs: 0 }, { json: { ok: 1 }, provider: "deepseek", model: "deepseek-v4-flash-0915", modelRelease: "unrecorded", usage: { inputTokens: 11, outputTokens: 7, totalTokens: 18 }, latencyMs: 0, attempts: 1, fallbackUsed: false, failedProviders: [] });
  assert.equal(primary.requests.length, 1);
  assert.equal(primary.requests[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(primary.requests[0].headers.Authorization, "Bearer deepseek-test");
  assert.deepEqual([primary.requests[0].body.model, primary.requests[0].body.max_tokens, primary.requests[0].body.thinking], ["deepseek-v4-flash", 4096, { type: "disabled" }]);
  assert.equal(primary.events.length, 1);
  const { provider, model, operation, status, inputTokens, outputTokens, totalTokens } = primary.events[0];
  assert.deepEqual({ provider, model, operation, status, inputTokens, outputTokens, totalTokens }, { provider: "deepseek", model: "deepseek-v4-flash-0915", operation: "structured_analysis", status: "success", inputTokens: 11, outputTokens: 7, totalTokens: 18 });

  // A reply without usage or model still succeeds: zero usage, configured model and release.
  process.env.DEEPSEEK_MODEL = "deepseek-custom";
  process.env.DEEPSEEK_MODEL_RELEASE = "2026-09";
  const bare = await routed({ deepseek: () => reply({ choices: [{ message: { content: " [1,2] " } }] }) }, { maxTokens: 512 });
  assert.deepEqual({ ...bare.result, latencyMs: 0 }, { json: [1, 2], provider: "deepseek", model: "deepseek-custom", modelRelease: "2026-09", usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, latencyMs: 0, attempts: 1, fallbackUsed: false, failedProviders: [] });
  assert.deepEqual([bare.requests[0].body.model, bare.requests[0].body.max_tokens], ["deepseek-custom", 512]);
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_MODEL_RELEASE;

  // Unparseable DeepSeek text and an OpenAI outage fall through to Gemini, whose reply parts are
  // joined and whose usage metadata is mapped to the common names.
  const fallback = await routed({
    deepseek: () => reply({ choices: [{ message: { content: "not json" } }], usage: { prompt_tokens: 9 } }),
    openai: () => reply({ error: "down" }, 500),
    googleapis: () => reply({ candidates: [{ content: { parts: [{ text: "{\"a\":" }, { text: "1}" }, {}] } }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 6, totalTokenCount: 10 } })
  });
  assert.deepEqual(Object.keys(fallback.result), RESULT_KEYS);
  assert.deepEqual({ ...fallback.result, latencyMs: 0 }, { json: { a: 1 }, provider: "gemini", model: "gemini-3.1-flash-lite", modelRelease: null, usage: { inputTokens: 4, outputTokens: 6, totalTokens: 10 }, latencyMs: 0, attempts: 1, fallbackUsed: true,
    failedProviders: [{ provider: "deepseek", stage: "deepseek_json" }, { provider: "openai", stage: "openai_api" }] });
  assert.equal(fallback.requests[2].url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=gemini-test");
  assert.equal(fallback.requests[2].body.generationConfig.maxOutputTokens, 4096);
  assert.deepEqual(fallback.events.map((event) => [event.provider, event.model, event.totalTokens]), [["gemini", "gemini-3.1-flash-lite", 10]], "a reply that fails to parse records no usage");

  // A Gemini reply with no candidates has no text to parse, so every provider has failed.
  const exhausted = await routed({ deepseek: () => reply({}, 429), openai: () => reply({ output: [] }), googleapis: () => reply({}) });
  assert.equal(exhausted.result, undefined);
  assert.equal(exhausted.error.name, "AppError");
  assert.equal(exhausted.error.message, "All structured-analysis providers failed");
  assert.deepEqual([exhausted.error.statusCode, exhausted.error.stage, exhausted.error.retryable], [503, "structured_provider_fallback", true]);
  assert.deepEqual(exhausted.error.details, { failures: [{ provider: "deepseek", stage: "deepseek_api" }, { provider: "openai", stage: "openai_json" }, { provider: "gemini", stage: "gemini_json" }] });
  assert.deepEqual(exhausted.events, []);

  // With fallback disabled the DeepSeek parse failure is the error the caller sees.
  const strict = await routed({ deepseek: () => reply({ choices: [{ message: { content: "{" } }] }) }, { allowFallback: false });
  assert.equal(strict.error.message, "deepseek did not return valid JSON");
  assert.deepEqual([strict.error.statusCode, strict.error.stage, strict.error.retryable], [502, "deepseek_json", true]);
  assert.equal(strict.requests.length, 1);
}
