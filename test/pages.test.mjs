// The generated pages (tax/<state>/, trade-in-credit/<state>/, their hubs, data/, sitemap.xml) answer their question up front,
// carry valid JSON-LD and a canonical URL, cite their sources, and never print a broken value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const states = Object.keys(JSON.parse(read('data/states_us.json'))).filter(k => k !== 'US');
const dirs = d => fs.readdirSync(path.join(ROOT, d), {withFileTypes: true}).filter(e => e.isDirectory()).map(e => e.name);

test('a tax page and a trade-in page for every state and DC, each answering in its first paragraph', () => {
  for (const d of ['tax', 'trade-in-credit']) {
    const subs = dirs(d); assert.equal(subs.length, states.length, `${d}/ has one page per state`);
    for (const s of subs) {
      const f = `${d}/${s}/index.html`, h = read(f);
      const answer = (h.match(/<p class="answer">([\s\S]*?)<\/p>/) || [])[1];
      assert.ok(answer, `${f}: an answer paragraph`);
      const words = answer.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean);
      assert.ok(words.length >= 12 && words.length <= 130, `${f}: answer is ${words.length} words`);
      if (d === 'tax') assert.match(answer, /\d+(\.\d+)?%|no state sales tax/, `${f}: the answer names the rate`);
      else assert.match(answer, /<b>(Yes|No|Yes, up to a cap)\.<\/b>|nothing to credit/, `${f}: the answer starts with the verdict`);
      assert.ok(!/undefined|NaN|\[object/.test(h), `${f}: no broken values`);
      assert.match(h, new RegExp(`<link rel="canonical" href="https://destinjones\\.github\\.io/carfinder/${d}/${s}/">`), `${f}: canonical`);
      const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
      assert.ok(ld.some(o => o['@type'] === 'BreadcrumbList') && ld.some(o => o['@type'] === 'FAQPage'), `${f}: breadcrumb and FAQ JSON-LD`);
      assert.match(h, /target="_blank" rel="noopener">[^<]+<\/a><\/li>|<h2>Source<\/h2><p><a /, `${f}: cites a source`);
    }
  }
});

test('the hubs, the dataset page and the sitemap list everything', () => {
  const sm = read('sitemap.xml');
  for (const d of ['tax', 'trade-in-credit']) for (const s of dirs(d)) assert.ok(sm.includes(`/carfinder/${d}/${s}/</loc>`), `sitemap has ${d}/${s}/`);
  assert.equal(new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])).size, [...sm.matchAll(/<loc>/g)].length, 'no duplicate URLs');
  for (const s of dirs('tax')) assert.ok(read('tax/index.html').includes(`href="${s}/"`), `tax hub links ${s}`);
  const data = read('data/index.html');
  const ds = [...data.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(o => o['@type'] === 'Dataset');
  assert.ok(ds && /zenodo/.test(ds.identifier) && ds.distribution.length > 40, 'Dataset JSON-LD with the DOI and every file');
  for (const d of ds.distribution) assert.ok(fs.existsSync(path.join(ROOT, 'data', d.contentUrl.split('/data/')[1])), `${d.contentUrl} exists`);
});

/* the RAV4 receipt on a state page: {tax, fees, feeRow, total, high} */
function receipt(slug) {
  const h = read(`tax/${slug}/index.html`), r = h.slice(h.indexOf('<div class="receipt">')).split('</dl>')[0];
  const rows = [...r.matchAll(/<dt>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map(m => [m[1], m[2]]);
  const [, [, tax], [feeRow, fees], , [, total]] = rows;
  return {tax: tax.split(' – ')[0], fees, feeRow, total: total.split(' – ')[0], high: total.split(' – ')[1]};
}

test('the home page shows the same RAV4 figures as the state pages', () => {
  const home = read('index.html');
  const switches = [...home.matchAll(/<button type="button" data-st="[A-Z]{2}"([^>]*)>/g)].map(m => Object.fromEntries([...m[1].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]])));
  assert.equal(switches.length, 5);
  for (const d of switches) {
    const r = receipt(d.s);
    assert.deepEqual([d.tax, d.doc, d.total, d.high], [r.tax, r.fees, r.total, r.high], `the sticker's ${d.n} figures`);
  }
  const shown = k => home.match(new RegExp(`data-k="${k}"[^>]*>([^<]*)<`))[1], tx = switches[0];
  for (const k of ['taxl', 'tax', 'doc', 'total', 'high', 'trade']) assert.equal(shown(k), tx[k], `the sticker opens on Texas: ${k}`);
  const rows = [...home.matchAll(/<tr><td><a href="tax\/([a-z-]+)\/">[^<]+<\/a><\/td>.*?<td class="num">([^<]+)<\/td><td class="num total">([^<]+)<\/td><\/tr>/g)];
  assert.equal(rows.length, 8);
  for (const [, slug, fees, total] of rows) { const r = receipt(slug); assert.deepEqual([fees, total], [r.fees, r.total], `the table's ${slug} row`); }
  const n = rows.map(r => Number(r[3].replace(/[$,]/g, '')));
  assert.deepEqual(n, [...n].sort((a, b) => a - b), 'cheapest state first');
  const tiles = [...home.matchAll(/<a class="q[0-6]"[^>]*href="tax\/([a-z-]+)\/"[^>]*><b>([A-Z]{2})<\/b><span>([^<]+)<\/span>/g)];
  assert.equal(tiles.length, 51, 'a tile for every state and DC');
  for (const [, slug, code, total] of tiles) assert.equal(total, receipt(slug).total, `the map's ${code} tile`);
  const all = tiles.map(t => Number(t[3].replace(/[$,]/g, '')));
  assert.ok(home.replace(/<!--.*?-->/g, '').includes(`$${(Math.max(...all) - Math.min(...all)).toLocaleString('en-US')} apart`), 'the heading gives the difference');
});

test('a state page says whether its dealer fee is a legal limit or an estimate, and cites it', () => {
  const doc = JSON.parse(read('data/us_doc.json')), names = JSON.parse(read('data/states_us.json'));
  for (const code of states) {
    const slug = names[code][0].toLowerCase().replace(/ /g, '-'), h = read(`tax/${slug}/index.html`), row = receipt(slug).feeRow;
    const L = doc.states[code], R = doc.rules[code] || {}, only = L || R.ask || R.typ;
    assert.equal(row, only ? 'Dealer doc fee (typical)' : 'Dealer fees (estimate)', slug);
    assert.equal(/, capped by law\)/.test(h), !!L, `${slug}: capped by law`);
    assert.ok(h.includes(`href="${(L || (R.src ? R : doc.typical)).src[0].replace(/&/g, '&amp;')}"`), `${slug}: cites the limit, the rule or the estimate`);
    if (!only) assert.ok(/caredge\.com/.test(h) && !/typical dealer doc fee/i.test(h), `${slug}: an estimate, cited, not called a doc fee`);
  }
});
