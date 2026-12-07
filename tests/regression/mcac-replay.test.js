const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const cli = path.join(root, "scripts/mcac/replay.cjs");
const example = path.join(root, "packages/geo-core/mcac/examples/noodle-shop.json");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mcac-replay-"));
const custom = path.join(temp, "input.json");
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: temp, encoding: "utf8" });

function recalculate(input) {
  fs.writeFileSync(custom, JSON.stringify(input));
  const output = run(custom);
  assert.equal(output.status, 0, output.stderr);
  return JSON.parse(output.stdout);
}

try {
  const defaultRun = run();
  assert.equal(defaultRun.status, 0, defaultRun.stderr);
  const complete = JSON.parse(defaultRun.stdout);
  assert.equal(complete.method_version, "0.2.0");
  assert.equal(complete.score.method, "exposure_funnel_v1");
  assert.deepEqual([complete.mention.hits, complete.mention.n, complete.citation.n, complete.score.value], [1, 2, 4, 86]);

  const input = JSON.parse(fs.readFileSync(example, "utf8"));
  assert.deepEqual(recalculate(input), complete);
  const redirected = structuredClone(input);
  const contact = redirected.probes[0].citations[0];
  redirected.probes[0].citations = ["https://redirect.example/source"];
  redirected.resolvedUrls = { "https://redirect.example/source": contact };
  assert.deepEqual(recalculate(redirected), complete);

  const second = input.probes[1];
  Object.assign(second, { status: "failed", answer: "", citations: [] });
  const three = recalculate(input);
  assert.deepEqual([three.mention.hits, three.mention.n, three.citation.n, three.score.value], [1, 1, 3, 100]);
  const unknown = recalculate({ ...input, probes: [] });
  assert.equal(unknown.mention.flag, "unknown");
  assert.equal(unknown.score.value, null);
  assert.equal(unknown.score.status, "unknown");

  // Each rejected input names the field to fix. The messages are what a person running the
  // replay reads, so they are pinned word for word.
  const first = input.probes[0];
  const messages = {
    version: "methodVersion 應為 0.2.0。",
    host: "siteHost 請填入受測網域，例如 noodle-shop.example。",
    brands: "brandNames 應為這次判讀使用的品牌名稱陣列。",
    truth: "truth 應包含網頁上可核對的資料；沒有資料時填 {}。",
    phone: "truth.phone 請提供字串 value 或非空的字串陣列 values。",
    address: "truth.address 請提供字串 value 或非空的字串陣列 values。",
    probes: "probes 應為題目陣列。",
    identity: "每題都需要不同的 id 與問題原文 query。",
    quota: "題組最多納入兩題 discovery、一題 fact 與一題 action。",
    status: "d2 的 status 應為 answered 或 failed。",
    answered: "d1 需要 answer 字串與 citations 網址陣列；沒有引用時填 []。",
    failed: "d1 標為 failed。請刪除該題的 answer 和 citations，或分別填入空字串及 []。",
    resolved: "resolvedUrls 應為原網址對應已解析網址的物件。"
  };
  for (const [invalid, message] of [
    [{}, messages.version],
    [[input], messages.version],
    [{ ...input, methodVersion: "9.0.0" }, messages.version],
    [{ ...input, siteHost: "https://noodle-shop.example/path" }, messages.host],
    [{ ...input, siteHost: " " }, messages.host],
    [{ ...input, siteHost: "noodle shop.example" }, messages.host],
    [{ ...input, brandNames: "範例牛肉麵" }, messages.brands],
    [{ ...input, brandNames: ["範例牛肉麵", " "] }, messages.brands],
    [{ ...input, truth: null }, messages.truth],
    [{ ...input, truth: [] }, messages.truth],
    [{ ...input, truth: { phone: "02-0000-0000" } }, messages.phone],
    [{ ...input, truth: { phone: { value: "" } } }, messages.phone],
    [{ ...input, truth: { address: { values: [] } } }, messages.address],
    [{ ...input, truth: { address: { values: ["台北市", 5] } } }, messages.address],
    [{ ...input, truth: { address: { values: "台北市", value: "台北市" } } }, messages.address],
    [{ ...input, probes: { d1: first } }, messages.probes],
    [{ ...input, probes: [{ ...second, status: "maybe" }] }, messages.status],
    [{ ...input, probes: [{ ...first, status: "failed" }] }, messages.failed],
    [{ ...input, probes: [{ ...first, status: "failed", answer: "", citations: [first.citations[0]] }] }, messages.failed],
    [{ ...input, probes: [{ ...first, status: "failed", answer: undefined, citations: "none" }] }, messages.failed],
    [{ ...input, probes: [{ ...first, answer: null }] }, messages.answered],
    [{ ...input, probes: [{ ...first, citations: null }] }, messages.answered],
    [{ ...input, probes: [{ ...first, citations: ["https:missing-slashes"] }] }, messages.answered],
    [{ ...input, probes: [{ ...first, citations: ["http://[not-a-host"] }] }, messages.answered],
    [{ ...input, probes: [first, first] }, messages.identity],
    [{ ...input, probes: [null] }, messages.identity],
    [{ ...input, probes: [{ ...first, query: "" }] }, messages.identity],
    [{ ...input, probes: [...input.probes, { ...first, id: "d3" }] }, messages.quota],
    [{ ...input, probes: [{ ...first, type: "comparison" }] }, messages.quota],
    [{ ...input, resolvedUrls: [] }, messages.resolved],
    [{ ...input, resolvedUrls: { [first.citations[0]]: "noodle-shop.example/contact" } }, messages.resolved]
  ]) {
    fs.writeFileSync(custom, JSON.stringify(invalid));
    const bad = run(custom);
    assert.equal(bad.status, 1, JSON.stringify(invalid).slice(0, 200));
    assert.equal(bad.stdout, "");
    assert.equal(bad.stderr.trim(), `MCAC 重算失敗：${message}`);
  }
  // The first problem found is the one reported: a wrong version hides everything after it.
  fs.writeFileSync(custom, JSON.stringify({ ...input, methodVersion: "9.0.0", siteHost: "", brandNames: null, truth: null, probes: null }));
  assert.equal(run(custom).stderr.trim(), `MCAC 重算失敗：${messages.version}`);
  fs.writeFileSync(custom, JSON.stringify({ ...input, truth: { phone: 5 }, probes: null, resolvedUrls: [] }));
  assert.equal(run(custom).stderr.trim(), `MCAC 重算失敗：${messages.phone}`);
  fs.writeFileSync(custom, JSON.stringify({ ...input, probes: [{ ...first, status: "maybe", answer: null }], resolvedUrls: [] }));
  assert.equal(run(custom).stderr.trim(), "MCAC 重算失敗：d1 的 status 應為 answered 或 failed。");

  fs.writeFileSync(custom, "{");
  assert.notEqual(run(custom).status, 0);
  const usage = run(custom, custom);
  assert.equal(usage.status, 1);
  assert.equal(usage.stderr.trim(), "MCAC 重算失敗：用法：node scripts/mcac/replay.cjs [input.json]");

  // Accepted shapes: a file saved with a byte order mark, truth given as a list of values or
  // left empty, and an explicit empty redirect table.
  fs.writeFileSync(custom, `\uFEFF${JSON.stringify(JSON.parse(fs.readFileSync(example, "utf8")))}`);
  const withMark = run(custom);
  assert.equal(withMark.status, 0, withMark.stderr);
  assert.deepEqual(JSON.parse(withMark.stdout), complete);
  const original = JSON.parse(fs.readFileSync(example, "utf8"));
  const listed = recalculate({ ...original, resolvedUrls: {}, truth: { phone: { values: [original.truth.phone.value, "02-0000-0000"] }, address: null } });
  assert.equal(listed.accuracy.fields.phone.status, complete.accuracy.fields.phone.status);
  const bare = recalculate({ ...original, truth: {} });
  assert.deepEqual([bare.mention.hits, bare.mention.n, bare.citation.n], [complete.mention.hits, complete.mention.n, complete.citation.n]);
} finally {
  if (fs.existsSync(custom)) fs.unlinkSync(custom);
  fs.rmdirSync(temp);
}

console.log("MCAC offline replay tests passed");
