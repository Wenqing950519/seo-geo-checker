// Offline verification of the whole Xinyi H2 2026 package (September–December waves).
// No network, no provider keys, no writes outside this folder.
//
//   node research/outputs/xinyi-dining-h2-2026-audit-2026-12-05/verify-package.mjs          verify
//   node research/outputs/xinyi-dining-h2-2026-audit-2026-12-05/verify-package.mjs --write  rebuild the derived tables here
//
// Every number is recomputed from the saved requests and responses with code in this file only,
// then compared with what each wave's README and summary state.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
process.chdir(root);
const write = process.argv.includes('--write');
const OUT = 'research/outputs';
const IN = 'research/inputs/xinyi-restaurants-h2-2026';
const AUDIT = path.relative(root, here).split(path.sep).join('/');

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const readJsonl = file => fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length > 1 || r[0] !== '').map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const readCsv = file => parseCsv(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
const toCsv = rows => {
  const columns = Object.keys(rows[0]);
  const quote = value => {
    const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return [columns.join(','), ...rows.map(row => columns.map(column => quote(row[column])).join(','))].join('\n') + '\n';
};
const tally = (items, key) => items.reduce((acc, item) => { const k = key(item); acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
const round5 = n => Number(n.toFixed(5));
const taipei = iso => new Date(new Date(iso).getTime() + 8 * 3600e3).toISOString().slice(11, 19);

const problems = [];
const expect = (label, actual, expected) => {
  try { assert.deepEqual(actual, expected); } catch { problems.push({ label, actual, expected }); }
};

// ---------------------------------------------------------------- 1. sealed manifests and builders
const existing = [
  ['2026-11 manifest', `${OUT}/xinyi-dining-h2-2026-wave2/provenance/runners/seal-november-evidence.mjs`],
  ['2026-12 manifest', `${OUT}/xinyi-dining-h2-2026-wave3/provenance/runners/seal-december-evidence.mjs`],
  ['2026-12 gap recovery manifest', `${OUT}/xinyi-dining-h2-2026-wave3-gap-recovery/seal-recovery.mjs`],
  ['September–November aligned tables', `${OUT}/xinyi-dining-h2-2026-waves0-2-aligned/build.mjs`],
  ['September–December aligned tables', `${OUT}/xinyi-dining-h2-2026-waves0-3-aligned/build.mjs`]
].map(([label, script]) => {
  const run = spawnSync(process.execPath, [script, '--verify'], { encoding: 'utf8' });
  if (run.status !== 0) problems.push({ label, actual: (run.stderr || '').trim().split('\n').slice(-6).join('\n'), expected: 'exit 0' });
  return { label, script, passed: run.status === 0 };
});

// October was sealed on 2026-10-15 and lost CR bytes in 18 web captures when it was committed two
// days later. ERRATA-2026-10-18.md lists them; those are the only accepted differences.
function verifyOctoberManifest() {
  const base = `${OUT}/xinyi-dining-h2-2026-wave1`;
  const manifest = readJson(`${base}/manifest.json`);
  const errata = new Map();
  for (const line of fs.readFileSync(`${base}/ERRATA-2026-10-18.md`, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\| `([0-9a-f]{24}\.bin)` \| \S+ \| (\d+) \| (\d+) \| (\d+) \| `([0-9a-f]{12})…` \| `([0-9a-f]{12})…` \|$/);
    if (m) errata.set(`site-evidence/raw/${m[1]}`, { sealedBytes: +m[2], bytes: +m[3], lostCr: +m[4], sealedSha: m[5], sha: m[6] });
  }
  let identical = 0;
  const accepted = [], unexplained = [];
  for (const entry of manifest.files) {
    const bytes = fs.readFileSync(`${base}/${entry.path}`);
    const digest = sha(bytes);
    if (bytes.length === entry.bytes && digest === entry.sha256) { identical += 1; continue; }
    const known = errata.get(entry.path);
    const lineFeeds = bytes.reduce((n, b) => n + (b === 10), 0);
    const ok = known && known.sealedBytes === entry.bytes && entry.sha256.startsWith(known.sealedSha)
      && known.bytes === bytes.length && digest.startsWith(known.sha)
      && entry.bytes - bytes.length === known.lostCr && known.lostCr <= lineFeeds && !bytes.includes(13);
    (ok ? accepted : unexplained).push(entry.path);
  }
  const listed = new Set(manifest.files.map(entry => entry.path));
  const extra = [];
  (function walk(dir) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const target = `${dir}/${item.name}`;
      if (item.isDirectory()) walk(target);
      else if (target !== `${base}/manifest.json` && !listed.has(target.slice(base.length + 1))) extra.push(target.slice(base.length + 1));
    }
  })(base);
  expect('October: files differing from the sealed manifest without an errata entry', unexplained, []);
  expect('October: errata entries all still apply', accepted.length, errata.size);
  expect('October: files added after sealing', extra, ['ERRATA-2026-10-18.md']);
  expect('October: results.jsonl hash', sha(fs.readFileSync(`${base}/results.jsonl`)), readJson(`${base}/methodology.json`).combined_results_file_sha256);
  return { sealed_at: manifest.sealed_at, manifest_files: manifest.files.length, byte_identical: identical,
    line_ending_normalised_per_errata: accepted.length, unexplained_differences: unexplained.length, added_after_sealing: extra };
}
const october = verifyOctoberManifest();

// ---------------------------------------------------------------- 2. frozen inputs
const registration = fs.readFileSync(`${IN}/research_registration_v1.md`, 'utf8');
const inputHashes = Object.fromEntries(['xinyi-70.cohort_registry.reviewed.csv', 'xinyi-70.entity_master.reviewed.csv',
  'xinyi-49.sites.approved.csv', 'query-set.xinyi-dining-h2-2026.approved.json'].map(name => {
  const digest = sha(fs.readFileSync(`${IN}/${name}`));
  expect(`input ${name} matches the hash in the registration`, registration.includes(digest), true);
  return [name, digest];
}));
const registry = readCsv(`${IN}/xinyi-70.cohort_registry.reviewed.csv`);
const master = readCsv(`${IN}/xinyi-70.entity_master.reviewed.csv`);
const sites = readCsv(`${IN}/xinyi-49.sites.approved.csv`);
const querySet = readJson(`${IN}/query-set.xinyi-dining-h2-2026.approved.json`);
const queries = querySet.queries;
const queryIdByText = new Map(queries.map(q => [q.text, q.id]));
const stores = master.filter(row => row.include_status === 'included');
const storeIdsOfSite = site => site.candidate_ids.split(/[|;\s]+/).filter(Boolean).map(id => 'XY-' + id.padStart(3, '0'));
const mappedStoreIds = sites.flatMap(storeIdsOfSite);
const inputs = {
  registry_rows: registry.length, registry_decisions: tally(registry, row => row.eligibility_decision),
  included_stores: stores.length, site_inputs: sites.length, shared_domain_inputs: sites.filter(s => s.shared_domain_group === 'TRUE').length,
  stores_mapped_to_a_site_input: new Set(mappedStoreIds).size,
  included_stores_without_site_input: stores.map(s => s.store_id).filter(id => !mappedStoreIds.includes(id)),
  query_set: [querySet.query_set_version, querySet.review_status, querySet.reviewed_by, querySet.reviewed_at], sha256: inputHashes
};
expect('inputs', [inputs.registry_rows, inputs.registry_decisions, inputs.included_stores, inputs.site_inputs, inputs.stores_mapped_to_a_site_input,
  inputs.included_stores_without_site_input, queries.length],
  [70, { include: 63, exclude: 7 }, 63, 49, 60, ['XY-059', 'XY-062', 'XY-069'], 3]);

// ---------------------------------------------------------------- 3. brand and domain matching (own implementation)
const CJK = /[ぁ-ヿ㐀-鿿]/;
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase();
const compact = text => fold(text).replace(/[^a-z0-9ぁ-ヿ㐀-鿿]+/g, '');
const spaced = text => ' ' + fold(text).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
function termsOf(store) {
  const seen = new Map();
  for (const raw of [store.official_name_zh, store.official_name_en, ...store.aliases.split('|')]) {
    const key = compact(raw);
    if (!key || seen.has(key)) continue;
    const cjk = CJK.test(key);
    if (key.length < (cjk ? 2 : 3)) continue;
    seen.set(key, { label: raw.trim(), cjk, compact: key, spaced: spaced(raw) });
  }
  return [...seen.values()];
}
const termsByStore = new Map(stores.map(store => [store.store_id, termsOf(store)]));
// Matching runs line by line so that terms never bridge two list items.
const prepare = answer => answer.split(/\n+/).filter(line => line.trim()).map(line => ({ line: line.trim(), compact: compact(line), spaced: spaced(line) }));
const hitsIn = (lines, terms) => lines.filter(l => terms.some(t => (t.cjk ? l.compact.includes(t.compact) : l.spaced.includes(t.spaced))));
const matchedTerms = (lines, terms) => terms.filter(t => lines.some(l => (t.cjk ? l.compact.includes(t.compact) : l.spaced.includes(t.spaced)))).map(t => t.label);
const hostOf = url => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const onDomain = (url, domain) => { const host = hostOf(url); return host === domain || host.endsWith('.' + domain); };
const domainsOf = store => store.official_domains.split('|').map(d => d.trim().toLowerCase()).filter(Boolean);
const officialDomains = [...new Set([...stores.flatMap(domainsOf), ...sites.map(s => s.root_domain.toLowerCase())])];

// ---------------------------------------------------------------- 4. the three waves with transport evidence
function loadTransport(dir) {
  return [...new Set(fs.readdirSync(dir).map(name => name.slice(0, 4)))].sort().map(seq => {
    const request = readJson(`${dir}/${seq}-request.json`);
    const responseRef = `${dir}/${seq}-response.txt`;
    let response = null;
    if (fs.existsSync(responseRef)) { try { response = readJson(responseRef); } catch { response = null; } }
    return { request, response, responseRef, question: request.payload?.messages?.at(-1)?.content };
  });
}
const sonarCost = calls => round5(calls.reduce((sum, call) => sum + (call.response?.usage?.cost?.total_cost ?? 0), 0));

function auditWave(month, folder) {
  const base = `${OUT}/${folder}`;
  const results = readJsonl(`${base}/results.jsonl`);
  const statusByUrl = new Map(results.map(row => [row.input_url, row.measurement_status]));
  expect(`${month}: the 49 result rows are the 49 approved inputs`, [...statusByUrl.keys()].sort(), sites.map(s => s.url).sort());

  const primary = loadTransport(`${base}/ai-evidence/transport`);
  const sonar = primary.filter(call => call.request.provider === 'perplexity');
  const discovery = sonar.filter(call => queryIdByText.has(call.question));
  const runs = readCsv(`${base}/query-runs.csv`);
  const byResponseRef = new Map(primary.map(call => [call.responseRef, call]));
  const saved = runs.filter(row => row.transport_response);
  const brokenLinks = saved.filter(row => {
    const call = byResponseRef.get(row.transport_response);
    const choice = call?.response?.choices?.[0];
    return !choice || call.response.id !== row.provider_response_id || choice.finish_reason !== row.finish_reason
      || sha(choice.message.content) !== row.answer_sha256 || queryIdByText.get(call.question) !== row.query_id
      || statusByUrl.get(row.input_url) !== 'success';
  });
  expect(`${month}: every saved primary row links to its own response`, brokenLinks.length, 0);
  expect(`${month}: 147 unique primary positions`, [runs.length, new Set(runs.map(r => r.input_url + '|' + r.query_id)).size], [147, 147]);

  const supplementCalls = loadTransport(`${base}/completion-supplement/transport`);
  const supplementRows = readCsv(`${base}/completion-supplement/query-runs.csv`);
  const supplementByRef = new Map(supplementCalls.map(call => [call.responseRef, call]));
  const primaryPayload = new Map(discovery.map(call => [queryIdByText.get(call.question), JSON.stringify({ ...call.request.payload, max_tokens: 4096 })]));
  expect(`${month}: supplement requests equal the primary request except max_tokens`,
    supplementCalls.filter(call => JSON.stringify(call.request.payload) !== primaryPayload.get(queryIdByText.get(call.question))).length, 0);
  expect(`${month}: one request body per question in the primary batch`, new Set(discovery.map(call => JSON.stringify(call.request.payload))).size, 3);

  const answers = [];
  const ownSlotDisagreements = [];
  for (const row of supplementRows.filter(r => r.status === 'complete_answer')) {
    const call = supplementByRef.get(row.response_ref);
    const choice = call.response.choices[0];
    assert.equal(call.response.id, row.response_id);
    assert.equal(sha(choice.message.content), row.answer_sha256);
    const lines = prepare(choice.message.content);
    const answer = { month, basis: 'complete_answer_4096_tokens', input_url: row.input_url, store_id: row.store_id, query_id: row.query_id,
      lines, citations: call.response.citations ?? [], search_results: (call.response.search_results ?? []).map(item => item.url), response_ref: row.response_ref };
    const own = hitsIn(lines, termsByStore.get(row.store_id)).length > 0;
    if (own !== (row.brand_mentioned === 'true')) ownSlotDisagreements.push(`${row.store_id}/${row.query_id}`);
    answer.own_brand = own;
    const store = stores.find(s => s.store_id === row.store_id);
    answer.own_domain = [...answer.citations, ...answer.search_results].some(url => domainsOf(store).some(domain => onDomain(url, domain)));
    answers.push(answer);
  }
  expect(`${month}: this file's brand matcher agrees with the recorded automatic result on every own-site answer`, ownSlotDisagreements, []);

  const fetches = readJsonl(`${base}/site-evidence/fetch-events.jsonl`);
  const ledger = readCsv(`${base}/transport-ledger.csv`);
  const supplementLedger = readCsv(`${base}/completion-supplement/transport-ledger.csv`);
  const span = rows => [taipei(rows.map(r => r.requested_at).sort()[0]), taipei(rows.map(r => r.completed_at).sort().at(-1))];
  const summary = {
    month, observed_on_taipei: new Date(new Date(ledger[0].requested_at).getTime() + 8 * 3600e3).toISOString().slice(0, 10),
    site_status: tally(results, row => row.measurement_status),
    missing_reasons: tally(results.filter(row => row.measurement_status !== 'success'), row => row.error_stage),
    public_pages: { urls: fetches.length, saved_responses: fetches.filter(e => e.status === 'response_saved').length,
      http_2xx: fetches.filter(e => e.http_status >= 200 && e.http_status < 300).length, fetch_failures: fetches.filter(e => e.status !== 'response_saved').length },
    primary: { saved_answers: saved.length, finish_reason: tally(discovery, call => call.response?.choices?.[0]?.finish_reason ?? 'no_response'),
      max_tokens: [...new Set(discovery.map(call => call.request.payload.max_tokens))], window_taipei: span(ledger) },
    supplement: { complete_answers: answers.length, finish_reason: tally(supplementCalls, call => call.response?.choices?.[0]?.finish_reason ?? 'no_response'),
      max_tokens: [...new Set(supplementCalls.map(call => call.request.payload.max_tokens))], window_taipei: span(supplementLedger),
      own_brand_text_matches: answers.filter(a => a.own_brand).length, own_official_domain_matches: answers.filter(a => a.own_domain).length },
    requests: { primary_sonar: sonar.length, primary_authority: sonar.length - discovery.length, deepseek: primary.length - sonar.length,
      supplement_sonar: supplementCalls.length, total: primary.length + supplementCalls.length },
    returned_models: tally([...primary, ...supplementCalls], call => call.response?.model ?? 'no_response'),
    sonar_cost_usd_reported: round5(sonarCost(sonar) + sonarCost(supplementCalls)),
    responses_without_reported_cost: [...primary, ...supplementCalls].filter(call => call.response?.usage?.cost?.total_cost == null).length,
    results_jsonl_sha256: sha(fs.readFileSync(`${base}/results.jsonl`))
  };
  return { summary, answers, statusByUrl };
}

const waves = [auditWave('2026-10', 'xinyi-dining-h2-2026-wave1'), auditWave('2026-11', 'xinyi-dining-h2-2026-wave2'), auditWave('2026-12', 'xinyi-dining-h2-2026-wave3')];

// What each month's README states, compared with the recomputation above.
const stated = {
  '2026-10': { observed_on_taipei: '2026-10-15', site_status: { success: 23, failed: 10, unknown: 16 }, pages: [103, 87, 63, 16], primary: [69, 14, 55],
    complete: 69, brand: 3, requests: [92, 23, 69, 184], cost: 0.5585, windows: [['14:16:35', '14:31:28'], ['14:36:40', '14:38:36']] },
  '2026-11': { observed_on_taipei: '2026-11-10', site_status: { success: 22, failed: 11, unknown: 16 }, pages: [103, 91, 67, 12], primary: [66, 16, 50],
    complete: 66, brand: 5, requests: [88, 22, 66, 176], cost: 0.52094, windows: [['09:07:48', '09:23:38'], ['09:24:14', '09:26:09']] },
  '2026-12': { observed_on_taipei: '2026-12-04', site_status: { success: 24, failed: 9, unknown: 16 }, pages: [103, 90, 66, 13], primary: [72, 2, 70],
    complete: 72, brand: 6, requests: [96, 24, 72, 192], cost: 0.6048, windows: [['15:55:01', '16:07:48'], ['16:07:51', '16:09:45']] }
};
for (const { summary: s } of waves) {
  const claim = stated[s.month];
  expect(`${s.month}: README figures`, {
    observed_on_taipei: s.observed_on_taipei, site_status: s.site_status,
    pages: [s.public_pages.urls, s.public_pages.saved_responses, s.public_pages.http_2xx, s.public_pages.fetch_failures],
    primary: [s.primary.saved_answers, s.primary.finish_reason.stop ?? 0, s.primary.finish_reason.length ?? 0],
    complete: s.supplement.complete_answers, brand: s.supplement.own_brand_text_matches,
    requests: [s.requests.primary_sonar, s.requests.deepseek, s.requests.supplement_sonar, s.requests.total],
    cost: s.sonar_cost_usd_reported, windows: [s.primary.window_taipei, s.supplement.window_taipei]
  }, claim);
  expect(`${s.month}: primary batch capped at 260 tokens, supplement at 4,096, all supplement answers finished`,
    [s.primary.max_tokens, s.supplement.max_tokens, s.supplement.finish_reason], [[260], [4096], { stop: s.supplement.complete_answers }]);
  expect(`${s.month}: no answer cites the measured store's official domain`, s.supplement.own_official_domain_matches, 0);
  expect(`${s.month}: four Sonar requests and one DeepSeek request per measured site`,
    [s.requests.primary_sonar, s.requests.deepseek, s.requests.primary_authority], [s.site_status.success * 4, s.site_status.success, s.site_status.success]);
}

// ---------------------------------------------------------------- 5. September baseline (no transport evidence was saved)
const septemberBase = `${OUT}/xinyi-dining-h2-2026-wave0`;
const septemberResults = readJsonl(`${septemberBase}/results.jsonl`);
// September rows carry the final URL after redirects, so they are tied back to the approved input by store.
const septemberInputOf = row => sites.find(site => site.root_domain === row.domain)?.url ?? sites.find(site => storeIdsOfSite(site).includes(row.store_id)).url;
const septemberStatusByUrl = new Map(septemberResults.map(row => [septemberInputOf(row), row.measurement_status]));
expect('2026-09: the 49 result rows map onto the 49 approved inputs', [...septemberStatusByUrl.keys()].sort(), sites.map(s => s.url).sort());
const septemberRedirectedOffSite = septemberResults.filter(row => /suspendedpage|\/cgi-sys\//.test(row.url)).map(row => ({ input_url: septemberInputOf(row), measured_url: row.url,
  measurement_status: row.measurement_status, site_readiness_score: row.site_readiness_score }));
const septemberAnswers = [];
for (const name of fs.readdirSync(`${septemberBase}/raw`)) {
  const raw = readJson(`${septemberBase}/raw/${name}`);
  const row = septemberResults.find(r => r.url === raw.url);
  for (const item of raw.search_evidence.discovery) {
    septemberAnswers.push({ month: '2026-09', basis: 'saved_answer_finish_reason_unknown', input_url: septemberInputOf(row), store_id: row.store_id, query_id: item.queryId,
      lines: prepare(item.answer), citations: item.citations ?? [], search_results: (item.searchResults ?? []).map(s => s.url), response_ref: `${septemberBase}/raw/${name}` });
  }
}
const september = {
  month: '2026-09', observed_on_taipei: '2026-09-09', site_status: tally(septemberResults, row => row.measurement_status),
  missing_reasons: tally(septemberResults.filter(row => row.measurement_status !== 'success'), row => row.error_stage),
  saved_answers: septemberAnswers.length, usage_events: readJsonl(`${septemberBase}/api-usage-events.jsonl`).length,
  measured_on_a_hosting_suspension_page: septemberRedirectedOffSite,
  note: 'Request bodies, response ids and finish reasons were not saved in September; see ERRATA-2026-10-15.md.'
};
expect('2026-09: README and errata figures', [september.site_status, september.missing_reasons, september.saved_answers, september.usage_events],
  [{ success: 37, failed: 12 }, { crawl_quality: 5, url_dns: 3, translate_fetch: 4 }, 111, 337]);

// ---------------------------------------------------------------- 6. cross-month tables and the December gap recovery
const alignedDir = `${OUT}/xinyi-dining-h2-2026-waves0-3-aligned`;
const aligned = readCsv(`${alignedDir}/aligned-query-runs.csv`);
const matchedSites = readCsv(`${alignedDir}/matched-sites.csv`).filter(row => row.matched_complete_oct_dec === 'true').map(row => row.input_url).sort();
const completeSites = waves.map(wave => new Set(wave.answers.map(a => a.input_url)));
const commonSites = [...completeSites[0]].filter(url => completeSites[1].has(url) && completeSites[2].has(url)).sort();
const cross = {
  aligned_rows: aligned.length, aligned_rows_per_month: tally(aligned, row => row.month),
  common_sites_october_to_december: commonSites.length,
  own_brand_text_matches_in_common_sites: waves.map(wave => wave.answers.filter(a => commonSites.includes(a.input_url) && a.own_brand).length)
};
expect('aligned tables: 588 unique positions', [aligned.length, new Set(aligned.map(r => `${r.month}|${r.input_url}|${r.query_id}`)).size, cross.aligned_rows_per_month],
  [588, 588, { '2026-09': 147, '2026-10': 147, '2026-11': 147, '2026-12': 147 }]);
expect('aligned tables: same 22 common sites', matchedSites, commonSites);
expect('aligned tables: 2, 5 and 6 automatic brand matches in 66 answers', cross.own_brand_text_matches_in_common_sites, [2, 5, 6]);

const gapDir = `${OUT}/xinyi-dining-h2-2026-wave3-gap-recovery`;
const gapCalls = ['same-url', 'alternate-url', 'completion'].map(phase => fs.existsSync(`${gapDir}/${phase}/transport`) ? loadTransport(`${gapDir}/${phase}/transport`) : []);
const gapSlots = readCsv(`${gapDir}/december-with-recovery.csv`);
const gap = {
  sites_reviewed: readCsv(`${gapDir}/gap-sites.csv`).length, slot_status: tally(gapSlots, row => row.latest_status),
  requests: { primary_sonar: gapCalls.slice(0, 2).flat().filter(c => c.request.provider === 'perplexity').length,
    deepseek: gapCalls.slice(0, 2).flat().filter(c => c.request.provider === 'deepseek').length, supplement_sonar: gapCalls[2].length },
  sonar_cost_usd_reported: round5(gapCalls.flat().filter(c => c.request.provider === 'perplexity').reduce((sum, c) => sum + (c.response?.usage?.cost?.total_cost ?? 0), 0))
};
expect('December gap recovery: README figures', [gap.sites_reviewed, gap.slot_status, gap.requests, gap.sonar_cost_usd_reported],
  [25, { original_complete_answer: 72, alternate_input_recovery: 6, still_unknown: 69 }, { primary_sonar: 12, deepseek: 3, supplement_sonar: 6 }, 0.06526]);

// ---------------------------------------------------------------- 7. how many independent observations a month contains
// Every site is asked the same three questions, so one month's answers are repeats of three questions.
const months = [{ month: '2026-09', answers: septemberAnswers, statusByUrl: septemberStatusByUrl },
  ...waves.map(wave => ({ month: wave.summary.month, answers: wave.answers, statusByUrl: wave.statusByUrl }))];
const repeats = months.flatMap(({ month, answers }) => queries.map(query => {
  const set = answers.filter(a => a.query_id === query.id);
  return { month, query_id: query.id, answers: set.length,
    distinct_answer_texts: new Set(set.map(a => a.lines.map(l => l.line).join('\n'))).size,
    distinct_citation_lists: new Set(set.map(a => JSON.stringify([...a.citations].sort()))).size,
    cited_urls: new Set(set.flatMap(a => a.citations)).size };
}));
expect('every repeat of a question within one month received the same citation list', repeats.map(r => r.distinct_citation_lists), repeats.map(() => 1));

// ---------------------------------------------------------------- 8. store-level mentions across all 63 included stores
const siteUrlByStore = new Map(sites.flatMap(site => storeIdsOfSite(site).map(id => [id, site.url])));
const sharedTerms = store => stores.filter(other => other.store_id !== store.store_id && other.brand_id === store.brand_id).map(other => other.store_id);
const mentionRows = [];
const reviewRows = [];
const notesFile = `${AUDIT}/assistant-prereview-notes.json`;
const notes = fs.existsSync(notesFile) ? readJson(notesFile) : {};
for (const { month, answers, statusByUrl } of months) {
  for (const query of queries) {
    const set = answers.filter(a => a.query_id === query.id);
    for (const store of stores) {
      const terms = termsByStore.get(store.store_id);
      const mentioning = set.filter(a => hitsIn(a.lines, terms).length > 0);
      const siteUrl = siteUrlByStore.get(store.store_id) ?? null;
      const ownSite = siteUrl ? set.find(a => a.input_url === siteUrl && a.store_id === store.store_id) : null;
      const row = {
        month, answer_basis: set[0].basis, query_id: query.id, store_id: store.store_id, brand_id: store.brand_id,
        name: store.official_name_zh, branch: store.branch_name, answers: set.length, answers_mentioning: mentioning.length,
        share: Number((mentioning.length / set.length).toFixed(3)),
        matched_terms: [...new Set(mentioning.flatMap(a => matchedTerms(a.lines, terms)))].join('|'),
        official_domain_cited_in_answers: set.filter(a => [...a.citations, ...a.search_results].some(url => domainsOf(store).some(d => onDomain(url, d)))).length,
        site_input_status: siteUrl ? statusByUrl.get(siteUrl) : 'no_site_input',
        counted_in_site_based_tables: ownSite ? hitsIn(ownSite.lines, terms).length > 0 : null,
        stores_sharing_these_terms: sharedTerms(store).join('|')
      };
      mentionRows.push(row);
      if (!mentioning.length) continue;
      const lineCounts = new Map();
      for (const a of mentioning) for (const hit of hitsIn(a.lines, terms)) lineCounts.set(hit.line, (lineCounts.get(hit.line) ?? 0) + 1);
      const example = [...lineCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      reviewRows.push({
        month, query_id: query.id, store_id: store.store_id, roster_name: store.official_name_zh, roster_branch: store.branch_name,
        answers_mentioning: `${mentioning.length}/${set.length}`, example_line: example.slice(0, 220), example_response: mentioning[0].response_ref,
        assistant_note: notes[`${store.store_id}|${month}|${query.id}`] ?? notes[store.store_id] ?? '',
        human_review_status: 'pending', same_store_as_roster: '', is_a_recommendation: '', source_supports_the_line: '', reviewed_by: '', reviewed_at: ''
      });
    }
  }
}
const mostlyMentioned = months.map(({ month }) => ({ month,
  stores_in_most_answers_to_a_question: [...new Set(mentionRows.filter(r => r.month === month && r.share >= 0.5).map(r => r.store_id))].sort() }));
const hiddenBySiteDesign = mentionRows.filter(r => r.share >= 0.5 && r.site_input_status !== 'success').map(r => `${r.month} ${r.query_id} ${r.store_id} ${r.name} (${r.site_input_status})`);

// ---------------------------------------------------------------- 9. where the answers took their sources from
const sourceRows = months.flatMap(({ month, answers }) => queries.flatMap(query => {
  const set = answers.filter(a => a.query_id === query.id);
  const counts = new Map();
  for (const a of set) for (const url of new Set(a.citations)) counts.set(url, (counts.get(url) ?? 0) + 1);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([url, n]) => ({ month, query_id: query.id, host: hostOf(url), url,
    answers_citing: n, answers: set.length, cohort_official_domain: officialDomains.some(d => onDomain(url, d)) }));
}));
expect('no cited URL in any month is on an official domain of an included store', sourceRows.filter(r => r.cohort_official_domain).length, 0);

// ---------------------------------------------------------------- output
const report = {
  package: 'xinyi-dining-h2-2026', audited_on_taipei: '2026-12-05', mode: 'offline, no provider calls',
  sealed_evidence: { october, later_manifests_and_builders: existing.map(({ label, passed }) => ({ label, passed })) },
  inputs, september, october_to_december: waves.map(wave => wave.summary), cross_month: cross, december_gap_recovery: gap,
  repeated_questions: { finding: 'Within one month every repeat of a question received the same citation list, so a month holds three independent retrievals, not 66 to 72.', by_month_and_question: repeats },
  store_level: { included_stores: stores.length, stores_in_most_answers_to_a_question: mostlyMentioned,
    mentioned_in_most_answers_but_outside_the_site_based_tables: hiddenBySiteDesign,
    caveat: 'Automatic text matches on roster names and aliases. Branch identity, recommendation and source support are not reviewed.' },
  cited_sources: { distinct_urls: new Set(sourceRows.map(r => r.url)).size, distinct_hosts: new Set(sourceRows.map(r => r.host)).size, on_cohort_official_domains: 0 },
  problems
};
const artifacts = {
  'audit-results.json': JSON.stringify(report, null, 2) + '\n',
  'store-query-month-mentions.csv': toCsv(mentionRows),
  'mention-review-sheet.csv': toCsv(reviewRows),
  'cited-sources.csv': toCsv(sourceRows)
};
for (const [name, content] of Object.entries(artifacts)) {
  const target = path.join(here, name);
  if (write) fs.writeFileSync(target, content);
  else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) problems.push({ label: `${name} is out of date; rerun with --write`, actual: 'differs', expected: 'identical' });
}
console.log(JSON.stringify({ checks_failed: problems.length, october_manifest: october, verifiers: existing.map(e => `${e.passed ? 'pass' : 'FAIL'} ${e.label}`),
  months: [september.month, ...waves.map(w => w.summary.month)], review_rows: reviewRows.length, mention_rows: mentionRows.length, source_rows: sourceRows.length, problems }, null, 2));
process.exitCode = problems.length ? 1 : 0;
