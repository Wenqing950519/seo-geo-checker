const assert = require("node:assert/strict");
const { getDeepSeekConfig } = require("../../packages/ai-providers/deepseek.js");
const { getPerplexityConfig } = require("../../packages/ai-providers/perplexity.js");
const { getAgnesConfig } = require("../../packages/ai-providers/agnes.js");
const { getBraveConfig, isBraveConfigured } = require("../../packages/ai-providers/brave.js");

const old = { DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY, PERPLEXITY_API_KEY: process.env.PERPLEXITY_API_KEY };
process.env.DEEPSEEK_API_KEY = "test-deepseek";
process.env.PERPLEXITY_API_KEY = "test-perplexity";
assert.equal(getDeepSeekConfig().model, "deepseek-v4-flash");
assert.equal(getDeepSeekConfig().modelRelease, "unrecorded");
assert.equal(getPerplexityConfig().model, "sonar");
assert.equal(getPerplexityConfig().endpoint, "/chat/completions");
if (old.DEEPSEEK_API_KEY === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = old.DEEPSEEK_API_KEY;
if (old.PERPLEXITY_API_KEY === undefined) delete process.env.PERPLEXITY_API_KEY; else process.env.PERPLEXITY_API_KEY = old.PERPLEXITY_API_KEY;

const keys = ["AGNES_API_KEY", "Agnes_API_KEY", "AENES_API_KEY", "Aenes_API_KEY",
              "BRAVE_API_KEY", "Brave_API_KEY", "BRAVE_BASE_URL", "BRAVE_SEARCH_BASE_URL"];
const originals = keys.map(key => [key, process.env[key]]);
try {
  for (const key of keys) delete process.env[key];
  assert.throws(getAgnesConfig, /AGNES_API_KEY is not configured/);
  assert.throws(getBraveConfig, /BRAVE_API_KEY is not configured/);
  assert.equal(isBraveConfigured(), false);
  assert.equal(getBraveConfig({ required: false }).apiKey, "");
  process.env.AENES_API_KEY = "legacy-test-value";
  assert.equal(getAgnesConfig().apiKey, "legacy-test-value");
  process.env.AGNES_API_KEY = "primary-test-value";
  assert.equal(getAgnesConfig().apiKey, "primary-test-value");
  process.env.Brave_API_KEY = "test-brave-value";
  process.env.BRAVE_BASE_URL = "https://fallback.example/";
  process.env.BRAVE_SEARCH_BASE_URL = "https://primary.example/";
  assert.equal(isBraveConfigured(), true);
  assert.equal(getBraveConfig().apiKey, "test-brave-value");
  assert.equal(getBraveConfig().baseUrl, "https://primary.example");
} finally {
  for (const [key, value] of originals) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
console.log("model config tests passed");
