const assert = require("node:assert/strict");
const { callAgnesJson } = require("../../packages/ai-providers/agnes.js");
const { braveWebSearch } = require("../../packages/ai-providers/brave.js");
const { callDeepSeekJson } = require("../../packages/ai-providers/deepseek.js");
const { searchPerplexity } = require("../../packages/ai-providers/perplexity.js");

(async () => {
  const aliases = ["AGNES_API_KEY", "Agnes_API_KEY", "AENES_API_KEY", "Aenes_API_KEY"];
  const originalAliases = aliases.map(key => [key, process.env[key]]);
  for (const key of aliases) delete process.env[key];
  try {
    await assert.rejects(
      () => callAgnesJson("test"),
      (error) => error?.stage === "config" && /AGNES_API_KEY/.test(error.message)
    );
  } finally {
    for (const [key, value] of originalAliases) {
      if (value !== undefined) process.env[key] = value;
    }
  }
  const providers = [
    ["AGNES", callAgnesJson, 1000],
    ["BRAVE", braveWebSearch, 1000],
    ["DEEPSEEK", callDeepSeekJson, 500],
    ["PERPLEXITY", searchPerplexity, 500]
  ];
  const originalFetch = global.fetch;
  try {
    for (const [name, call, previewLength] of providers) {
      const stage = name.toLowerCase() + "_api";
      const envKey = name + "_API_KEY";
      const originalKey = process.env[envKey];
      process.env[envKey] = "test-key";
      try {
        for (const [body, expected] of [
          [JSON.stringify({ error: { message: "upstream detail" } }), "upstream detail"],
          ["x".repeat(1100), "x".repeat(previewLength)]
        ]) {
          global.fetch = async () => new Response(body, { status: 422 });
          await assert.rejects(() => call("test", { attempts: 1, minIntervalMs: 0 }), error =>
            error.stage === stage && error.message.endsWith("HTTP 422 " + expected));
        }
        global.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
        await assert.rejects(() => call("test", { attempts: 1, minIntervalMs: 0, timeoutMs: 5 }), error =>
          error.stage === stage && error.statusCode === 504 && error.retryable === true);
      } finally {
        if (originalKey === undefined) delete process.env[envKey];
        else process.env[envKey] = originalKey;
      }
    }
  } finally {
    global.fetch = originalFetch;
  }
  await agnesRequestAndFailureCases();
  console.log("provider config tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

// Sends one Agnes call against a scripted list of replies. Retry waits are recorded and skipped;
// the request timeout (20 seconds or longer in every case here) is recorded and left to the real timer.
async function agnesCall(replies, options = {}) {
  const real = { fetch: global.fetch, setTimeout: global.setTimeout, random: Math.random };
  const seen = { requests: [], waits: [], timeouts: [], result: undefined, error: undefined };
  global.fetch = async (url, init) => {
    seen.requests.push({ url, method: init.method, headers: init.headers, payload: JSON.parse(init.body) });
    const reply = replies[Math.min(seen.requests.length, replies.length) - 1];
    if (reply instanceof Error) throw reply;
    return reply.clone();
  };
  global.setTimeout = (callback, ms, ...args) => {
    (ms >= 20_000 ? seen.timeouts : seen.waits).push(ms);
    return real.setTimeout(callback, ms >= 20_000 ? ms : 0, ...args);
  };
  Math.random = () => 0;
  try {
    seen.result = await callAgnesJson("return json", options);
  } catch (error) {
    seen.error = { message: error.message, statusCode: error.statusCode, stage: error.stage, retryable: error.retryable, details: error.details };
  } finally {
    Object.assign(global, { fetch: real.fetch, setTimeout: real.setTimeout });
    Math.random = real.random;
  }
  return seen;
}

async function agnesRequestAndFailureCases() {
  const names = ["API_KEY", "MODEL", "BASE_URL"].flatMap((suffix) => ["AGNES_", "Agnes_", "AENES_", "Aenes_"].map((prefix) => prefix + suffix));
  const saved = names.map((name) => [name, process.env[name]]);
  for (const name of names) delete process.env[name];
  process.env.AGNES_API_KEY = "test-agnes";
  const said = (content, status = 200) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
  const refused = (status, message = "upstream detail", headers = {}) => new Response(JSON.stringify({ error: { message } }), { status, headers });
  try {
    // The request: endpoint, headers, body key order and the defaults.
    const plain = await agnesCall([said('{"ok":true}')]);
    assert.deepEqual(plain.requests, [{
      url: "https://apihub.agnes-ai.com/v1/chat/completions",
      method: "POST",
      headers: { "Authorization": "Bearer test-agnes", "Content-Type": "application/json" },
      payload: {
        model: "agnes-2.0-flash",
        messages: [
          { role: "system", content: "You return only valid JSON. Do not include markdown fences or commentary." },
          { role: "user", content: "return json" }
        ],
        temperature: 0.2,
        response_format: { type: "json_object" }
      }
    }]);
    assert.deepEqual(Object.keys(plain.requests[0].payload), ["model", "messages", "temperature", "response_format"]);
    assert.deepEqual(Object.keys(plain.result), ["json", "latencyMs", "model", "provider", "attempts"]);
    assert.deepEqual({ ...plain.result, latencyMs: 0 }, { json: { ok: true }, latencyMs: 0, model: "agnes-2.0-flash", provider: "agnes", attempts: 1 });
    assert.deepEqual([plain.waits, plain.timeouts], [[], [45_000]]);

    // Caller options and the environment overrides.
    process.env.AGNES_MODEL = "agnes-custom";
    process.env.AGNES_BASE_URL = "https://agnes.example/v2///";
    const tuned = await agnesCall([said("[1]")], { temperature: 0, responseFormat: false, timeoutMs: 20_000 });
    assert.deepEqual([tuned.requests[0].url, tuned.requests[0].payload.model, tuned.requests[0].payload.temperature, tuned.result.model, tuned.result.json, tuned.timeouts],
      ["https://agnes.example/v2/chat/completions", "agnes-custom", 0, "agnes-custom", [1], [20_000]]);
    assert.deepEqual(Object.keys(tuned.requests[0].payload), ["model", "messages", "temperature"]);
    process.env.AGNES_BASE_URL = "https://agnes.example/v2/CHAT/completions";
    assert.equal((await agnesCall([said("{}")])).requests[0].url, "https://agnes.example/v2/CHAT/completions");
    delete process.env.AGNES_MODEL;
    delete process.env.AGNES_BASE_URL;

    // The three places the answer text can be, and the repair of JSON wrapped in other text.
    const parts = await agnesCall([new Response(JSON.stringify({ choices: [{ message: { content: [{ text: '{"a":' }, { content: "1}" }, {}, null] } }] }))]);
    assert.deepEqual(parts.result.json, { a: 1 });
    const flat = await agnesCall([new Response(JSON.stringify({ output_text: '{"b":2}' }))]);
    assert.deepEqual(flat.result.json, { b: 2 });
    const fenced = await agnesCall([said('Here you go:\n```json\n{"c":3}\n```')]);
    assert.deepEqual(Object.keys(fenced.result), ["json", "latencyMs", "model", "provider", "attempts", "repairedJson"]);
    assert.deepEqual([fenced.result.json, fenced.result.repairedJson, fenced.result.attempts], [{ c: 3 }, true, 1]);
    const wrapped = await agnesCall([said('Sure: {"d":4} done')]);
    assert.deepEqual([wrapped.result.json, wrapped.result.repairedJson], [{ d: 4 }, true]);

    // A 400 that names response_format is retried at once without it, and counts as an attempt.
    const downgraded = await agnesCall([refused(400, "response_format json_object is not supported"), said('{"ok":2}')]);
    assert.deepEqual([downgraded.requests.map((request) => "response_format" in request.payload), downgraded.waits, downgraded.result.attempts], [[true, false], [], 2]);
    const onlyTry = await agnesCall([refused(400, "Unknown parameter: response_format")], { attempts: 1 });
    assert.deepEqual(onlyTry.error, { message: "Unknown parameter: response_format", statusCode: 502, stage: "agnes_api", retryable: true, details: undefined });
    const formatOff = await agnesCall([refused(400, "response_format is not supported")], { responseFormat: false });
    assert.deepEqual([formatOff.requests.length, formatOff.error.message, formatOff.error.retryable], [1, "Agnes API error: HTTP 400 response_format is not supported", false]);

    // Retryable statuses back off 500, 1000 then 2000 ms (jitter pinned to 0); four attempts by default.
    const exhausted = await agnesCall([refused(500), refused(429), refused(408, "slow"), refused(409, "busy")]);
    assert.deepEqual(exhausted.error, { message: "Agnes API error: HTTP 409 busy", statusCode: 409, stage: "agnes_api", retryable: true, details: { httpStatus: 409, attempt: 4, retryAfter: undefined } });
    assert.deepEqual([exhausted.requests.length, exhausted.waits], [4, [500, 1000, 2000]]);
    const overloaded = await agnesCall([refused(503)], { attempts: 1 });
    assert.deepEqual(overloaded.error, { message: "Agnes API error: HTTP 503 upstream detail", statusCode: 503, stage: "agnes_api", retryable: true, details: { httpStatus: 503, attempt: 1, retryAfter: undefined } });
    assert.equal((await agnesCall([refused(429)], { attempts: 1 })).error.statusCode, 503);
    const capped = await agnesCall([refused(500)], { attempts: 6 });
    assert.deepEqual(capped.waits, [500, 1000, 2000, 4000, 5000]);

    // Retry-After wins over the backoff, capped at 15 seconds.
    const asked = await agnesCall([refused(429, "slow down", { "Retry-After": "2" }), refused(429, "slow down", { "Retry-After": "60" }), said("{}")]);
    assert.deepEqual([asked.waits, asked.result.attempts], [[2000, 15_000], 3]);
    const told = await agnesCall([refused(503, "later", { "Retry-After": "7" })], { attempts: 1 });
    assert.deepEqual(told.error.details, { httpStatus: 503, attempt: 1, retryAfter: "7" });

    // A client error is final: one request, no wait.
    const missing = await agnesCall([refused(404, "no such model")]);
    assert.deepEqual(missing.error, { message: "Agnes API error: HTTP 404 no such model", statusCode: 404, stage: "agnes_api", retryable: false, details: { httpStatus: 404, attempt: 1, retryAfter: undefined } });
    assert.deepEqual([missing.requests.length, missing.waits], [1, []]);

    // Three ways a 200 reply is still unusable; each is retried.
    const garbled = await agnesCall([new Response("<html>gateway</html>")], { attempts: 2 });
    assert.deepEqual(garbled.error, { message: "Agnes HTTP response was not valid JSON", statusCode: 502, stage: "agnes_api", retryable: true, details: { rawPreview: "<html>gateway</html>" } });
    assert.deepEqual([garbled.requests.length, garbled.waits], [2, [500]]);
    const silent = await agnesCall([said(""), new Response(JSON.stringify({ choices: [] }))], { attempts: 2 });
    assert.deepEqual(silent.error, { message: "Agnes response did not include assistant text", statusCode: 502, stage: "agnes_api", retryable: true, details: { attempt: 2 } });
    const prose = await agnesCall([said(`No JSON here ${"x".repeat(600)}`)], { attempts: 1 });
    assert.deepEqual(prose.error, { message: "Agnes response was not valid JSON", statusCode: 502, stage: "agnes_json", retryable: true, details: { attempt: 1, rawPreview: `No JSON here ${"x".repeat(487)}` } });

    // A network failure is retried; a later good answer reports the attempt it came from.
    const flaky = await agnesCall([new TypeError("fetch failed"), said('{"ok":3}')]);
    assert.deepEqual([flaky.result.json, flaky.result.attempts, flaky.waits], [{ ok: 3 }, 2, [500]]);
    const offline = await agnesCall([new TypeError("fetch failed")], { attempts: 2 });
    assert.deepEqual(offline.error, { message: "fetch failed", statusCode: 502, stage: "agnes_api", retryable: true, details: undefined });
  } finally {
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
}
