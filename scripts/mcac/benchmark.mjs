import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { auditWorkload } from "../../tests/fixtures/mcac-workload.mjs";

const samples = Number(process.argv[2] ?? 30);
assert.ok(Number.isSafeInteger(samples) && samples >= 1 && samples <= 1000);
const scenarios = ["fresh", "warm", "retry", "partial", "limited"];
const expectedDigest = {
  complete: "ce8099f040fb48d65f42faeee9d0635a9da86b17945b5440ab92590214a8f108",
  partial: "cb8178eed97b6829451f4de709e848c4f62fe7da557fb14c82e9312a436ca482",
  limited: "e799776370531cce994248ef2e63217fb0b71a7a734d429cb1d07826c5b44ba2"
};
const scratch = mkdtempSync(path.join(tmpdir(), "mcac-benchmark-"));
process.env.AI_USAGE_LEDGER_FILE = path.join(scratch, "ledger.jsonl");

async function sample(scenario) {
  const app = auditWorkload({ mode: scenario });
  try {
    if (scenario === "warm") {
      assert.equal((await app.submit()).status, 202);
      await app.drain();
    }
    const before = { ...app.stats };
    const start = performance.now();
    const key = randomUUID();
    const count = scenario === "retry" ? 3 : 1;
    const receipts = [];
    for (let i = 0; i < count; i++) {
      const reply = await app.submit({ key });
      assert.equal(reply.status, 202);
      receipts.push(await reply.json());
    }
    await app.drain();
    const status = await (await app.request(receipts.at(-1).poll_url)).json();
    assert.match(status.status, /^completed/);
    const response = await app.request("/api/report/" + status.reportId);
    assert.equal(response.status, 200);
    const report = await response.json();
    const ms = performance.now() - start;
    assert.equal(report.mcac.probes.length, scenario === "limited" ? 0 : 4);
    assert.equal(report.mcac.score.value === null, ["partial", "limited"].includes(scenario));
    const digest = createHash("sha256").update(JSON.stringify([report.mcac, report.truth, report.siteChecks, report.entity, report.usage])).digest("hex");
    const calls = Object.fromEntries(Object.entries(app.stats).map(([name, n]) => [name, n - before[name]]));
    return { ms, calls, digest };
  } finally { app.close(); }
}

const result = { runtime: process.version, samples, latency_model_ms: { planner: 6, answer: 24, pacing: 2 }, scenarios: {} };
try {
  for (const scenario of scenarios) {
    await sample(scenario);
    const rows = [];
    for (let i = 0; i < samples; i++) rows.push(await sample(scenario));
    const durations = rows.map(row => row.ms).sort((a, b) => a - b);
    assert.equal(new Set(rows.map(row => row.digest)).size, 1);
    for (const row of rows) assert.deepEqual(row.calls, rows[0].calls);
    if (process.argv.includes("--verify")) {
      const measured = scenario !== "warm" && scenario !== "limited";
      assert.deepEqual(rows[0].calls, { plans: Number(measured), answers: measured ? 4 : 0,
        entry: 1, dns: 2, jobs: Number(scenario !== "warm") }, scenario);
      assert.equal(rows[0].digest, expectedDigest[scenario] || expectedDigest.complete, scenario);
    }
    result.scenarios[scenario] = { p50_ms: durations[Math.ceil(samples * 0.5) - 1], p95_ms: durations[Math.ceil(samples * 0.95) - 1],
      mean_ms: durations.reduce((a, b) => a + b) / samples, calls_per_task: rows[0].calls, report_digest: rows[0].digest, duration_ms: rows.map(row => row.ms) };
  }
  console.log(JSON.stringify(result, null, 2));
} finally { rmSync(scratch, { recursive: true, force: true }); }
