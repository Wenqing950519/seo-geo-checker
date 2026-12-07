import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { runMcacAudit } from "../../apps/web/report/mcac-audit.js";

register("./cloudflare-worker-hooks.mjs", import.meta.url);
const { default: worker } = await import(new URL("../../services/cloudflare/audit/src/worker.js", import.meta.url).href);

function database() {
  const sql = new DatabaseSync(":memory:");
  for (const file of ["0001_audit_reports", "0002_audit_jobs_and_leads", "0007_audit_request_admissions"]) {
    sql.exec(readFileSync(new URL("../../services/api/migrations/" + file + ".sql", import.meta.url), "utf8"));
  }
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return { bind: (...args) => ({
        first: () => stmt.get(...args) || null,
        run: () => ({ meta: { changes: stmt.run(...args).changes } })
      }) };
    },
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const result = statements.map(stmt => stmt.run());
        sql.exec("COMMIT");
        return result;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    }
  };
  return { db, sql };
}

const questions = ["台北有哪些拉麵店？", "午餐有哪些日式餐廳？"];
const page = {
  html: '<script type="application/ld+json">{"@type":"Restaurant","name":"杉野拉麵","telephone":"02-2555-0909"}</script>',
  metadata: { title: "杉野拉麵" }, text: "杉野拉麵 電話 02-2555-0909", internalLinks: [], statusCode: 200
};

function createAdapters(stats, mode, latency) {
  return {
    fetchHomepage: async url => ({ ...page, url, finalUrl: url, fetchBlocked: mode === "limited" }),
    fetchTechnicalSignals: async () => ({ representativeUrls: [] }),
    fetchRepresentativePages: async () => [],
    resolveCitations: async () => ({}),
    pacingMs: 2, retryDelayMs: 0,
    queryPlanner: async () => {
      stats.plans++;
      await delay(latency / 4);
      return { status: "ready", entity_name: "杉野拉麵", geography: ["台北"], queryPlan: { queries: questions } };
    },
    engineClient: { id: "perplexity", profileId: "perplexity-sonar", async ask(prompt) {
      stats.answers++;
      await delay(latency);
      if (mode === "partial" && prompt.includes("ACTION:")) throw new Error("fixture unavailable");
      const answer = prompt.includes("ACTION:") ? "ACTION: 電話 | 02-2555-0909 | 品牌自有" :
        prompt.includes("ADDRESS:") ? "PHONE: 02-2555-0909" : "1. 杉野拉麵";
      return { answer, citations: [{ url: "https://bistro.example/menu" }], model: "sonar" };
    } }
  };
}

export function auditWorkload({ mode = "normal", latency = 24 } = {}) {
  const { db, sql } = database();
  const stats = { plans: 0, answers: 0, entry: 0, dns: 0, jobs: 0 };
  const queue = [];
  const options = createAdapters(stats, mode, latency);
  const upstream = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.hostname === "cloudflare-dns.com") {
      stats.dns++;
      return Response.json({ Status: 0, Answer: [{ type: 1, data: "93.184.215.14" }] });
    }
    if (url.hostname !== "bistro.example") throw new Error("unexpected fixture origin");
    stats.entry++;
    return new Response(null);
  };
  const env = {
    AUDIT_ADMISSION_ENABLED: "true", AUDIT_PIPELINE_VERSION: "fixture-v1",
    AUDIT_LIMITS: '{"daily":30,"per_ip":20,"per_ip_hours":1}', AUDIT_IP_PEPPER: "synthetic-offline-fixture",
    REPORTS_DB: db, AUDIT_JOBS: { send(body) { queue.push(body); } },
    AUDIT_FALLBACK: { get: () => ({ fetch: async request => {
      stats.jobs++;
      const body = await request.json();
      const report = await runMcacAudit(body.url, { ...options, reportId: body.report_id, requestedUrl: body.requested_url, customQueries: body.custom_queries });
      return Response.json({ report });
    } }) }
  };
  const request = (path, init) => worker.fetch(new Request("https://audit.example" + path, init), env);
  return {
    stats, sql, env, request,
    /** @param {{url?: string, key?: string, ip?: string, customQueries?: string[]}} [options] */
    submit({ url = "https://bistro.example/", key, ip = "203.0.113.8", customQueries } = {}) {
      const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
      if (key) headers["Idempotency-Key"] = key;
      return request("/api/audit-real-lite", { method: "POST", headers, body: JSON.stringify({ url, customQueries }) });
    },
    async drain() {
      while (queue.length) {
        await worker.queue({ messages: [{ body: queue.shift(), attempts: 1, ack() {}, retry() { throw new Error("unexpected retry"); } }] }, env);
      }
    },
    close() { globalThis.fetch = upstream; sql.close(); }
  };
}
