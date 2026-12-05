import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  require, out, original, pilot, master, masterFile, queryFile, queries, gaps, budget, readJson, readJsonl,
  freeze, hash, checkSource, providerConfig, collectionDate, timezone, assertReviewedEntityCoverage, findEntityForUrl, requests
} from './context.mjs';

const batchScript = '.agents/skills/geo-whitepaper-research/scripts/run-ai-evidence-batch.mjs';
const { createResearchTransportRecorder } = require('../lib/transport-recorder.js');
const mode = process.argv[2];
assert(['same-url', 'alternate-url'].includes(mode), 'Choose same-url or alternate-url');
checkSource();
const retryDir = `${out}/same-url`;
const dir = `${out}/${mode}`;
const retries = mode === 'alternate-url' ? readJsonl(`${retryDir}/results.jsonl`) : [];
const priorAttempts = mode === 'alternate-url' ? requests(`${retryDir}/transport`) : [];
const sites = mode === 'same-url' ? gaps.filter(row => row.measurement_status === 'failed').map(row => ({
  original_url: row.input_url, measured_url: row.input_url, store_id: row.store_id
})) : readJson(`${out}/alternate-selection.json`);
assert.equal(new Set(sites.map(row => row.original_url)).size, sites.length);
assert.equal(new Set(sites.map(row => row.measured_url)).size, sites.length);
assert.equal(new Set(sites.map(row => new URL(row.measured_url).hostname.replace(/^www\./, ''))).size, sites.length);
if (mode === 'same-url') assert.equal(sites.length, 9);
for (const candidate of sites) {
  const gap = gaps.find(row => row.input_url === candidate.original_url);
  assert(gap, 'Outside the December gaps: ' + candidate.original_url);
  const entity = findEntityForUrl(master, candidate.measured_url);
  assertReviewedEntityCoverage([candidate.measured_url], master);
  assert.equal(entity.row.store_id, candidate.store_id);
  assert.equal(entity.row.include_status, 'included');
  if (gap.measurement_status === 'failed') {
    assert.equal(candidate.store_id, gap.store_id);
    assert(!retries.some(row => row.input_url === gap.input_url && row.measurement_status === 'success'));
  }
  if (mode === 'alternate-url') {
    assert(candidate.evidence_ref, 'Missing current page evidence');
    assert.notEqual(candidate.measured_url, candidate.original_url);
    if (gap.error_stage === 'entity_mapping_preflight') {
      assert.equal(entity.exactOwnedUrlMatch, true);
      assert.equal(findEntityForUrl(master, gap.input_url).candidateCount, 1, 'The original URL has multiple candidate entities');
    }
  }
}
const caps = {
  perplexity: Math.min(sites.length * 4, budget.perplexity - priorAttempts.filter(row => row.requested.provider === 'perplexity').length),
  deepseek: Math.min(sites.length, budget.deepseek - priorAttempts.filter(row => row.requested.provider === 'deepseek').length)
};
assert.equal(caps.perplexity, sites.length * 4);
assert.equal(caps.deepseek, sites.length);
fs.mkdirSync(dir, { recursive: true });
const subset = `${dir}/input.csv`;
const inputText = 'url\n' + sites.map(row => row.measured_url).join('\n') + '\n';
if (fs.existsSync(subset)) assert.equal(fs.readFileSync(subset, 'utf8'), inputText);
else fs.writeFileSync(subset, inputText, { flag: 'wx' });
const runId = `whitepaper-xinyi-wave3-${collectionDate}-recovery-${mode}`;
freeze(`${dir}/protocol.json`, {
  run_id: runId, timezone, collection_date: collectionDate,
  scope: mode,
  sites, caps, query_set_version: pilot.query_set_version, models: pilot.models,
  original_protocol: `${original}/protocol.json`,
  input_sha256: hash(inputText),
  runner_sha256: hash(fs.readFileSync(new URL(import.meta.url))),
  concurrency: 1, representative_pages: 3, delay_ms: 500
});
console.log(JSON.stringify({ mode, sites: sites.length, caps, collect: process.argv.includes('--collect') }));
if (!process.argv.includes('--collect') || !sites.length) process.exit(0);

const { p, d } = providerConfig();
const lock = `${dir}/runner.lock`;
fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
const nativeFetch = globalThis.fetch;
const discovery = new Map(queries.map(query => [query.text, pilot.discovery_request_sha256[query.id]]));
let drift;
try {
  const recorder = createResearchTransportRecorder({ dir: `${dir}/transport`, runId, caps, nativeFetch,
    endpoints: { perplexity: p.baseUrl + p.endpoint, deepseek: d.baseUrl + '/chat/completions' } });
  assert.equal(recorder.counts.perplexity + recorder.counts.deepseek, 0, 'Collection already attempted; inspect raw evidence');
  globalThis.fetch = (input, options) => {
    if (drift) throw drift;
    if (input === p.baseUrl + p.endpoint) {
      const payload = JSON.parse(options.body);
      const text = payload.messages.at(-1).content;
      const expected = discovery.get(text);
      if (expected ? hash(JSON.stringify(payload)) !== expected : !/^Verify the exact entity represented by website /.test(text)) {
        drift = new Error('Sonar request differs from the original Wave 3 protocol');
        throw drift;
      }
    }
    return recorder.fetch(input, options);
  };
  process.argv = [process.execPath, path.resolve(batchScript), '--input', subset, '--master', masterFile,
    '--query-set', queryFile, '--output-dir', dir, '--run-id', runId,
    '--max-perplexity-calls', String(caps.perplexity), '--max-deepseek-calls', String(caps.deepseek), '--concurrency', '1', '--delay-ms', '500'];
  await import(pathToFileURL(process.argv[1]).href);
  if (drift) throw drift;
} finally {
  globalThis.fetch = nativeFetch;
  fs.unlinkSync(lock);
}
