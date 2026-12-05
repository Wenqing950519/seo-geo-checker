import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
process.chdir(root);
export const require = createRequire(path.join(root, 'research/work/runner.mjs'));
const { loadEntityMaster, assertReviewedEntityCoverage, findEntityForUrl, parseCsvLine } = require('../lib/entity-master.js');
export { assertReviewedEntityCoverage, findEntityForUrl };
export const out = 'research/outputs/xinyi-dining-h2-2026-wave3-gap-recovery';
export const original = 'research/outputs/xinyi-dining-h2-2026-wave3';
const inputs = 'research/inputs/xinyi-restaurants-h2-2026';
export const masterFile = `${inputs}/xinyi-70.entity_master.reviewed.csv`;
export const queryFile = `${inputs}/query-set.xinyi-dining-h2-2026.approved.json`;
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const readJsonl = file => fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
export function readCsv(file) {
  const [columns, ...rows] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(parseCsvLine);
  return rows.map(row => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
}
export const hash = value => crypto.createHash('sha256').update(value).digest('hex');
export const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
export function freeze(file, scope) {
  if (fs.existsSync(file)) assert.deepEqual(readJson(file).frozen, scope, file + ' changed since freeze');
  else fs.writeFileSync(file, JSON.stringify({ frozen_at: new Date().toISOString(), frozen: scope }, null, 2) + '\n', { flag: 'wx' });
}
export function writeCsv(file, rows) {
  const columns = Object.keys(rows[0]);
  const quote = value => {
    const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  fs.writeFileSync(file, [columns.join(','), ...rows.map(row => columns.map(column => quote(row[column])).join(','))].join('\n') + '\n');
}
export const collectionDate = '2026-12-04';
export const timezone = 'Asia/Taipei';
export const pilot = readJson(`${original}/protocol.json`).frozen;
export const originalMethod = readJson(`${original}/methodology.json`);
export const master = loadEntityMaster(masterFile);
export const queries = readJson(queryFile).queries;
export const originalSites = readJsonl(`${original}/results.jsonl`);
export const originalQueries = readCsv(`${original}/query-runs.csv`);
export const gaps = originalSites.filter(row => row.measurement_status !== 'success');
export const previousPrimary = readJson(`${original}/summary.json`).api_transport.by_provider;
export const previousSupplement = readJson(`${original}/completion-supplement/summary.json`).actual_requests;
export const budget = {
  perplexity: pilot.actual_http_request_caps_including_retries.perplexity - previousPrimary.perplexity,
  deepseek: pilot.actual_http_request_caps_including_retries.deepseek - previousPrimary.deepseek,
  supplement: pilot.completion_supplement.max_perplexity_requests - previousSupplement
};
assert.equal(collectionDate, pilot.collection_date);
assert.equal(gaps.length, 25);
assert.equal(originalQueries.filter(row => row.completion_quality.startsWith('unknown')).length, 75);
assert.equal(hash(fs.readFileSync(`${original}/results.jsonl`)), originalMethod.combined_results_file_sha256);
export function checkSource() {
  for (const file of pilot.source_files) {
    assert.equal(hash(fs.readFileSync(file.path)), file.sha256, 'Wave 3 source changed: ' + file.path);
  }
  assert.equal(new Date().toLocaleDateString('en-CA', { timeZone: timezone }), collectionDate);
}
export function providerConfig() {
  require('../../packages/shared/env.js').loadEnvFiles();
  const p = require('../../packages/ai-providers/perplexity.js').getPerplexityConfig();
  const d = require('../../packages/ai-providers/deepseek.js').getDeepSeekConfig();
  assert.equal(p.model, pilot.models.perplexity);
  assert.equal(d.model, pilot.models.deepseek);
  assert.equal(d.modelRelease, pilot.models.deepseek_configured_release);
  assert.equal(d.thinkingEnabled, false);
  assert.equal(p.baseUrl + p.endpoint, 'https://api.perplexity.ai/chat/completions');
  assert.equal(d.baseUrl, 'https://api.deepseek.com');
  return { p, d };
}
export function requests(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => /^\d+-request\.json$/.test(name)).sort().map(name => {
    const prefix = name.replace('-request.json', '');
    const requested = readJson(`${dir}/${name}`);
    const terminal = readJson(`${dir}/${prefix}-result.json`);
    const responseRef = terminal.response_file ? `${dir}/${terminal.response_file}` : null;
    let response = null;
    if (responseRef) {
      try { response = readJson(responseRef); } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    return { requested, terminal, response, responseRef, requestRef: `${dir}/${name}` };
  });
}
