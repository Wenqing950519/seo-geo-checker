import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(out, '../../..');
const require = createRequire(path.join(root, 'research/work/runner.mjs'));
const { loadEntityMaster, assertReviewedEntityCoverage, findEntityForUrl, parseCsvLine } = require('../lib/entity-master.js');
const { buildBrandTermSet, classifyAnswerStatus, isFirstParty, matchTermsInText } = require('../../packages/geo-core/evidence/brand-match.js');
const sources = new Map();
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function read(file) {
  const normalized = file.replaceAll('\\', '/');
  const bytes = fs.readFileSync(path.join(root, normalized));
  sources.set(normalized, sha(bytes));
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}
const json = file => JSON.parse(read(file));
const jsonl = file => read(file).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
function csv(file) {
  const [header, ...rows] = read(file).trim().split(/\r?\n/).map(parseCsvLine);
  return rows.map(row => Object.fromEntries(header.map((key, index) => [key, row[index]])));
}
function index(rows, key) {
  const byKey = new Map(rows.map(row => [key(row), row]));
  assert.equal(byKey.size, rows.length, 'Duplicate key');
  return byKey;
}
function toCsv(rows) {
  const keys = Object.keys(rows[0]);
  const cell = value => {
    const text = value == null ? '' : Array.isArray(value) ? JSON.stringify(value) : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return '\uFEFF' + [keys.join(','), ...rows.map(row => keys.map(key => cell(row[key])).join(','))].join('\r\n') + '\r\n';
}

const inputs = 'research/inputs/xinyi-restaurants-h2-2026';
const masterFile = `${inputs}/xinyi-70.entity_master.reviewed.csv`;
const queryFile = `${inputs}/query-set.xinyi-dining-h2-2026.approved.json`;
const sitesFile = `${inputs}/xinyi-49.sites.approved.csv`;
const querySet = json(queryFile);
const sites = csv(sitesFile);
read(masterFile);
const master = loadEntityMaster(path.join(root, masterFile));
const queries = querySet.queries;
assert.equal(sites.length, 49);
assert.equal(queries.length, 3);
assert.equal(querySet.review_status, 'approved');
const waveDir = wave => `research/outputs/xinyi-dining-h2-2026-wave${wave}`;
const octDir = waveDir(1);
const novDir = waveDir(2);
const months = ['2026-09', '2026-10', '2026-11'];
const dates = ['2026-09-09', '2026-10-15', '2026-11-10'];
const join = row => `${row.input_url}|${row.query_id}`;
const mapping = index(csv(`${octDir}/preparation/root-entity-review.csv`), row => row.input_url);
const sepLinks = index(csv(`${octDir}/preparation/wave0-answer-ledger-links.csv`)
  .filter(row => row.query_id), row => `${row.raw_ref}|${row.query_id}`);
const originals = months.map((_, wave) => {
  const file = `${waveDir(wave)}/results.jsonl`;
  const rows = index(jsonl(file), row => wave ? row.input_url : row.url);
  assert.equal(rows.size, 49);
  assert.equal(json(`${waveDir(wave)}/methodology.json`).query_set_version, querySet.query_set_version);
  return rows;
});
const laterWaves = [octDir, novDir].map(dir => ({
  primary: index(csv(`${dir}/query-runs.csv`), join),
  supplement: index(csv(`${dir}/completion-supplement/query-runs.csv`), join),
  jobs: index(json(`${dir}/completion-supplement/protocol.json`).frozen.jobs, join),
  manifest: index(json(`${dir}/manifest.json`).files, file => `${dir}/${file.path}`)
}));
const sepManifest = index(json(`${octDir}/preparation/baseline-audit.json`).source_files, file => file.path);
const sepUsage = index(jsonl(`${waveDir(0)}/api-usage-events.jsonl`), row => row.id);
const novHttp = jsonl(`${novDir}/site-evidence/fetch-events.jsonl`);
const retryDir = 'research/outputs/xinyi-dining-h2-2026-waves0-2-aligned/november-retry';
const retry = jsonl(`${retryDir}/results.jsonl`)[0];
const retryInput = json(`${retryDir}/protocol.json`).frozen.input_url;
const retryUsage = json(`${retryDir}/api-usage-summary.json`).totals.requests;
assert.equal(retryInput, 'https://www.orangeshabu.com/');
assert.equal(retry.measurement_status, 'failed');
assert.equal(retryUsage, 0);

function checkedMapping(url, previous) {
  let status = 'pass';
  try {
    assertReviewedEntityCoverage([url], master);
  } catch (error) {
    assert.match(error.message, /^Entity master preflight failed/);
    status = 'blocked';
  }
  assert.equal(status, previous.preflight_status);
  return status === 'pass' ? findEntityForUrl(master, url).row : null;
}
function describeAnswer(text, citations, entity) {
  if (!entity || classifyAnswerStatus(text) !== 'answered') return { brand: null, urls: null };
  const masterTerms = [entity.official_name_zh, entity.official_name_en, ...entity.aliases].filter(Boolean);
  const terms = buildBrandTermSet({ masterTerms });
  return {
    brand: matchTermsInText(text, terms).length > 0,
    urls: [...new Set(citations.filter(url => entity.official_domains.some(domain => isFirstParty(url, domain, [domain]))))]
  };
}
function readSupplement(wave, key, question, entity) {
  if (wave === 0) return { status: 'not_collected' };
  const stage = laterWaves[wave - 1];
  const supplement = stage.supplement.get(key);
  assert(supplement, `Missing supplement slot ${key}`);
  const job = stage.jobs.get(key);
  if (!job) return { status: 'not_collected' };
  assert(supplement.response_ref);
  const response = json(supplement.response_ref);
  const requestRef = supplement.response_ref.replace(/-response\.txt$/, '-request.json');
  const payload = json(requestRef).payload;
  const primaryPayload = json(job.original_request).payload;
  assert.deepEqual(payload, job.payload);
  assert.deepEqual(payload, { ...primaryPayload, max_tokens: 4096 });
  assert.equal(payload.messages.at(-1).content, question.text);
  const choice = response.choices[0];
  const text = choice.message.content;
  assert.equal(sha(text), supplement.answer_sha256);
  assert.equal(response.id, supplement.response_id);
  assert.equal(choice.finish_reason, supplement.finish_reason);
  const full = choice.finish_reason === 'stop' && classifyAnswerStatus(text) === 'answered';
  assert.equal(full, supplement.status === 'complete_answer');
  return {
    status: full ? 'complete' : 'unknown',
    payload, requestRef, responseRef: supplement.response_ref, answerSha: sha(text),
    model: response.model, signals: full ? describeAnswer(text, response.citations ?? [], entity) : null
  };
}

const detail = [];
const panel = [];
const completePayloads = new Map();
const primaryPayloads = new Map();
for (const { url } of sites) {
  const previous = mapping.get(url);
  assert(previous, `Missing baseline input-to-final-URL mapping for ${url}`);
  const entity = checkedMapping(url, previous);
  const waveRows = originals.map((rows, wave) => rows.get(wave === 0 ? previous.baseline_final_url : url));
  assert(waveRows.every(Boolean));
  const [sep, oct, nov] = waveRows;
  assert.equal(sep.measurement_status, previous.baseline_result_status);
  const bySite = waveRows.flatMap((row, wave) => {
    const dir = waveDir(wave);
    const stage = laterWaves[wave - 1];
    const rawRef = row.raw_ref ? (wave === 0 ? `${dir}/${row.raw_ref}` : row.raw_ref) : null;
    const raw = rawRef ? json(rawRef) : null;
    if (raw) {
      assert.equal(raw.url, row.url);
      assert.equal(raw.query_set_version, querySet.query_set_version);
      assert.equal(raw.search_evidence.discovery.length, 3);
    }
    const sameEntity = entity !== null && row.store_id === entity.store_id;
    return queries.map(question => {
      const key = `${url}|${question.id}`;
      const primary = stage?.primary.get(key);
      const answer = raw?.search_evidence.discovery.find(q => q.queryId === question.id);
      if (raw) assert.equal(answer?.query, question.text);
      const visible = answer?.enabled === true && classifyAnswerStatus(answer.answer) === 'answered';
      const sepLink = wave === 0 && visible ? sepLinks.get(`${rawRef}|${question.id}`) : null;
      const sepEvent = sepLink ? sepUsage.get(sepLink.ledger_event_id) : null;
      if (wave === 0 && visible) {
        assert.equal(sepLink?.match_count, '1', 'Baseline usage join missing');
        assert(sepEvent, 'Missing original usage event');
        assert.equal(sepEvent.model, answer.model);
        assert.equal(sepEvent.operation, `geo_discovery_${queries.indexOf(question) + 1}`);
        assert.equal(sepEvent.inputTokens, answer.usage.inputTokens);
        assert.equal(sepEvent.outputTokens, answer.usage.outputTokens);
        assert.equal(sepEvent.latencyMs, answer.latencyMs);
      }
      let finish = null;
      let maxTokens = null;
      if (wave > 0) {
        assert(primary, `Missing primary slot ${key}`);
        if (primary.transport_response) {
          const payload = json(primary.transport_request).payload;
          const response = json(primary.transport_response);
          assert.equal(payload.messages.at(-1).content, question.text);
          assert.equal(response.choices[0].message.content, answer.answer);
          assert.equal(sha(answer.answer), primary.answer_sha256);
          finish = response.choices[0].finish_reason;
          assert.equal(finish, primary.finish_reason);
          maxTokens = payload.max_tokens;
          const earlierPayload = primaryPayloads.get(question.id);
          if (earlierPayload) assert.deepEqual(payload, earlierPayload, `10/11 month primary payload drift for ${question.id}`);
          else primaryPayloads.set(question.id, payload);
        }
      }
      const status = visible ? 'saved_answer' : row.error_stage === 'entity_mapping_preflight'
        ? 'unknown_entity_mapping' : row.measurement_status === 'failed' ? 'unknown_crawl_failure' : 'unknown_answer';
      const signals = sameEntity && visible ? describeAnswer(answer.answer, answer.citations ?? [], entity) : null;
      const supplement = readSupplement(wave, key, question, sameEntity ? entity : null);
      if (supplement.payload) {
        const previousPayload = completePayloads.get(question.id);
        if (previousPayload) assert.deepEqual(supplement.payload, previousPayload, `10/11 month payload drift for ${question.id}`);
        else completePayloads.set(question.id, supplement.payload);
      }
      return {
        month: months[wave], observed_on_taipei: dates[wave], input_url: url, final_url: row.url ?? null,
        query_set_version: querySet.query_set_version, query_id: question.id, query: question.text,
        reviewed_store_id: entity?.store_id ?? null, historical_store_id: row.store_id ?? row.historical_selected_store_id ?? null,
        identity_status: !entity ? 'unresolved_mapping' : !row.store_id ? 'no_recorded_store' : sameEntity ? 'same_reviewed_store' : 'store_mismatch',
        original_site_status: row.measurement_status, original_error_stage: row.error_stage ?? null,
        primary_status: status, primary_finish_reason: finish, primary_completion: !visible ? 'unobserved'
          : finish === 'stop' ? 'complete' : finish === 'length' ? 'truncated' : 'unknown_finish_reason',
        primary_max_tokens: maxTokens, primary_output_tokens: answer?.usage?.outputTokens ?? null,
        primary_model: answer?.model ?? null, primary_answer_sha256: visible ? sha(answer.answer) : null,
        primary_saved_text_brand_match: signals?.brand ?? null, primary_saved_citation_domain_matches: signals?.urls ?? null,
        primary_raw_ref: rawRef, primary_raw_locator: raw ? `search_evidence.discovery[queryId=${question.id}]` : null,
        primary_transport_ref: primary?.transport_response || null, september_usage_event_id_fingerprint_join: sepLink?.ledger_event_id ?? null,
        september_usage_recorded_at: sepEvent?.occurredAt ?? null,
        supplement_status: supplement.status, supplement_model: supplement.model ?? null,
        supplement_brand_match: supplement.signals?.brand ?? null, supplement_citation_domain_matches: supplement.signals?.urls ?? null,
        supplement_request_ref: supplement.requestRef ?? null, supplement_response_ref: supplement.responseRef ?? null,
        supplement_answer_sha256: supplement.answerSha ?? null, human_semantic_review: 'pending'
      };
    });
  });
  const sameStore = row => row.identity_status === 'same_reviewed_store' && row.original_site_status === 'success';
  const samePrimaryPanel = bySite.every(row => sameStore(row) && row.primary_status === 'saved_answer');
  const matchedComplete = bySite.filter(row => row.month !== months[0]).every(row => sameStore(row) && row.supplement_status === 'complete');
  const sameCompletePanel = bySite.every(row => sameStore(row) && row.supplement_status === 'complete');
  detail.push(...bySite.map(row => ({ ...row, matched_primary_3_months: samePrimaryPanel, matched_complete_oct_nov: matchedComplete })));
  const relatedHttp = novHttp.filter(event => event.input_url === url || (entity && event.store_ids.includes(entity.store_id)));
  const successfulHttp = relatedHttp.filter(event => event.http_status >= 200 && event.http_status < 300);
  panel.push({
    input_url: url, reviewed_store_id: entity?.store_id ?? null, mapping_status: previous.preflight_status,
    mapping_gap: entity ? null : previous.issue, mapping_candidates: entity ? null : previous.candidate_ids,
    mapping_reviewed_url_candidates: entity ? null : previous.reviewed_owned_urls,
    september_status: sep.measurement_status, september_error_stage: sep.error_stage ?? null,
    october_status: oct.measurement_status, october_error_stage: oct.error_stage ?? null,
    november_status: nov.measurement_status, november_error_stage: nov.error_stage ?? null,
    november_root_http_status: relatedHttp.find(event => event.input_url === url)?.http_status ?? null,
    november_http_2xx_urls: successfulHttp.map(event => event.input_url),
    november_http_2xx_raw_refs: successfulHttp.map(event => event.raw_ref),
    november_same_day_retry_status: retryInput === url ? retry.measurement_status : null,
    matched_primary_3_months: samePrimaryPanel, matched_complete_oct_nov: matchedComplete, matched_complete_3_months: sameCompletePanel
  });
}

assert.equal(detail.length, 441);
assert.equal(index(detail, row => `${row.month}|${join(row)}`).size, 441);
assert.equal(panel.filter(row => row.mapping_status === 'blocked').length, 16);
assert(detail.filter(row => row.identity_status === 'unresolved_mapping').every(row => row.primary_saved_text_brand_match === null));
assert.equal(completePayloads.size, 3);
assert.equal(primaryPayloads.size, 3);
const septemberCrlfVerified = [];
for (const [file, hash] of sources) {
  const septemberRecord = sepManifest.get(file);
  const record = septemberRecord ?? laterWaves.map(wave => wave.manifest.get(file)).find(Boolean);
  if (!record || record.sha256 === hash) continue;
  if (septemberRecord && file.startsWith(`${waveDir(0)}/`)) {
    const normalized = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r?\n/g, '\r\n');
    assert.equal(sha(normalized), record.sha256, `Archived September source mismatch: ${file}`);
    septemberCrlfVerified.push(file);
  } else {
    assert.equal(hash, record.sha256, `Archived source integrity mismatch: ${file}`);
  }
}

const coverage = months.map(month => {
  const rows = detail.filter(row => row.month === month);
  return {
    month, expected_slots: rows.length, primary_saved: rows.filter(row => row.primary_status === 'saved_answer').length,
    primary_saved_mapped: rows.filter(row => row.primary_status === 'saved_answer' && row.identity_status === 'same_reviewed_store').length,
    primary_complete: month === months[0] ? null : rows.filter(row => row.primary_completion === 'complete').length,
    primary_truncated: month === months[0] ? null : rows.filter(row => row.primary_completion === 'truncated').length,
    primary_unknown_finish: rows.filter(row => row.primary_completion === 'unknown_finish_reason').length,
    supplement_complete: month === months[0] ? null : rows.filter(row => row.supplement_status === 'complete').length,
    original_success_sites: rows.filter(row => row.query_id === queries[0].id && row.original_site_status === 'success').length
  };
});
const summary = {
  query_set_version: querySet.query_set_version,
  coverage,
  matched_primary_3_months_sites: panel.filter(row => row.matched_primary_3_months).length,
  matched_complete_oct_nov_sites: panel.filter(row => row.matched_complete_oct_nov).length,
  matched_complete_3_months_sites: panel.filter(row => row.matched_complete_3_months).length,
  november_crawl_failed_sites_with_2xx_evidence: panel.filter(row => row.november_status === 'failed' && row.november_http_2xx_urls.length).length,
  november_same_day_retry: { input_url: retryInput, status: retry.measurement_status, error_stage: retry.error_stage,
    observed_at: retry.measured_at, api_requests: retryUsage },
  september_archived_sha256_verified_after_crlf: septemberCrlfVerified.sort(),
  source_sha256: Object.fromEntries([...sources].sort(([a], [b]) => a.localeCompare(b)))
};
const artifacts = {
  'aligned-query-runs.csv': toCsv(detail),
  'matched-sites.csv': toCsv(panel),
  'summary.json': JSON.stringify(summary, null, 2) + '\n'
};
for (const [file, content] of Object.entries(artifacts)) {
  const target = path.join(out, file);
  if (process.argv.includes('--verify')) assert.equal(fs.readFileSync(target, 'utf8'), content, `Artifact drift: ${file}`);
  else fs.writeFileSync(target, content);
}
console.log(JSON.stringify({ ...summary, source_sha256: undefined, september_archived_sha256_verified_after_crlf: septemberCrlfVerified.length }, null, 2));
