import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { auditWorkload } from "./fixtures/mcac-workload.mjs";
import { cacheKey } from "../services/cloudflare/audit/src/entry-url.mjs";

test("only exact resolved paths, query strings, ordered questions and pipeline versions share a report", async () => {
  const key = (url, questions = [], version = "v1") => cacheKey("https://bistro.example" + url, questions, version);
  assert.equal(await key("/a#section"), await key("/a"));
  for (const other of ["/b", "/a/", "/a?branch=B"]) assert.notEqual(await key("/a"), await key(other));
  assert.notEqual(await key("/a?x=A"), await key("/a?x=a"));
  assert.notEqual(await key("/a", ["a","b"]), await key("/a", ["b","a"]));
  assert.notEqual(await key("/a"), await key("/a", [], "v2"));
});

test("an Agent retry recovers one job, including under concurrent submission", async t => {
  const app = auditWorkload();
  t.after(() => app.close());
  const key = randomUUID();
  const responses = await Promise.all(Array.from({ length: 4 }, () => app.submit({ key })));
  for (const response of responses) assert.equal(response.status, 202);
  const receipts = await Promise.all(responses.map(r => r.json()));
  assert.equal(new Set(receipts.map(r => r.job_id)).size, 1);
  assert.equal((await app.submit({ key, url: "https://bistro.example/else" })).status, 409);
  const other = await (await app.submit({ key, ip: "203.0.113.9" })).json();
  assert.notEqual(other.job_id, receipts[0].job_id);
  assert.equal(app.sql.prepare("SELECT COUNT(*) AS n FROM audit_request_admissions").get().n, 6);
});

test("cached limited reports retain their terminal state on submission and polling", async t => {
  const app = auditWorkload({ mode: "limited" });
  t.after(() => app.close());
  const first = await (await app.submit()).json();
  await app.drain();
  const hit = await (await app.submit()).json();
  assert.equal(hit.report_id, first.report_id);
  assert.equal(hit.status, "completed_with_limitations");
  assert.equal((await (await app.request(hit.poll_url)).json()).status, hit.status);
  assert.equal(app.stats.answers, 0);
});

test("per-client refusal retains its precedence and private window when both ceilings are reached", async t => {
  const app = auditWorkload();
  t.after(() => app.close());
  app.env.AUDIT_LIMITS = JSON.stringify({ daily: 1, per_ip: 1, per_ip_hours: 1 });
  assert.equal((await app.submit()).status, 202);
  const refused = await app.submit();
  assert.equal((await refused.json()).code, "rate_limited");
  assert.equal(refused.headers.get("Retry-After"), null);
  const daily = await app.submit({ ip: "203.0.113.99" });
  assert.equal((await daily.json()).code, "daily_limit_reached");
  assert.ok(Number(daily.headers.get("Retry-After")) > 0);
});

test("a failed dispatch has a terminal receipt and consumes no engine calls", async t => {
  const app = auditWorkload();
  t.after(() => app.close());
  app.env.AUDIT_JOBS.send = () => { throw new Error("queue unavailable"); };
  const key = randomUUID();
  const failure = await app.submit({ key });
  assert.equal(failure.status, 503);
  const replay = await (await app.submit({ key })).json();
  assert.equal(replay.status, "failed");
  assert.equal((await (await app.request(replay.poll_url)).json()).error_code, "queue_send_failed");
  assert.equal(app.stats.jobs, 0);
});

test("invalid Agent input returns actionable client errors before contacting any site", async t => {
  const app = auditWorkload();
  t.after(() => app.close());
  for (const payload of ['', '{"url":', 'null', '[]']) {
    const response = await app.request("/api/audit-real-lite", { method: "POST", body: payload });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "invalid_request_body");
  }
  for (const url of ["localhost", ["https://bistro.example/"], { label: "bistro" }, null]) {
    const invalid = await app.request("/api/audit-real-lite", { method: "POST", body: JSON.stringify({ url }) });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, "invalid_target_url");
  }
  assert.equal(app.stats.entry + app.stats.dns + app.stats.jobs, 0);
});
