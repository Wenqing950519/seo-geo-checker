const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { fetchHomepageWithScrapling, resolvePython } = require("../../packages/crawler/scrapling-fetch.js");

(async () => {
  const calls = [];
  const result = await fetchHomepageWithScrapling("https://example.com/", null, {
    mode: "dynamic",
    respectRobots: true,
    runner: async (input) => {
      calls.push(input);
      return {
        ok: true,
        html: "<html><head><title>Example</title></head><body>" + "content ".repeat(30) + "</body></html>",
        statusCode: 200,
        finalUrl: "https://example.com/",
        headers: { contentType: "text/html" },
        robots: { checked: true, allowed: true, url: "https://example.com/robots.txt" }
      };
    }
  });
  assert.equal(result.fetchMethod, "scrapling-dynamic");
  assert.equal(result.statusCode, 200);
  assert.equal(result.scraplingDiagnostics.robots.allowed, true);
  assert.equal(calls[0].respectRobots, true);

  await assert.rejects(
    () => fetchHomepageWithScrapling("https://example.com/", null, {
      mode: "stealth",
      runner: async () => ({ ok: false, error: "robots.txt disallows GeoCheck-Audit", errorType: "PermissionError" })
    }),
    (error) => error.stage === "scrapling_fetch" && /robots\.txt/.test(error.message)
  );

  runtimeSelection();
  await runnerInputAndFailureCases();
  console.log("scrapling fetch tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

function runtimeSelection() {
  const root = path.resolve(__dirname, "../..");
  const executable = process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
  const managed = path.join(root, "node_modules/.cache/geocheck/scrapling", executable);
  const legacy = path.join(root, ".scrapling-runtime", executable);
  const installed = new Set([managed, legacy]);
  const exists = fs.existsSync;
  try {
    fs.existsSync = (file) => installed.has(file);
    assert.equal(resolvePython({ SCRAPLING_PYTHON_BIN: "custom-python" }), "custom-python");
    assert.equal(resolvePython({}), managed);
    installed.delete(managed);
    assert.equal(resolvePython({}), legacy);
    installed.clear();
    assert.equal(resolvePython({}), process.platform === "win32" ? "python" : "python3");
  } finally {
    fs.existsSync = exists;
  }
}

const page = (extra = {}) => ({ ok: true, html: `<html><body>${"content ".repeat(20)}</body></html>`, ...extra });

// One call with a recording runner. Returns what the runner was given and what came back.
async function fetchWith(reply, options = {}, previousError = null) {
  const seen = { inputs: [], result: undefined, error: undefined };
  const runner = async (input) => {
    seen.inputs.push(input);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  try {
    seen.result = await fetchHomepageWithScrapling("https://example.com/menu", previousError, { runner, ...options });
  } catch (error) {
    seen.error = { message: error.message, statusCode: error.statusCode, stage: error.stage, retryable: error.retryable, details: error.details };
  }
  return seen;
}

async function runnerInputAndFailureCases() {
  const names = ["DISABLE_SCRAPLING_FETCH", "SCRAPLING_TIMEOUT_MS", "SCRAPLING_RESPECT_ROBOTS"];
  const saved = names.map((name) => [name, process.env[name]]);
  for (const name of names) delete process.env[name];
  const realExistsSync = fs.existsSync;
  try {
    // Defaults: plain HTTP mode, 45 seconds, robots.txt respected; the result's shape and fallbacks.
    const plain = await fetchWith(page());
    assert.deepEqual(plain.inputs, [{ url: "https://example.com/menu", mode: "http", timeoutMs: 45_000, respectRobots: true, env: undefined }]);
    assert.deepEqual(Object.keys(plain.inputs[0]), ["url", "mode", "timeoutMs", "respectRobots", "env"]);
    assert.deepEqual(Object.keys(plain.result), ["html", "fetchMethod", "statusCode", "finalUrl", "headers", "scraplingDiagnostics"]);
    assert.deepEqual({ ...plain.result, html: "" }, {
      html: "", fetchMethod: "scrapling-http", statusCode: 200, finalUrl: "https://example.com/menu", headers: {},
      scraplingDiagnostics: { mode: "http", timeoutMs: 45_000, robots: { checked: false, allowed: null } }
    });
    const full = await fetchWith(page({ statusCode: "203", finalUrl: "https://www.example.com/menu", headers: { contentType: "text/html" }, robots: { checked: true, allowed: true } }), { mode: "stealth" });
    assert.deepEqual({ ...full.result, html: "" }, {
      html: "", fetchMethod: "scrapling-stealth", statusCode: 203, finalUrl: "https://www.example.com/menu", headers: { contentType: "text/html" },
      scraplingDiagnostics: { mode: "stealth", timeoutMs: 45_000, robots: { checked: true, allowed: true } }
    });

    // The timeout is kept between 5 and 90 seconds; the option wins over the environment.
    const childEnv = { SCRAPLING_PYTHON_BIN: "python-for-test" };
    process.env.SCRAPLING_TIMEOUT_MS = "12000";
    process.env.SCRAPLING_RESPECT_ROBOTS = "false";
    const fromEnv = await fetchWith(page(), { env: childEnv });
    assert.deepEqual(fromEnv.inputs, [{ url: "https://example.com/menu", mode: "http", timeoutMs: 12_000, respectRobots: false, env: childEnv }]);
    assert.equal(fromEnv.result.scraplingDiagnostics.timeoutMs, 12_000);
    assert.deepEqual((await fetchWith(page(), { timeoutMs: 1, respectRobots: true })).inputs.map((input) => [input.timeoutMs, input.respectRobots]), [[5_000, true]]);
    assert.equal((await fetchWith(page(), { timeoutMs: 500_000 })).inputs[0].timeoutMs, 90_000);
    assert.equal((await fetchWith(page(), { timeoutMs: "soon" })).inputs[0].timeoutMs, 45_000);
    process.env.SCRAPLING_TIMEOUT_MS = "never";
    assert.equal((await fetchWith(page())).inputs[0].timeoutMs, 45_000);
    delete process.env.SCRAPLING_TIMEOUT_MS;
    delete process.env.SCRAPLING_RESPECT_ROBOTS;

    // A runner that throws: retryable unless the message says the tool itself is missing or disabled.
    const earlier = Object.assign(new Error("HTTP 403"), { statusCode: 403 });
    const crashed = await fetchWith(new Error("timed out after 50000ms"), { mode: "dynamic" }, earlier);
    assert.deepEqual(crashed.error, { message: "Scrapling dynamic fetch failed: timed out after 50000ms", statusCode: 403, stage: "scrapling_fetch", retryable: true, details: { previousError: "HTTP 403", mode: "dynamic" } });
    for (const message of ["Scrapling is DISABLED here", "runtime unavailable", "python not found", "No module named 'scrapling'"]) {
      const absent = await fetchWith(new Error(message));
      assert.deepEqual([absent.error.message, absent.error.statusCode, absent.error.retryable, absent.error.details], [`Scrapling http fetch failed: ${message}`, 502, false, { previousError: "", mode: "http" }]);
    }

    // A payload that is not ok, with and without its own explanation.
    const refused = await fetchWith({ ok: false, error: "robots.txt disallows GeoCheck-Audit", errorType: "PermissionError" }, { mode: "stealth" }, earlier);
    assert.deepEqual(refused.error, { message: "Scrapling stealth fetch failed: robots.txt disallows GeoCheck-Audit", statusCode: 403, stage: "scrapling_fetch", retryable: true, details: { previousError: "HTTP 403", mode: "stealth", errorType: "PermissionError" } });
    for (const empty of [null, undefined, {}, { ok: "true", html: page().html }]) {
      const blank = await fetchWith(empty);
      assert.deepEqual(blank.error, { message: "Scrapling http fetch failed: unknown error", statusCode: 502, stage: "scrapling_fetch", retryable: true, details: { previousError: "", mode: "http", errorType: "unknown" } });
    }

    // An ok payload whose HTML is missing or under 100 characters.
    const thin = await fetchWith({ ok: true, html: "<html></html>" }, { mode: "dynamic" });
    assert.deepEqual(thin.error, { message: "Scrapling dynamic fetch returned empty or very short HTML", statusCode: 502, stage: "scrapling_fetch", retryable: true, details: { previousError: "", mode: "dynamic", length: 13 } });
    assert.deepEqual((await fetchWith({ ok: true })).error.details, { previousError: "", mode: "http", length: 0 });
    assert.equal((await fetchWith({ ok: true, html: "x".repeat(99) })).error.details.length, 99);
    assert.equal((await fetchWith({ ok: true, html: "x".repeat(100) })).result.html.length, 100);

    // Neither refusal reaches the runner: the kill switch first, then a missing fetch script.
    fs.existsSync = () => false;
    const noScript = await fetchWith(page(), { mode: "dynamic" }, earlier);
    assert.deepEqual([noScript.inputs, noScript.error], [[], { message: "Scrapling fetch script is unavailable", statusCode: 403, stage: "scrapling_fetch", retryable: false, details: { previousError: "HTTP 403", mode: "dynamic" } }]);
    process.env.DISABLE_SCRAPLING_FETCH = "true";
    const disabled = await fetchWith(page());
    assert.deepEqual([disabled.inputs, disabled.error], [[], { message: "Scrapling fallback is disabled", statusCode: 502, stage: "scrapling_fetch", retryable: false, details: { previousError: "", mode: "http" } }]);
  } finally {
    fs.existsSync = realExistsSync;
    for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
}
