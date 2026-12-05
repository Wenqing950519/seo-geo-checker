import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const base = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const root = path.resolve(base, '../../..');
const read = name => fs.readFileSync(path.join(base, name));
const json = name => JSON.parse(read(name));
const jsonl = name => read(name).toString('utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const collectFiles = (dir = base) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const target = path.join(dir, entry.name);
  return entry.isDirectory() ? collectFiles(target) : [path.relative(base, target).split(path.sep).join('/')];
});

const siteEvidence = json('site-evidence/summary.json');
const fetchEvents = jsonl('site-evidence/fetch-events.jsonl');
assert.equal(fetchEvents.length, siteEvidence.planned_urls);
assert.equal(new Set(fetchEvents.map(event => event.input_url)).size, 103);
assert.equal(sha(read('site-evidence/fetch-events.jsonl')), siteEvidence.events_file_sha256);
for (const event of fetchEvents.filter(event => event.status === 'response_saved')) {
  const bytes = fs.readFileSync(path.join(root, event.raw_ref));
  assert.equal(sha(bytes), event.raw_sha256);
  assert.equal(bytes.length, event.bytes);
}

if (!process.argv.includes('--site-only')) {
  const protocol = json('protocol.json').frozen;
  const primary = json('summary.json');
  const supplement = json('completion-supplement/summary.json');
  const results = jsonl('results.jsonl');
  assert.equal(results.length, 49);
  assert.equal(new Set(results.map(row => row.input_url)).size, 49);
  assert.equal(results.filter(row => row.error_stage === 'entity_mapping_preflight'
    && row.provider_calls === 0 && row.ai_trust_index === null).length, 16);
  assert.equal(sha(read('results.jsonl')), json('methodology.json').combined_results_file_sha256);
  assert.equal(Object.values(primary.quality_counts).reduce((a, b) => a + b, 0), 147);
  assert.equal(Object.values(supplement.status_counts).reduce((a, b) => a + b, 0), 147);
  assert.equal(supplement.actual_requests, supplement.attempted_slots);
  assert(supplement.actual_requests <= protocol.completion_supplement.max_perplexity_requests);
  for (const [provider, cap] of Object.entries(protocol.actual_http_request_caps_including_retries)) {
    assert((primary.api_transport.by_provider[provider] ?? 0) <= cap);
  }

  const names = collectFiles().filter(name => name !== 'manifest.json').sort();
  assert(!names.some(name => name.endsWith('runner.lock')), 'An active collector still owns this dataset');
  const files = names.map(name => {
    const bytes = read(name);
    return { path: name, bytes: bytes.length, sha256: sha(bytes) };
  });
  if (process.argv.includes('--verify')) {
    assert.deepEqual(files, json('manifest.json').files);
  } else {
    fs.writeFileSync(path.join(base, 'manifest.json'), JSON.stringify({
      sealed_at: new Date().toISOString(),
      wave: '2026-12-wave3',
      scope: 'All Wave 3 artifacts except this manifest. Hashes verify file integrity only.',
      files
    }, null, 2) + '\n', { flag: 'wx' });
  }
  console.log(JSON.stringify({ verified_files: files.length, cohort: results.length,
    primary_requests: primary.api_transport.actual_requests, supplement_requests: supplement.actual_requests }));
} else {
  console.log(JSON.stringify({ verified_urls: fetchEvents.length, responses: siteEvidence.saved_responses }));
}
