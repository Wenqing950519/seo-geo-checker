import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
process.chdir(root);
const require = createRequire(path.join(root, 'research/work/runner.mjs'));
const { loadEntityMaster, assertReviewedEntityCoverage, findEntityForUrl } = require('../lib/entity-master.js');
const { createResearchTransportRecorder } = require('../lib/transport-recorder.js');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file));
const original = 'research/outputs/xinyi-dining-h2-2026-wave2';
const out = 'research/outputs/xinyi-dining-h2-2026-waves0-2-aligned/november-retry';
const originalProtocol = readJson(`${original}/protocol.json`).frozen;
const batchScript = '.agents/skills/geo-whitepaper-research/scripts/run-ai-evidence-batch.mjs';
const inputs = 'research/inputs/xinyi-restaurants-h2-2026';
const master = `${inputs}/xinyi-70.entity_master.reviewed.csv`;
const querySet = `${inputs}/query-set.xinyi-dining-h2-2026.approved.json`;
const input = 'https://www.orangeshabu.com/';
const results = wave => fs.readFileSync(`research/outputs/xinyi-dining-h2-2026-wave${wave}/results.jsonl`, 'utf8')
  .trim().split(/\r?\n/).map(JSON.parse);
assert.equal(results(0).find(row => row.store_id === 'XY-060').measurement_status, 'success');
assert.equal(results(1).find(row => row.input_url === input).measurement_status, 'success');
assert.equal(results(2).find(row => row.input_url === input).error_stage, 'crawl_quality');
const entityMaster = loadEntityMaster(master);
assertReviewedEntityCoverage([input], entityMaster);
assert.equal(findEntityForUrl(entityMaster, input).row.store_id, 'XY-060');
for (const file of originalProtocol.source_files) {
  assert.equal(sha(fs.readFileSync(file.path)), file.sha256, `Source drift: ${file.path}`);
}

const runId = 'whitepaper-xinyi-wave2-2026-11-10-retry-xy060';
const caps = { perplexity: 4, deepseek: 1 };
const scope = { run_id: runId, input_url: input, store_id: 'XY-060', original_protocol: `${original}/protocol.json`,
  timezone: 'Asia/Taipei', collection_date: '2026-11-10', purpose: 'One same-day retry of the existing input and protocol, separately preserved',
  caps, models: originalProtocol.models, queries: originalProtocol.query_set_version };
const planFile = `${out}/protocol.json`;
if (fs.existsSync(planFile)) assert.deepEqual(readJson(planFile).frozen, scope);
else fs.writeFileSync(planFile, JSON.stringify({ frozen_at: new Date().toISOString(), frozen: scope }, null, 2) + '\n');
const subset = `${out}/input.csv`;
fs.writeFileSync(subset, `url\n${input}\n`);
if (!process.argv.includes('--collect')) {
  console.log(JSON.stringify(scope));
  process.exit(0);
}

assert.equal(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }), scope.collection_date);
require('../../packages/shared/env.js').loadEnvFiles();
const p = require('../../packages/ai-providers/perplexity.js').getPerplexityConfig();
const d = require('../../packages/ai-providers/deepseek.js').getDeepSeekConfig();
assert.equal(p.model, originalProtocol.models.perplexity);
assert.equal(d.model, originalProtocol.models.deepseek);
assert.equal(d.modelRelease, originalProtocol.models.deepseek_configured_release);
assert.equal(d.thinkingEnabled, false);
assert.equal(p.baseUrl + p.endpoint, 'https://api.perplexity.ai/chat/completions');
assert.equal(d.baseUrl, 'https://api.deepseek.com');

const lock = `${out}/runner.lock`;
fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
const nativeFetch = globalThis.fetch;
try {
  const recorder = createResearchTransportRecorder({ dir: `${out}/transport`, runId, caps, nativeFetch,
    endpoints: { perplexity: p.baseUrl + p.endpoint, deepseek: d.baseUrl + '/chat/completions' } });
  assert.equal(recorder.counts.perplexity + recorder.counts.deepseek, 0, 'Retry already attempted');
  globalThis.fetch = recorder.fetch;
  process.argv = [process.execPath, path.resolve(batchScript), '--input', subset, '--master', master, '--query-set', querySet,
    '--output-dir', out, '--run-id', runId, '--max-perplexity-calls', '4', '--max-deepseek-calls', '1', '--concurrency', '1', '--delay-ms', '500'];
  await import(pathToFileURL(process.argv[1]).href);
} finally {
  globalThis.fetch = nativeFetch;
  fs.unlinkSync(lock);
}
