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
  console.log("provider config tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
