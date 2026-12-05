import assert from 'node:assert/strict';
import fs from 'node:fs';
import { require, out, freeze, hash, collectionDate, timezone } from './context.mjs';

const { fetchHomepageWithBrowser } = require('../../packages/crawler/browser-fetch-v2.js');
const { createHomepageFromHtml } = require('../../packages/crawler/html-v2.js');
const targets = [
  ['XY-060', 'https://www.orangeshabu.com/'],
  ['XY-060', 'https://orangeshabu.com/zh-TW/store/store_A9'],
  ['XY-027', 'https://www.meatlove.tw/'],
  ['XY-027', 'https://meatlove.tw/'],
  ['XY-044', 'https://www.thaitown.com.tw/store/1'],
  ['XY-017', 'https://www.haidilao.com/tw/'],
  ['XY-008', 'https://www.humblehousehotels.com/zh-tw/websev?cat=restaurant&id=1'],
  ['XY-067', 'https://jkstudio.tw/french']
];
const dir = `${out}/render-evidence`;
fs.mkdirSync(`${dir}/raw`, { recursive: true });
freeze(`${dir}/protocol.json`, {
  date: collectionDate, timezone, mode: 'GeoCheck public-page renderer using locally installed Edge',
  targets, paid_calls: 0, browser_setup_sha256: hash(fs.readFileSync(new URL('./local-browser.cjs', import.meta.url)))
});
if (!process.argv.includes('--collect')) {
  console.log(JSON.stringify({ browser_urls: targets.length, paid_calls: 0 }));
  process.exit(0);
}
const browser = await require('playwright').chromium.launch({ headless: true });
const version = browser.version();
await browser.close();
assert.equal(new Date().toLocaleDateString('en-CA', { timeZone: timezone }), collectionDate);
let next = 0;
async function worker() {
  while (next < targets.length) {
    const [storeId, url] = targets[next++];
    const startedAt = new Date().toISOString();
    let capture;
    try {
      const result = await fetchHomepageWithBrowser(url);
      const ref = `${dir}/raw/${hash(url).slice(0, 24)}.html`;
      fs.writeFileSync(ref, result.html, { flag: 'wx' });
      capture = { final_url: result.finalUrl, http_status: result.statusCode, raw_ref: ref, raw_sha256: hash(result.html),
        body_length: result.browserDiagnostics.bodyTextLength, title: result.browserDiagnostics.title };
      try {
        const homepage = createHomepageFromHtml(result.html, result.finalUrl, { fetchMethod: 'browser' });
        Object.assign(capture, { crawl_quality: homepage.crawlQuality, text_excerpt: homepage.text.slice(0, 15000) });
      } catch (error) {
        Object.assign(capture, { crawl_quality: error.details?.crawlQuality ?? null, content_error: error.message });
      }
    } catch (error) {
      capture = { error_stage: error.stage ?? null, error: String(error.message).slice(0, 400) };
    }
    fs.appendFileSync(`${dir}/events.jsonl`, JSON.stringify({ store_id: storeId, input_url: url, browser_version: version,
      started_at: startedAt, finished_at: new Date().toISOString(), ...capture }) + '\n');
    console.log(JSON.stringify({ store_id: storeId, status: capture.http_status, chars: capture.body_length, error: capture.error ?? capture.content_error }));
  }
}
await Promise.all([worker(), worker()]);
