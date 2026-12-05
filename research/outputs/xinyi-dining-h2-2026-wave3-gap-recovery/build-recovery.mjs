import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  require, out, original, master, gaps, originalQueries, originalMethod, queries, budget, readJson, readJsonl, readCsv,
  hash, collectionDate, writeCsv, writeJson, requests, previousPrimary, previousSupplement
} from './context.mjs';

const { buildBrandTermSet, matchTermsInText, classifyAnswerStatus, isFirstParty } = require('../../packages/geo-core/evidence/brand-match.js');
const key = row => `${row.original_url ?? row.input_url}|${row.query_id}`;
const dir = `${out}/completion`;
const complete = readJson(`${dir}/protocol.json`).frozen;
const capture = readJson(`${dir}/collection-summary.json`);
const gapEvidence = readJson(`${out}/public-evidence/gap-scope.json`);
const notes = readJson(`${out}/review-notes.json`);
const notesByRoot = new Map(notes.map(row => [row.original_url, row]));
assert.equal(notesByRoot.size, gaps.length);

const primaryAttempts = readJson(`${out}/primary-query-runs.json`);
const byGap = Map.groupBy(primaryAttempts, row => row.original_url);
const repeatTransport = requests(`${dir}/transport`);
assert.equal(repeatTransport.length, capture.actual_requests);
assert.equal(repeatTransport.length, complete.jobs.length);
assert(repeatTransport.length <= budget.supplement);
const answered = new Map();
for (const job of complete.jobs) {
  const record = readJson(`${dir}/job-${String(job.id).padStart(3, '0')}.json`);
  const hit = repeatTransport.find(row => row.requested.sequence === record.sequence);
  assert.equal(hit.requested.run_id, complete.run_id);
  assert.deepEqual(hit.requested.payload, job.payload);
  assert.deepEqual(hit.requested.payload, { ...readJson(job.primary_request).payload, max_tokens: 4096 });
  if (record.status !== 'complete_answer') continue;
  assert.equal(hit.response.id, record.response_id);
  assert.equal(hit.response.model, 'sonar');
  assert.equal(hit.response.choices[0].finish_reason, 'stop');
  const answer = hit.response.choices[0].message.content;
  assert.equal(classifyAnswerStatus(answer), 'answered');
  const entity = master.rows.find(row => row.store_id === job.store_id);
  const terms = buildBrandTermSet({ masterTerms: [entity.official_name_zh, entity.official_name_en, ...entity.aliases].filter(Boolean) });
  const official = (hit.response.citations ?? []).filter(url =>
    entity.official_domains.some(domain => isFirstParty(url, domain, [domain]))
  );
  assert(!answered.has(key(job)));
  answered.set(key(job), {
    store_id: job.store_id, original_url: job.original_url, query_id: job.query_id, measured_url: job.measured_url,
    fetched_url: job.fetched_url, type: job.original_url === job.measured_url ? 'same_input_recovery' : 'alternate_input_recovery',
    requested_at: hit.requested.reserved_at, response_id: hit.response.id, auto_brand_match: matchTermsInText(answer, terms).length > 0,
    auto_official_citations: [...new Set(official)], request_ref: hit.requestRef, response_ref: hit.responseRef
  });
}
assert.equal(answered.size, capture.complete_answers);

const originalComplete = new Map(readCsv(`${original}/completion-supplement/query-runs.csv`).map(row => [key(row), row]));
assert.equal(originalComplete.size, 147);
const siteAudit = gaps.map(row => {
  const note = notesByRoot.get(row.input_url);
  const evidence = gapEvidence.find(item => item.original_url === row.input_url);
  const attempts = byGap.get(row.input_url) ?? [];
  const roots = attempts.filter(item => item.phase === 'same-url');
  const additional = attempts.filter(item => item.phase === 'alternate-url');
  const recovered = queries.map(query => answered.get(key({ input_url: row.input_url, query_id: query.id }))).filter(Boolean);
  return {
    input_url: row.input_url, gap_type: row.error_stage, baseline_http: evidence.original_http,
    candidate_store_ids: evidence.candidates.map(candidate => candidate.store_id),
    candidate_branches: evidence.candidates.map(candidate => candidate.branch),
    same_url_retry_status: roots[0]?.primary_status ?? null,
    same_url_retry_error: roots[0]?.error_stage ?? null,
    recovery_input: additional[0]?.measured_url ?? null,
    recovery_fetch_url: additional[0]?.fetched_url ?? null,
    recovery_pipeline_status: additional[0]?.primary_status ?? null,
    research_status: recovered.length ? 'complete_answers_added' : note.status,
    recovered_slots: recovered.length, remaining_slots: 3 - recovered.length,
    reviewed_page_result: note.finding, candidate_replacement_url: note.candidate_replacement_url ?? null,
    official_sources: note.sources
  };
});

const combined = originalQueries.map(row => {
  const old = originalComplete.get(key(row));
  const added = answered.get(key(row));
  assert(old, 'Missing baseline position');
  if (added) assert.equal(old.status, 'unknown_not_in_supplement');
  return {
    date_taipei: collectionDate, input_url: row.input_url, query_id: row.query_id,
    original_primary_completion: row.completion_quality, original_supplement_status: old.status,
    original_supplement_response: old.response_ref || null,
    latest_status: old.status === 'complete_answer' ? 'original_complete_answer' : added?.type ?? 'still_unknown',
    recovery_input: added?.measured_url ?? null, recovery_final_url: added?.fetched_url ?? null,
    recovery_store_id: added?.store_id ?? null, recovery_requested_at_utc: added?.requested_at ?? null,
    recovery_response_id: added?.response_id ?? null, recovery_auto_brand_match: added?.auto_brand_match ?? null,
    recovery_auto_official_citations: added?.auto_official_citations ?? null,
    recovery_request: added?.request_ref ?? null, recovery_response: added?.response_ref ?? null
  };
});
assert.equal(combined.length, 147);
assert.equal(new Set(combined.map(key)).size, 147);
assert.equal(siteAudit.reduce((n, row) => n + row.recovered_slots, 0), answered.size);
const p = ['same-url', 'alternate-url'].flatMap(phase => requests(`${out}/${phase}/transport`));
const primarySonar = p.filter(row => row.requested.provider === 'perplexity');
const primaryDeepSeek = p.filter(row => row.requested.provider === 'deepseek');
assert(primarySonar.length <= budget.perplexity);
assert(primaryDeepSeek.length <= budget.deepseek);
const costs = [...primarySonar, ...repeatTransport].map(row => row.response?.usage?.cost?.total_cost);
const originalAnswers = combined.filter(row => row.latest_status === 'original_complete_answer').length;
const remaining = combined.filter(row => row.latest_status === 'still_unknown').length;
assert.equal(originalAnswers, 72);
assert.equal(originalAnswers + remaining + answered.size, 147);
const summary = {
  observation_date_taipei: collectionDate,
  scope_rows: 147, original_complete_answers: originalAnswers,
  original_unavailable_slots: 75,
  recovered_original_input_slots: [...answered.values()].filter(row => row.type === 'same_input_recovery').length,
  recovered_alternate_input_slots: [...answered.values()].filter(row => row.type === 'alternate_input_recovery').length,
  recovery_complete_answers: answered.size,
  remaining_unavailable_slots: remaining,
  recovery_sites: siteAudit.filter(row => row.recovered_slots).length, direct_retry_candidates: 9,
  recovered_store_ids: [...new Set([...answered.values()].map(row => row.store_id))],
  original_data_sha256: originalMethod.combined_results_file_sha256,
  recovery_requests: { primary_sonar: primarySonar.length, deepseek: primaryDeepSeek.length, complete_sonar: repeatTransport.length,
    sonar_cost_usd_reported: costs.reduce((sum, cost) => sum + (cost ?? 0), 0), sonar_cost_missing: costs.filter(cost => cost == null).length },
  december_total_requests: { primary_sonar: previousPrimary.perplexity + primarySonar.length,
    deepseek: previousPrimary.deepseek + primaryDeepSeek.length, complete_sonar: previousSupplement + repeatTransport.length },
  recovery_observations: [...answered.values()]
};
writeCsv(`${out}/gap-sites.csv`, siteAudit);
writeCsv(`${out}/december-with-recovery.csv`, combined);
writeJson(`${out}/summary.json`, summary);
const { recovery_observations: _, ...report } = summary;
console.log(JSON.stringify(report, null, 2));
