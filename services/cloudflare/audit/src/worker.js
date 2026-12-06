import { Container, ContainerProxy, getContainer } from "@cloudflare/containers";
import { env as workerEnv } from "cloudflare:workers";
import { clientKey, isFinalAttempt, parseLimits } from "./limits.mjs";
import { cacheKey, normalizeUrl, resolveEntryUrl, sha256 } from "./entry-url.mjs";
import { containerFailure, describeFailure, failure } from "./failure.mjs";
import { EGRESS_MODE, PROVIDER_PLACEHOLDER, outboundByHost, denyOutbound, fetchPublicPage } from "./egress.mjs";
import { admitRequest } from "./request-admission.mjs";
import reportRender from "../../../../apps/web/report/report-render.js";
import limitedStream from "../../../../packages/shared/limited-stream.js";

export { ContainerProxy };

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export class AuditFallbackContainer extends Container {
  defaultPort = 8080;
  sleepAfter = "2m";
  enableInternet = false;
  interceptHttps = true;
  // GeoCheck runs DeepSeek planning with exactly one answer engine: Perplexity Sonar or
  // Gemini Flash (GEOCHECK_MCAC_ENGINE). No other provider key reaches the container.
  envVars = {
    DEEPSEEK_API_KEY: workerEnv.DEEPSEEK_API_KEY ? PROVIDER_PLACEHOLDER : "",
    DEEPSEEK_MODEL: workerEnv.DEEPSEEK_MODEL,
    PERPLEXITY_API_KEY: workerEnv.PERPLEXITY_API_KEY ? PROVIDER_PLACEHOLDER : "",
    GEMINI_API_KEY: workerEnv.GEMINI_API_KEY ? PROVIDER_PLACEHOLDER : "",
    GEOCHECK_METHOD: workerEnv.GEOCHECK_METHOD,
    GEOCHECK_MCAC_ENGINE: workerEnv.GEOCHECK_MCAC_ENGINE,
    GEOCHECK_MCAC_GEMINI_MODEL: workerEnv.GEOCHECK_MCAC_GEMINI_MODEL,
    GEOCHECK_EGRESS_MODE: EGRESS_MODE,
    NODE_EXTRA_CA_CERTS: "/etc/cloudflare/certs/cloudflare-containers-ca.crt",
    // Scrapling remains a manual research tool. Public HTML and Playwright requests use
    // only the private outbound gateway; the network policy blocks other browser traffic.
    DISABLE_SCRAPLING_FETCH: "true"
  };

  // The library calls this when the instance has been idle for sleepAfter with no request in
  // flight. The first time it sends SIGTERM; if the instance is still running at the next expiry,
  // the signal was ignored, so force it down instead of billing an idle instance indefinitely.
  async onActivityExpired() {
    if (!this.container.running) return;
    if (this.stopRequested) {
      console.log("Container ignored SIGTERM, destroying");
      this.stopRequested = false;
      await this.destroy();
      return;
    }
    this.stopRequested = true;
    await this.stop();
  }

  onStop() {
    this.stopRequested = false;
  }
}
AuditFallbackContainer.outboundByHost = outboundByHost;
AuditFallbackContainer.outbound = denyOutbound;

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

async function readBody(request, maxBytes = 16 * 1024) {
  return JSON.parse(await readLimitedText(request, maxBytes) || "{}");
}

async function readLimitedText(request, maxBytes) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw Object.assign(new Error("request_too_large"), { status: 413 });
  const { chunks, size } = await limitedStream.readLimitedChunks(request.body?.getReader(), maxBytes, () => Object.assign(new Error("request_too_large"), { status: 413 }));
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

// Ceilings on fresh (non-cached) audits: per Asia/Taipei day, and per client within a window.
// The numbers come from the AUDIT_LIMITS secret (limits.mjs). Cached results cost nothing and
// are never refused.
function dailyStart(now = Date.now()) {
  const offset = 8 * 60 * 60_000;
  const local = new Date(now + offset);
  local.setUTCHours(0, 0, 0, 0);
  return local.getTime() - offset;
}

async function dailyLimitState(env, limit, now = Date.now()) {
  const dayStart = dailyStart(now);
  const row = await env.REPORTS_DB.prepare(
    "SELECT COUNT(*) AS n FROM audit_jobs WHERE created_at >= ? AND COALESCE(json_extract(diagnostics_json, '$.cache_hit'), 0) = 0"
  ).bind(new Date(dayStart).toISOString()).first();
  return { reached: Number(row?.n || 0) >= limit, retryAfterSeconds: Math.max(60, Math.ceil((dayStart + 24 * 60 * 60_000 - now) / 1000)) };
}

async function clientLimitReached(env, client, limits, now = Date.now()) {
  const since = new Date(now - limits.perIpHours * 60 * 60_000).toISOString();
  const row = await env.REPORTS_DB.prepare(
    "SELECT COUNT(*) AS n FROM audit_jobs WHERE created_at >= ? AND json_extract(diagnostics_json, '$.client') = ? AND COALESCE(json_extract(diagnostics_json, '$.cache_hit'), 0) = 0"
  ).bind(since, client).first();
  return Number(row?.n || 0) >= limits.perIp;
}

async function getJob(db, jobId) {
  return (await db.prepare("SELECT * FROM audit_jobs WHERE job_id = ? LIMIT 1").bind(jobId).first()) || null;
}

async function getReport(db, reportId) {
  const row = await db.prepare("SELECT report_json FROM audit_reports WHERE report_id = ? LIMIT 1").bind(reportId).first();
  if (!row?.report_json) return null;
  try { return JSON.parse(row.report_json); } catch { return null; }
}

// Report pages and Markdown downloads render here in the Worker (report-render.js is plain
// JavaScript). They used to wake the container on every view, cold-starting Playwright just to
// format stored JSON (2026-11-15 cost check). Only audits need the container.
const { normalizeReportForClient, reportHtml, reportMarkdown } = reportRender;
// Audits share one container as well. A container per job kept running after its audit, so the
// next audits hit the instance ceiling and failed (2026-10-21 launch smoke). The queue runs one
// audit at a time, so one container is enough.
const AUDIT_CONTAINER = "runner";

async function invokeContainer(env, name, path, body) {
  const container = getContainer(env.AUDIT_FALLBACK, `audit-${name}`);
  const request = new Request(`http://audit-container${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return container.fetch(request);
}

async function processAudit(message, env) {
  const jobId = String(message.body?.job_id || "");
  const job = await getJob(env.REPORTS_DB, jobId);
  if (!job || !["queued", "running"].includes(job.status)) return;
  const leaseToken = crypto.randomUUID();
  const now = new Date().toISOString();
  const claim = await env.REPORTS_DB.prepare(`UPDATE audit_jobs
    SET status = 'running', lease_token = ?, lease_expires_at = ?, attempt_count = attempt_count + 1, updated_at = ?
    WHERE job_id = ? AND status = 'queued'`).bind(
    leaseToken, new Date(Date.now() + 15 * 60_000).toISOString(), now, jobId
  ).run();
  if (Number(claim.meta?.changes || 0) !== 1) return;
  const queries = JSON.parse(job.custom_queries_json || "[]");
  const entryUrl = entryUrlOf(job);
  // Managed Browser Rendering has a separate network boundary. All crawling now happens
  // inside the deny-default container through the audited gateway, including Playwright.
  await env.REPORTS_DB.prepare("UPDATE audit_jobs SET diagnostics_json = json_patch(COALESCE(diagnostics_json, '{}'), ?), updated_at = ? WHERE job_id = ? AND lease_token = ?")
    .bind(JSON.stringify({ egress_policy: EGRESS_MODE, browser_run: "disabled" }), new Date().toISOString(), jobId, leaseToken).run();
  const response = await invokeContainer(env, AUDIT_CONTAINER, "/audit", {
    url: entryUrl,
    requested_url: job.site_url,
    report_id: job.report_id,
    custom_queries: queries
  });
  if (!response.ok) {
    let body = null;
    try { body = await response.json(); } catch { /* the container may answer without a JSON body */ }
    throw containerFailure(response.status, body);
  }
  let payload;
  try { payload = await response.json(); } catch (error) { throw failure("audit_container_invalid_result", `container payload is not JSON: ${error?.message || "parse error"}`); }
  assertHasReport(payload);
  // The page, its "報告編號" and its download link must use the id the report is stored under.
  const report = { ...payload.report, id: job.report_id };
  const reportJson = JSON.stringify(report);
  const completedAt = new Date().toISOString();
  const limited = isLimitedReport(report);
  await env.REPORTS_DB.batch([
    env.REPORTS_DB.prepare(`INSERT INTO audit_reports (
      report_id, cache_key, site_origin, query_mode, query_set_version, pipeline_version, algorithm_version,
      entity_name, created_at, stored_at, expires_at, report_hash, report_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(report_id) DO UPDATE SET stored_at = excluded.stored_at, expires_at = excluded.expires_at,
      report_hash = excluded.report_hash, report_json = excluded.report_json`).bind(
      ...reportRowValues({ job, report, entryUrl, queries, completedAt }), await sha256(reportJson), reportJson
    ),
    // json_patch keeps cache_hit and the client key that the per-client limit counts.
    env.REPORTS_DB.prepare(`UPDATE audit_jobs SET status = ?, completed_at = ?, updated_at = ?,
      diagnostics_json = json_patch(COALESCE(diagnostics_json, '{}'), ?), error_code = NULL
      WHERE job_id = ? AND lease_token = ?`).bind(
      limited ? "completed_with_limitations" : "completed", completedAt, completedAt,
      JSON.stringify({ crawl_path: payload.crawl_path || "unknown" }), jobId, leaseToken
    )
  ]);
}

// site_url is what the user typed; entry_url is the entry the probe found reachable.
function entryUrlOf(job) {
  let entryUrl = job.site_url;
  try { entryUrl = new URL(JSON.parse(job.diagnostics_json || "{}").entry_url || job.site_url).toString(); } catch { /* keep site_url */ }
  return entryUrl;
}

function assertHasReport(payload) {
  if (!payload?.report || typeof payload.report !== "object") throw failure("audit_container_invalid_result", "container payload has no report object");
}

function isLimitedReport(report) {
  return report?.model === "fetch-limited" || report?.homepage?.fetchBlocked === true || report?.limited === true;
}

// The first eleven values of the audit_reports INSERT, in the order of its placeholders.
function reportRowValues({ job, report, entryUrl, queries, completedAt }) {
  return [job.report_id, job.cache_key, new URL(entryUrl).origin.toLowerCase(), queries.length ? "custom" : "automatic",
    String(report.queryPlanning?.queryPlan?.query_set_version || report.probeSetVersion || "unknown"), String(report.pipelineVersion || workerEnv.AUDIT_PIPELINE_VERSION || "unknown"),
    String(report.audit?.score?.algorithm_version || report.algorithmVersion || "unknown"),
    String(report.audit?.query_planning?.entity_name || report.entity?.name || "unknown"), String(report.createdAt || completedAt), completedAt,
    new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString()];
}

async function health(env) {
  try {
    let d1 = false;
    try {
      await env.REPORTS_DB.prepare("SELECT 1 AS ok").first();
      d1 = true;
    } catch { /* readiness stays false */ }
    return json(d1 ? 200 : 503, {
      ok: d1,
      d1,
      queue: Boolean(env.AUDIT_JOBS),
      browser: false,
      egress_policy: EGRESS_MODE,
      container: Boolean(env.AUDIT_FALLBACK),
      admission_enabled: String(env.AUDIT_ADMISSION_ENABLED || "").toLowerCase() === "true",
      limits_configured: Boolean(parseLimits(env))
    });
  } catch (error) {
    return failureResponse(error);
  }
}

async function admitAudit(request, env) {
  try {
    if (String(env.AUDIT_ADMISSION_ENABLED || "").toLowerCase() !== "true") {
      return json(503, { error: "New audits are temporarily paused", code: "service_unavailable" });
    }
    const limits = parseLimits(env);
    if (!limits) {
      console.error(JSON.stringify({ event: "audit_limits_missing" }));
      return json(503, { error: "New audits are temporarily paused", code: "service_unavailable" });
    }
    const body = await readBody(request);
    const siteUrl = normalizeUrl(body.url);
    const customQueries = customQueriesOf(body);
    if (hasInvalidCustomQueries(customQueries)) {
      return json(400, { error: "自訂觀測題最多 4 題，且每題都必須不同。", code: "invalid_custom_queries" });
    }
    const requestClient = await clientKey(request.headers.get("CF-Connecting-IP"), limits.pepper);
    if (!await admitRequest(env.REPORTS_DB, requestClient)) return json(429, { error: "檢測次數太頻繁，請稍後再試。", code: "rate_limited" });
    // The probe picks the entry that answers (https apex, https www, http apex with its
    // redirects), so a site whose apex https is dead is still measured, and one site typed
    // in different ways shares one cache row.
    const entry = await resolveEntryUrl(siteUrl, { fetch: (url, init) => fetchPublicPage(url, { ...init, headersOnly: true }) });
    const key = await cacheKey(entry.url, customQueries, env.AUDIT_PIPELINE_VERSION);
    const cached = await env.REPORTS_DB.prepare("SELECT report_id FROM audit_reports WHERE cache_key = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1")
      .bind(key, new Date().toISOString()).first();
    let client = null;
    if (!cached) {
      client = requestClient;
      // The window and count are not published, so this answer gives no Retry-After.
      if (await clientLimitReached(env, client, limits)) {
        return json(429, { error: "檢測次數太頻繁，請稍後再試。", code: "rate_limited" });
      }
      const daily = await dailyLimitState(env, limits.daily);
      if (daily.reached) {
        return json(429, { error: "今日免費檢測額度已滿，請明天再試。", code: "daily_limit_reached" }, { "Retry-After": String(daily.retryAfterSeconds) });
      }
    }
    const jobId = `aud_${crypto.randomUUID()}`;
    const reportId = cached?.report_id || `real_lite_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    // The INSERT is the authority for admission. Separate count reads above only give an
    // early response: concurrent requests can all see the same old count. D1 executes this
    // conditional write atomically, before any paid job is placed on the queue.
    const admission = await env.REPORTS_DB.prepare(`INSERT INTO audit_jobs (
          job_id, report_id, cache_key, site_url, custom_queries_json, status, created_at, updated_at, completed_at, diagnostics_json
        ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE ? = 1 OR (
            (SELECT COUNT(*) FROM audit_jobs WHERE created_at >= ? AND COALESCE(json_extract(diagnostics_json, '$.cache_hit'), 0) = 0) < ?
            AND (SELECT COUNT(*) FROM audit_jobs WHERE created_at >= ? AND json_extract(diagnostics_json, '$.client') = ? AND COALESCE(json_extract(diagnostics_json, '$.cache_hit'), 0) = 0) < ?
          )`)
      .bind(...admissionValues({ jobId, reportId, key, siteUrl, customQueries, cached, now, entry, client, limits })).run();
    if (Number(admission.meta?.changes || 0) !== 1) {
      const daily = await dailyLimitState(env, limits.daily);
      if (daily.reached) return json(429, { error: "今日免費檢測額度已滿，請明天再試。", code: "daily_limit_reached" }, { "Retry-After": String(daily.retryAfterSeconds) });
      return json(429, { error: "檢測次數太頻繁，請稍後再試。", code: "rate_limited" });
    }
    if (!cached) await env.AUDIT_JOBS.send({ job_id: jobId });
    return json(202, { job_id: jobId, report_id: reportId, status: cached ? "completed" : "queued", poll_url: `/api/status/${jobId}` }, { Location: `/api/status/${jobId}` });
  } catch (error) {
    return failureResponse(error);
  }
}

function customQueriesOf(body) {
  return Array.isArray(body.customQueries)
    ? body.customQueries.map((item) => String(item || "").trim()).filter(Boolean) : [];
}

function hasInvalidCustomQueries(customQueries) {
  return customQueries.length > 4 || new Set(customQueries.map((item) => item.toLowerCase())).size !== customQueries.length;
}

// The values of the admission INSERT, in the order of its placeholders.
function admissionValues({ jobId, reportId, key, siteUrl, customQueries, cached, now, entry, client, limits }) {
  return [jobId, reportId, key, siteUrl, JSON.stringify(customQueries), cached ? "completed" : "queued", now, now,
    cached ? now : null, JSON.stringify({ cache_hit: Boolean(cached), entry_url: entry.url, entry_reachable: entry.reachable, ...(client ? { client } : {}) }),
    cached ? 1 : 0, new Date(dailyStart()).toISOString(), limits.daily,
    new Date(Date.now() - limits.perIpHours * 60 * 60_000).toISOString(), client, limits.perIp];
}

async function jobStatus(env, statusMatch) {
  try {
    const job = await getJob(env.REPORTS_DB, decodeURIComponent(statusMatch[1]));
    if (!job) return json(404, { error: "Job not found" });
    const diagnostics = JSON.parse(job.diagnostics_json || "{}");
    // Failure messages and the keyed client bucket are operator diagnostics kept in D1.
    // Public polling only needs cache_hit; never serialize the stored object wholesale.
    return json(200, { status: job.status, reportId: job.report_id, error_code: job.error_code || null, diagnostics: { cache_hit: diagnostics.cache_hit === true } });
  } catch (error) {
    return failureResponse(error);
  }
}

async function reportData(env, reportMatch) {
  try {
    const report = await getReport(env.REPORTS_DB, decodeURIComponent(reportMatch[1]));
    return report ? json(200, report) : json(404, { error: "Report not found" });
  } catch (error) {
    return failureResponse(error);
  }
}

async function reportDownload(env, markdownMatch) {
  try {
    const reportId = decodeURIComponent(markdownMatch[1]);
    const report = await getReport(env.REPORTS_DB, reportId);
    if (!report) return json(404, { error: "Report not found" });
    return withSecurityHeaders(new Response(reportMarkdown(normalizeReportForClient(report)), { status: 200, headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="geocheck-${reportId.replace(/[^A-Za-z0-9_-]/g, "")}.md"`,
      "Cache-Control": "no-store"
    } }));
  } catch (error) {
    return failureResponse(error);
  }
}

async function reportPage(env, pageMatch) {
  try {
    const report = await getReport(env.REPORTS_DB, decodeURIComponent(pageMatch[1]));
    if (!report) return withSecurityHeaders(new Response("<h1>Report not found</h1>", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }));
    return withSecurityHeaders(new Response(reportHtml(normalizeReportForClient(report)), { status: 200, headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    } }));
  } catch (error) {
    return failureResponse(error);
  }
}

async function saveLead(request, env) {
  try {
    const body = await readBody(request);
    const email = String(body.email || "").trim();
    const siteUrl = normalizeUrl(body.site);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || body.consent !== true) return json(400, { error: "email 與個人資料同意為必填" });
    if (email.length > 254 || String(body.need || "").length > 1000 || String(body.name || "").length > 100) return json(400, { error: "欄位長度超過限制" });
    const limits = parseLimits(env);
    if (!limits) return json(503, { error: "Unable to process request", code: "service_unavailable" });
    const requestClient = await clientKey(request.headers.get("CF-Connecting-IP"), limits.pepper);
    if (!await admitRequest(env.REPORTS_DB, requestClient)) return json(429, { error: "請稍後再試。", code: "rate_limited" });
    const now = new Date().toISOString();
    const leadId = crypto.randomUUID();
    await env.REPORTS_DB.prepare(`INSERT INTO audit_leads (
          lead_id, name, email, site_url, need, interest, source, report_id, consent_version, consented_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(leadId, String(body.name || "").trim(), email, siteUrl, String(body.need || "").trim(), String(body.interest || "diagnostic").slice(0, 80),
        String(body.source || "website").slice(0, 80), String(body.reportId || "").slice(0, 120), "2026-07-13", now, now).run();
    return json(200, { ok: true, leadId, nextAction: "已收到資料；如需進一步了解，我們會透過 Email 聯絡" });
  } catch (error) {
    return failureResponse(error);
  }
}

// What a route answers when it fails: the status the error carries, never its message.
function failureResponse(error) {
  console.error(JSON.stringify({ event: "audit_api_error", code: error?.code || "internal_error" }));
  return json(error?.status || 500, { error: "Unable to process audit", code: error?.code || "internal_error" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/healthz") return health(env);
    if (request.method === "POST" && url.pathname === "/api/audit-real-lite") return admitAudit(request, env);
    const statusMatch = url.pathname.match(/^\/api\/status\/([^/]+)$/);
    if (request.method === "GET" && statusMatch) return jobStatus(env, statusMatch);
    const reportMatch = url.pathname.match(/^\/api\/report\/([^/]+)$/);
    if (request.method === "GET" && reportMatch) return reportData(env, reportMatch);
    const markdownMatch = url.pathname.match(/^\/report\/([^/]+)\/markdown$/);
    if (request.method === "GET" && markdownMatch) return reportDownload(env, markdownMatch);
    const pageMatch = url.pathname.match(/^\/report\/([^/]+)$/);
    if (request.method === "GET" && pageMatch) return reportPage(env, pageMatch);
    if (request.method === "POST" && url.pathname === "/api/leads") return saveLead(request, env);
    return json(404, { error: "Not found" });
  },
  async queue(batch, env) {
    for (const message of batch.messages) {
      try {
        await processAudit(message, env);
        message.ack();
      } catch (error) {
        const jobId = String(message.body?.job_id || "");
        const attempt = Number(message.attempts || 1);
        const detail = describeFailure(error, { attempt });
        console.error(JSON.stringify({ event: "audit_job_failed", job_id: jobId, ...detail }));
        const now = new Date().toISOString();
        // `failure` is the latest attempt; the retry path also keeps `first_failure`, so a job
        // that failed twice shows what failed first and what failed last.
        const patch = JSON.stringify({ failure: { ...detail, at: now } });
        // After the last retry the message would sit in the unconsumed DLQ and the job would stay
        // queued forever, so the last failure marks the job failed and ends here.
        if (isFinalAttempt(attempt)) {
          if (jobId) {
            await env.REPORTS_DB.prepare(`UPDATE audit_jobs SET status = 'failed', lease_token = NULL, lease_expires_at = NULL, error_code = ?, completed_at = ?, updated_at = ?,
              diagnostics_json = json_patch(COALESCE(diagnostics_json, '{}'), ?)
              WHERE job_id = ? AND status IN ('queued', 'running')`)
              .bind(detail.code, now, now, patch, jobId).run();
          }
          message.ack();
          continue;
        }
        if (jobId) {
          await env.REPORTS_DB.prepare(`UPDATE audit_jobs SET status = 'queued', lease_token = NULL, lease_expires_at = NULL, error_code = ?, updated_at = ?,
            diagnostics_json = json_patch(COALESCE(diagnostics_json, '{}'), ?)
            WHERE job_id = ? AND status = 'running'`)
            .bind(detail.code, now, JSON.stringify({ failure: { ...detail, at: now }, first_failure: { ...detail, at: now } }), jobId).run();
        }
        message.retry({ delaySeconds: 60 });
      }
    }
  }
};
