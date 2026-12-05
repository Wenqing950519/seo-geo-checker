import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(out, '../../..');
const require = createRequire(path.join(root, 'research/work/runner.mjs'));
const { loadEntityMaster, parseCsvLine } = require('../lib/entity-master.js');
const { buildBrandTermSet, classifyAnswerStatus, isFirstParty, matchTermsInText } = require('../../packages/geo-core/evidence/brand-match.js');
const previous = 'research/outputs/xinyi-dining-h2-2026-waves0-2-aligned';
const december = 'research/outputs/xinyi-dining-h2-2026-wave3';
const inputs = 'research/inputs/xinyi-restaurants-h2-2026';
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const sources = new Map();
function read(file) {
  const bytes = fs.readFileSync(path.join(root, file));
  sources.set(file, sha(bytes));
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}
const json = file => JSON.parse(read(file));
const jsonl = file => read(file).trim().split(/\r?\n/).map(JSON.parse);
function readCsv(file) {
  const [columns, ...rows] = read(file).trim().split(/\r?\n/).map(parseCsvLine);
  return rows.map(row => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
}
function index(rows, getKey) {
  const indexed = new Map(rows.map(row => [getKey(row), row]));
  assert.equal(indexed.size, rows.length, 'Duplicate observation');
  return indexed;
}
function toCsv(rows) {
  const columns = Object.keys(rows[0]);
  const cell = value => {
    const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n';
}

const masterFile = `${inputs}/xinyi-70.entity_master.reviewed.csv`;
const queryFile = `${inputs}/query-set.xinyi-dining-h2-2026.approved.json`;
const protocol = json(`${december}/protocol.json`).frozen;
const date = protocol.collection_date;
const month = date.slice(0, 7);
const oldSummary = json(`${previous}/summary.json`);
const querySet = json(queryFile);
assert.equal(querySet.query_set_version, protocol.query_set_version);
assert.equal(oldSummary.query_set_version, protocol.query_set_version);
read(masterFile);
const entities = index(loadEntityMaster(path.join(root, masterFile)).rows, entity => entity.store_id);
const earlierRows = readCsv(`${previous}/aligned-query-runs.csv`);
const earlierSites = readCsv(`${previous}/matched-sites.csv`);
const oldBySite = Map.groupBy(earlierRows, row => row.input_url);
const key = row => `${row.input_url}|${row.query_id}`;
const sites = index(jsonl(`${december}/results.jsonl`), row => row.input_url);
const primary = index(readCsv(`${december}/query-runs.csv`), key);
const supplement = index(readCsv(`${december}/completion-supplement/query-runs.csv`), key);
for (const size of [earlierSites.length, oldBySite.size, sites.size]) assert.equal(size, 49);
for (const size of [primary.size, supplement.size]) assert.equal(size, 147);

function signals(text, citations, entity) {
  if (!entity || classifyAnswerStatus(text) !== 'answered') return { brand: null, urls: null };
  const masterTerms = [entity.official_name_zh, entity.official_name_en, ...entity.aliases].filter(Boolean);
  return {
    brand: matchTermsInText(text, buildBrandTermSet({ masterTerms })).length > 0,
    urls: [...new Set(citations.filter(url => entity.official_domains.some(domain => isFirstParty(url, domain, [domain]))))]
  };
}

const detail = [];
const panel = [];
for (const site of earlierSites) {
  const url = site.input_url;
  const history = oldBySite.get(url);
  const current = sites.get(url);
  assert.equal(history.length, 9);
  const entity = site.reviewed_store_id ? entities.get(site.reviewed_store_id) : null;
  const sameEntity = entity && current.store_id === entity.store_id;
  const raw = current.raw_ref ? json(current.raw_ref) : null;
  const newRows = querySet.queries.map(query => {
    const pairKey = key({ input_url: url, query_id: query.id });
    const main = primary.get(pairKey);
    const repeat = supplement.get(pairKey);
    assert.equal(main.collection_status, current.measurement_status);
    if (sameEntity) assert.equal(main.store_id, entity.store_id);
    const answer = raw?.search_evidence.discovery.find(row => row.queryId === query.id);
    if (answer) assert.equal(answer.query, query.text);
    const visible = answer?.enabled === true && classifyAnswerStatus(answer.answer) === 'answered';
    if (main.transport_request) {
      const body = json(main.transport_request).payload;
      assert.equal(body.messages.at(-1).content, query.text);
      assert.equal(sha(JSON.stringify(body)), protocol.discovery_request_sha256[query.id]);
      const response = json(main.transport_response);
      assert.equal(response.choices[0].message.content, answer.answer);
      assert.equal(sha(answer.answer), main.answer_sha256);
    }
    const fullRepeat = repeat.status === 'complete_answer';
    const repeated = fullRepeat ? json(repeat.response_ref) : null;
    const repeatRequestRef = repeat.response_ref ? repeat.response_ref.replace(/-response\.txt$/, '-request.json') : null;
    if (fullRepeat) {
      const repeatBody = json(repeatRequestRef).payload;
      assert.equal(repeatBody.max_tokens, protocol.completion_supplement.max_tokens);
      assert.equal(sha(JSON.stringify({ ...repeatBody, max_tokens: 260 })), protocol.discovery_request_sha256[query.id]);
      assert.equal(repeated.choices[0].finish_reason, 'stop');
      assert.equal(sha(repeated.choices[0].message.content), repeat.answer_sha256);
      assert.equal(repeated.id, repeat.response_id);
    }
    const primarySignals = visible ? signals(answer.answer, answer.citations ?? [], sameEntity ? entity : null) : {};
    const repeatSignals = fullRepeat ? signals(repeated.choices[0].message.content, repeated.citations ?? [], sameEntity ? entity : null) : {};
    return {
      month, observed_on_taipei: date, input_url: url, final_url: current.url ?? null,
      query_set_version: querySet.query_set_version, query_id: query.id, query: query.text,
      reviewed_store_id: entity?.store_id ?? null, historical_store_id: current.store_id ?? current.historical_selected_store_id ?? null,
      identity_status: !entity ? 'unresolved_mapping' : !current.store_id ? 'no_recorded_store' : sameEntity ? 'same_reviewed_store' : 'store_mismatch',
      original_site_status: current.measurement_status, original_error_stage: current.error_stage ?? null,
      primary_status: visible ? 'saved_answer' : !entity ? 'unknown_entity_mapping'
        : current.measurement_status === 'failed' ? 'unknown_crawl_failure' : 'unknown_answer',
      primary_finish_reason: main.finish_reason,
      primary_completion: !visible ? 'unobserved' : main.finish_reason === 'stop' ? 'complete'
        : main.finish_reason === 'length' ? 'truncated' : 'unknown_finish_reason',
      primary_max_tokens: main.max_tokens, primary_output_tokens: answer?.usage?.outputTokens ?? null,
      primary_model: answer?.model ?? null, primary_answer_sha256: visible ? sha(answer.answer) : null,
      primary_saved_text_brand_match: primarySignals.brand ?? null, primary_saved_citation_domain_matches: primarySignals.urls ?? null,
      primary_raw_ref: main.raw_ref, primary_raw_locator: main.raw_locator, primary_transport_ref: main.transport_response,
      september_usage_event_id_fingerprint_join: null, september_usage_recorded_at: null,
      supplement_status: fullRepeat ? 'complete' : repeat.status === 'unknown_not_in_supplement' ? 'not_collected' : 'unknown',
      supplement_model: repeated?.model ?? null, supplement_brand_match: repeatSignals.brand ?? null,
      supplement_citation_domain_matches: repeatSignals.urls ?? null, supplement_request_ref: repeatRequestRef,
      supplement_response_ref: repeat.response_ref, supplement_answer_sha256: repeat.answer_sha256,
      human_semantic_review: 'pending',
      matched_primary_3_months: site.matched_primary_3_months, matched_complete_oct_nov: site.matched_complete_oct_nov
    };
  });
  const all = [...history, ...newRows];
  const sameStore = row => row.identity_status === 'same_reviewed_store' && row.original_site_status === 'success';
  const flags = {
    matched_primary_sep_dec: all.every(row => sameStore(row) && row.primary_status === 'saved_answer'),
    matched_complete_oct_dec: all.slice(3).every(row => sameStore(row) && row.supplement_status === 'complete' && row.supplement_model === 'sonar')
  };
  detail.push(...all.map(row => ({ ...row, ...flags })));
  panel.push({ ...site, december_status: current.measurement_status,
    december_error_stage: current.error_stage ?? null,
    december_primary_saved: newRows.filter(row => row.primary_status === 'saved_answer').length,
    december_supplement_complete: newRows.filter(row => row.supplement_status === 'complete').length, ...flags });
}

assert.equal(detail.length, 588);
assert.equal(index(detail, row => `${row.month}|${key(row)}`).size, 588);
assert.equal(panel.filter(row => row.mapping_status === 'blocked').length, 16);
const decemberRows = detail.filter(row => row.month === month);
const isTrue = value => value === true || value === 'true';
const complete = detail.filter(row => row.matched_complete_oct_dec && row.supplement_status === 'complete');
const completeByMonth = [...Map.groupBy(complete, row => row.month)].map(([period, rows]) => ({
  month: period, slots: rows.length, automatic_brand_matches: rows.filter(row => isTrue(row.supplement_brand_match)).length,
  automatic_official_domain_citation_matches: rows.filter(row => (typeof row.supplement_citation_domain_matches === 'string'
    ? JSON.parse(row.supplement_citation_domain_matches || '[]') : row.supplement_citation_domain_matches)?.length).length
}));
const summary = {
  query_set_version: querySet.query_set_version,
  coverage: [...oldSummary.coverage, {
    month, expected_slots: decemberRows.length,
    primary_saved: decemberRows.filter(row => row.primary_status === 'saved_answer').length,
    primary_saved_mapped: decemberRows.filter(row => row.primary_status === 'saved_answer' && row.identity_status === 'same_reviewed_store').length,
    primary_complete: decemberRows.filter(row => row.primary_completion === 'complete').length,
    primary_truncated: decemberRows.filter(row => row.primary_completion === 'truncated').length,
    primary_unknown_finish: decemberRows.filter(row => row.primary_completion === 'unknown_finish_reason').length,
    supplement_complete: decemberRows.filter(row => row.supplement_status === 'complete').length,
    original_success_sites: panel.filter(row => row.december_status === 'success').length
  }],
  matched_primary_sep_dec_sites: panel.filter(row => row.matched_primary_sep_dec).length,
  matched_complete_oct_dec_sites: panel.filter(row => row.matched_complete_oct_dec).length,
  matched_complete_oct_dec: completeByMonth,
  comparison_scope: 'The matched complete panel uses only the separate 4,096-token Sonar observations from October through December. Domain and text matches are automatic and all semantic review remains pending.',
  source_sha256: Object.fromEntries([...sources].sort(([a], [b]) => a.localeCompare(b)))
};
const artifacts = { 'aligned-query-runs.csv': toCsv(detail), 'matched-sites.csv': toCsv(panel), 'summary.json': JSON.stringify(summary, null, 2) + '\n' };
for (const [name, content] of Object.entries(artifacts)) {
  const target = path.join(out, name);
  if (process.argv.includes('--verify')) assert.equal(fs.readFileSync(target, 'utf8'), content, name + ' differs from evidence');
  else fs.writeFileSync(target, content);
}
const { source_sha256, ...counts } = summary;
console.log(JSON.stringify(counts, null, 2));
