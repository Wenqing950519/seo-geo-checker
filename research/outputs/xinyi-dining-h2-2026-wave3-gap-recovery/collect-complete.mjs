import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  require, out, pilot, queries, budget, collectionDate, timezone, readJson, readJsonl, writeJson, freeze,
  hash, checkSource, providerConfig, requests
} from './context.mjs';

const { createResearchTransportRecorder } = require('../lib/transport-recorder.js');
const { classifyAnswerStatus } = require('../../packages/geo-core/evidence/brand-match.js');
const dir = `${out}/completion`;
const phases = ['same-url', 'alternate-url'];
const maxTokens = pilot.completion_supplement.max_tokens;
checkSource();
const allPrimary = [];
const eligible = [];
for (const phase of phases) {
  const base = `${out}/${phase}`;
  assert(!fs.existsSync(`${base}/runner.lock`), 'Primary phase is still running');
  const scope = readJson(`${base}/protocol.json`).frozen;
  if (!scope.sites.length) continue;
  const rows = readJsonl(`${base}/results.jsonl`);
  assert.equal(rows.length, scope.sites.length);
  const transport = requests(`${base}/transport`);
  for (const [provider, cap] of Object.entries(scope.caps)) {
    assert(transport.filter(row => row.requested.provider === provider).length <= cap);
  }
  for (const [i, row] of rows.entries()) {
    const site = scope.sites.find(target => target.measured_url === (row.input_url ?? row.url));
    assert.equal(row.store_id, site.store_id);
    const rawRef = row.raw_ref ? `${base}/${row.raw_ref}` : null;
    const raw = rawRef ? readJson(rawRef) : null;
    const nextAt = rows[i + 1]?.measured_at;
    const acceptedPage = !site.expected_final_url || (row.url && new URL(row.url).href === new URL(site.expected_final_url).href);
    const observations = queries.map(query => {
      const obs = raw?.search_evidence?.discovery?.find(result => result.queryId === query.id);
      const hits = obs?.enabled ? transport.filter(event => {
        const { requested, response } = event;
        return requested.provider === 'perplexity' && requested.reserved_at >= row.measured_at
          && (!nextAt || requested.reserved_at < nextAt)
          && requested.payload.messages.at(-1)?.content === query.text
          && response?.choices?.[0]?.message?.content === obs.answer
          && response?.usage?.prompt_tokens === obs.usage?.inputTokens
          && response?.usage?.completion_tokens === obs.usage?.outputTokens;
      }) : [];
      const hit = hits.length === 1 ? hits[0] : null;
      if (hit) assert.equal(hash(JSON.stringify(hit.requested.payload)), pilot.discovery_request_sha256[query.id]);
      return {
        ...site, phase, query_id: query.id, primary_status: row.measurement_status,
        fetched_url: raw?.url ?? null, primary_started_at: row.measured_at,
        page_matches_review: acceptedPage, error_stage: row.error_stage ?? null,
        primary_finish: hit?.response.choices[0].finish_reason ?? null,
        primary_request: hit?.requestRef ?? null, primary_response: hit?.responseRef ?? null, primary_site_raw: rawRef
      };
    });
    allPrimary.push(...observations);
    if (row.measurement_status === 'success' && acceptedPage && observations.every(item => item.primary_request)) eligible.push(...observations);
  }
}
assert(eligible.length <= budget.supplement);
assert.equal(new Set(eligible.map(row => row.original_url + '|' + row.query_id)).size, eligible.length);
const jobs = eligible.map((row, index) => ({
  ...row, id: index + 1, payload: { ...readJson(row.primary_request).payload, max_tokens: maxTokens }
}));
fs.mkdirSync(dir, { recursive: true });
writeJson(`${out}/primary-query-runs.json`, allPrimary);
const runId = `whitepaper-xinyi-wave3-${collectionDate}-recovery-complete`;
freeze(`${dir}/protocol.json`, {
  run_id: runId, timezone, collection_date: collectionDate, model: pilot.models.perplexity, max_tokens: maxTokens,
  requests_cap: jobs.length, retries: 0, concurrency: 3, min_start_interval_ms: 1500, jobs,
  runner_sha256: hash(fs.readFileSync(new URL(import.meta.url)))
});
console.log(JSON.stringify({ eligible_slots: jobs.length, requests_cap: jobs.length, collect: process.argv.includes('--collect') }));
if (!process.argv.includes('--collect')) process.exit(0);
if (!jobs.length) {
  writeJson(`${dir}/collection-summary.json`, { slots: 0, actual_requests: 0, complete_answers: 0 });
  process.exit(0);
}

const { p } = providerConfig();
const endpoint = p.baseUrl + p.endpoint;
const lock = `${dir}/runner.lock`;
fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
const jobFile = id => `${dir}/job-${String(id).padStart(3, '0')}.json`;
try {
  const recorder = createResearchTransportRecorder({ dir: `${dir}/transport`, runId, caps: { perplexity: jobs.length },
    endpoints: { perplexity: endpoint }, nativeFetch: globalThis.fetch });
  let cursor = 0;
  let gate = Promise.resolve();
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      if (fs.existsSync(jobFile(job.id))) continue;
      gate = gate.then(() => new Promise(resolve => setTimeout(resolve, 1500)));
      await gate;
      const record = { id: job.id, sequence: recorder.counts.perplexity + 1, status: 'reserved' };
      fs.writeFileSync(jobFile(job.id), JSON.stringify(record) + '\n', { flag: 'wx' });
      try {
        const response = await recorder.fetch(endpoint, { method: 'POST', headers: {
          Authorization: `Bearer ${p.apiKey}`, 'Content-Type': 'application/json'
        }, body: JSON.stringify(job.payload), signal: AbortSignal.timeout(120000) });
        const data = await response.json();
        const choice = data.choices?.[0];
        record.finish_reason = choice?.finish_reason ?? null;
        record.response_id = data.id ?? null;
        record.status = response.ok && data.model === 'sonar' && record.finish_reason === 'stop'
          && classifyAnswerStatus(choice?.message?.content) === 'answered' ? 'complete_answer' : 'unknown';
      } catch (error) {
        record.status = 'unknown';
        record.error = String(error.message).slice(0, 230);
      }
      writeJson(jobFile(job.id), record);
      console.log(`[${job.id}/${jobs.length}] ${job.query_id} ${record.status}`);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  const results = jobs.map(job => readJson(jobFile(job.id)));
  writeJson(`${dir}/collection-summary.json`, {
    slots: jobs.length, actual_requests: recorder.counts.perplexity,
    complete_answers: results.filter(row => row.status === 'complete_answer').length
  });
} finally {
  fs.unlinkSync(lock);
}
