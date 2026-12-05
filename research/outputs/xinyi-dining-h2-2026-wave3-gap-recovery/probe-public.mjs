import assert from 'node:assert/strict';
import fs from 'node:fs';
import { require, out, original, gaps, master, readJsonl, writeJson, freeze, hash, collectionDate, timezone } from './context.mjs';

const { fetchPublicUrl } = require('../../packages/crawler/public-fetch.js');
const { extractMetadata, stripHtml } = require('../../packages/crawler/html-v2.js');
const { getRegistrableDomain } = require('../../packages/geo-core/evidence/brand-match.js');
const sources = [
  ['XY-005', 'https://www.hostshabu.com/hostshabumenu.html', 'restaurant'],
  ['XY-005', 'https://www.bellavita.com.tw/cht/store.php?d=95', 'landlord'],
  ['XY-016', 'https://www.dannycompany.com.tw/contact/', 'restaurant_group'],
  ['XY-001', 'https://www.dintaifung.com.tw/store.php', 'restaurant'],
  ['XY-018', 'https://www.dintaifung.com.tw/store.php', 'restaurant'],
  ['XY-029', 'https://www.chunshuitang.com.tw/location/taiwan/', 'restaurant'],
  ['XY-043', 'https://www.chunshuitang.com.tw/location/taiwan/', 'restaurant'],
  ['XY-035', 'https://www.breeze.com.tw/zh_tw/stores/5078', 'landlord'],
  ['XY-039', 'https://www.paradisegp.com/cn/locate-us/?sl-category=46', 'restaurant_group'],
  ['XY-026', 'https://www.shinyeh.com.tw/MyLinks/ReservationsLinkList/?embed=1&view=text', 'restaurant'],
  ['XY-041', 'https://www.shinyeh.com.tw/MyLinks/ReservationsLinkList/?embed=1&view=text', 'restaurant'],
  ['XY-051', 'https://www.breeze.com.tw/stores/804', 'landlord'],
  ['XY-053', 'https://www.elite-concepts.com/zh-hk/our-concepts/taipei/ye-shanghai/', 'restaurant_group'],
  ['XY-055', 'https://rsv.skm.com.tw/groups/skm-xinyi/companies/-KsqdgucSUzcmpa7IFO4/restaurants/-Ksqdgvm0f83hvgmwRCR/takeout', 'landlord'],
  ['XY-058', 'https://tsujihan.kingoshou.com/', 'restaurant_group'],
  ['XY-065', 'https://www.vscinemas.com.tw/mall/detail.aspx?A=142', 'landlord'],
  ['XY-067', 'https://page.line.me/976laloy', 'restaurant'],
  ['XY-027', 'https://page.line.me/ord2456o', 'restaurant']
];
const originalHttp = readJsonl(`${original}/site-evidence/fetch-events.jsonl`);
const targets = new Map();
const relations = [];
function add(url, root, entity, role) {
  const key = new URL(url).href;
  if (!targets.has(key)) targets.set(key, []);
  targets.get(key).push({ original_url: root, store_id: entity, role });
}
for (const gap of gaps) {
  const root = gap.input_url;
  const domain = getRegistrableDomain(new URL(root).hostname);
  const entities = [...new Map((master.byDomain.get(domain) ?? []).map(row => [row.store_id, row])).values()]
    .filter(row => row.include_status === 'included' && (!gap.store_id || row.store_id === gap.store_id));
  const originalPage = originalHttp.find(row => row.input_url === root && row.roles.includes('approved_root_input'));
  relations.push({ original_url: root, original_stage: gap.error_stage, original_http: originalPage?.http_status ?? null,
    original_final_url: originalPage?.final_url ?? null, original_error_code: originalPage?.error_code ?? null,
    candidates: entities.map(row => ({ store_id: row.store_id, name: row.official_name_zh, branch: row.branch_name, approved_urls: row.owned_urls })) });
  for (const entity of entities) {
    for (const url of entity.owned_urls) add(url, root, entity.store_id, 'reviewed_url');
    for (const [, url, role] of sources.filter(([id]) => id === entity.store_id)) add(url, root, entity.store_id, role);
  }
  if (gap.measurement_status === 'failed') add(root, root, gap.store_id, 'original_input');
}
assert.equal(relations.filter(row => row.original_stage === 'entity_mapping_preflight').length, 16);
assert(relations.every(row => row.candidates.length > 0));
assert(targets.size <= 65);
const dir = `${out}/public-evidence`;
fs.mkdirSync(`${dir}/raw`, { recursive: true });
writeJson(`${dir}/gap-scope.json`, relations);
freeze(`${dir}/protocol.json`, {
  date: collectionDate, timezone, paid_api_calls: 0, browser_or_proxy: false, concurrency: 3,
  timeout_ms: 18000, maximum_bytes: 2097152,
  targets: [...targets].map(([url, matches]) => ({ url, matches }))
});
console.log(JSON.stringify({ source_gaps: relations.length, public_urls: targets.size, paid_calls: 0 }));
if (!process.argv.includes('--collect')) process.exit(0);
assert.equal(new Date().toLocaleDateString('en-CA', { timeZone: timezone }), collectionDate);

const ledger = `${dir}/fetch-events.jsonl`;
const seen = fs.existsSync(ledger) ? new Set(readJsonl(ledger).map(row => row.input_url)) : new Set();
const pending = [...targets].filter(([url]) => !seen.has(url));
let next = 0;
async function worker() {
  while (next < pending.length) {
    const [url, matches] = pending[next++];
    const startedAt = new Date().toISOString();
    let capture;
    try {
      const response = await fetchPublicUrl(url, {
        signal: AbortSignal.timeout(18000), maxBytes: 2097152,
        headers: { 'User-Agent': 'GeoCheck-Research/1.0 (public website evidence)', Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' }
      });
      const body = Buffer.from(await response.arrayBuffer());
      const rawRef = `${dir}/raw/${hash(url).slice(0, 24)}.bin`;
      fs.writeFileSync(rawRef, body, { flag: 'wx' });
      const html = (response.headers.get('content-type') ?? '').includes('html') ? body.toString('utf8') : '';
      const metadata = extractMetadata(html);
      const text = stripHtml(html);
      capture = { final_url: response.url, http_status: response.status, raw_ref: rawRef, raw_sha256: hash(body),
        bytes: body.length, metadata, text_length: text.length, text_excerpt: text.slice(0, 12000) };
    } catch (error) {
      capture = { error: String(error.message).slice(0, 260), error_code: error.code ?? error.cause?.code ?? null };
    }
    fs.appendFileSync(ledger, JSON.stringify({ input_url: url, matches, started_at: startedAt, finished_at: new Date().toISOString(), ...capture }) + '\n');
  }
}
await Promise.all([worker(), worker(), worker()]);
const events = readJsonl(ledger);
assert.equal(new Set(events.map(row => row.input_url)).size, targets.size);
const summary = { targets: targets.size, saved_responses: events.filter(row => row.http_status).length,
  http_2xx: events.filter(row => row.http_status >= 200 && row.http_status < 300).length, transport_failures: events.filter(row => row.error).length,
  ledger_sha256: hash(fs.readFileSync(ledger)), paid_api_calls: 0 };
writeJson(`${dir}/summary.json`, summary);
console.log(JSON.stringify(summary));
