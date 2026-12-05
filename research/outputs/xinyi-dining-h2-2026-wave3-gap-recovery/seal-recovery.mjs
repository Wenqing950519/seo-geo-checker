import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { out, readJson, readJsonl, readCsv, hash, budget } from './context.mjs';

const stats = readJson(`${out}/summary.json`);
const sites = readCsv(`${out}/gap-sites.csv`);
const slots = readCsv(`${out}/december-with-recovery.csv`);
assert.equal(sites.length, 25);
assert.equal(new Set(sites.map(row => row.input_url)).size, 25);
assert.equal(slots.length, 147);
assert.equal(new Set(slots.map(row => row.input_url + '|' + row.query_id)).size, 147);
assert.equal(slots.filter(row => row.latest_status === 'original_complete_answer').length, stats.original_complete_answers);
assert.equal(slots.filter(row => row.latest_status === 'still_unknown').length, stats.remaining_unavailable_slots);
assert.equal(slots.filter(row => row.recovery_response).length, stats.recovery_complete_answers);
assert(stats.recovery_requests.primary_sonar <= budget.perplexity);
assert(stats.recovery_requests.deepseek <= budget.deepseek);
assert(stats.recovery_requests.complete_sonar <= budget.supplement);
const publicLedger = `${out}/public-evidence/fetch-events.jsonl`;
const publicStats = readJson(`${out}/public-evidence/summary.json`);
const publicRows = readJsonl(publicLedger);
assert.equal(hash(fs.readFileSync(publicLedger)), publicStats.ledger_sha256);
assert.equal(new Set(publicRows.map(row => row.input_url)).size, publicStats.targets);
for (const row of [...publicRows, ...readJsonl(`${out}/render-evidence/events.jsonl`)]) {
  if (row.raw_ref) assert.equal(hash(fs.readFileSync(row.raw_ref)), row.raw_sha256);
}

function collect(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? collect(target) : [path.relative(out, target).split(path.sep).join('/')];
  });
}
const files = collect(out).filter(name => name !== 'manifest.json').sort().map(name => {
  assert(!name.endsWith('.lock'), 'An active collection still owns ' + name);
  const bytes = fs.readFileSync(path.join(out, name));
  return { path: name, bytes: bytes.length, sha256: hash(bytes) };
});
const manifest = `${out}/manifest.json`;
if (process.argv.includes('--verify')) assert.deepEqual(files, readJson(manifest).files);
else fs.writeFileSync(manifest, JSON.stringify({ sealed_at: new Date().toISOString(), files }, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ verified_files: files.length, gap_sites: sites.length, slots: slots.length,
  recovered_answers: stats.recovery_complete_answers, remaining: stats.remaining_unavailable_slots }));
