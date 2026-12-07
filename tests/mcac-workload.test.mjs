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
  // Campaign and click identifiers do not select a page; every other parameter can.
  for (const tracked of ["/a?utm_source=line", "/a?fbclid=1&gclid=2", "/a?UTM_Campaign=x&utm_medium=social"]) assert.equal(await key(tracked), await key("/a"));
  assert.equal(await key("/a?branch=B&utm_source=line"), await key("/a?branch=B"));
  for (const kept of ["/a?utm=1", "/a?ref=fbclid", "/a?gclid_copy=1"]) assert.notEqual(await key(kept), await key("/a"));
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

test("a retry sends a job that has stayed queued to the queue again, once", async t => {
  const app = auditWorkload();
  t.after(() => app.close());
  const key = randomUUID();
  const sent = [];
  // The process stopped after the job was written and before its message was sent.
  app.env.AUDIT_JOBS.send = () => {};
  const first = await (await app.submit({ key })).json();
  app.env.AUDIT_JOBS.send = body => { sent.push(body); };
  assert.equal((await (await app.submit({ key })).json()).status, "queued");
  assert.deepEqual(sent, [], "a job that was queued a moment ago may still be waiting its turn");
  app.sql.prepare("UPDATE audit_jobs SET updated_at = ? WHERE job_id = ?").run(new Date(Date.now() - 3 * 60_000).toISOString(), first.job_id);
  const retries = await Promise.all(Array.from({ length: 3 }, () => app.submit({ key })));
  for (const retry of retries) assert.equal((await retry.json()).job_id, first.job_id);
  assert.deepEqual(sent, [{ job_id: first.job_id }], "of several retries arriving together, one sends");

  app.sql.prepare("UPDATE audit_jobs SET updated_at = ? WHERE job_id = ?").run(new Date(Date.now() - 3 * 60_000).toISOString(), first.job_id);
  app.env.AUDIT_JOBS.send = () => { throw new Error("queue unavailable"); };
  assert.equal((await (await app.submit({ key })).json()).code, "queue_send_failed");
  assert.equal((await (await app.request(first.poll_url)).json()).status, "failed", "a job that cannot be sent ends instead of staying queued");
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
