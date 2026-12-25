#!/usr/bin/env node
/* Weekly health check: old prices and rates, dead source links, the live site down.

     node tools/health.mjs                     # all three checks
     node tools/health.mjs ages                # only the dates (no network)
     node tools/health.mjs links site          # only those
     node tools/health.mjs --report out.md     # also write the findings as Markdown (the issue body)

   Exit 0: nothing broken. Exit 1: something needs attention. Exit 2: the check itself failed to run.
   A link counts as dead only on 404, 410 or a host that no longer resolves. Sites that refuse scripts (403, 429),
   time out or answer 5xx are listed as not verified and never raise the alarm on their own. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const load = f => JSON.parse(read(f));

export const SITE = 'https://destinjones.github.io/carfinder/';
/* days a date may age before it is reported. US car prices and rates are refreshed monthly and tax rules quarterly, so
   these allow one missed run; nothing refreshes the other markets' price lists on a schedule yet. */
export const LIMITS = { usCarPrices: 45, fx: 45, taxRules: 120, otherPrices: 180 };
const LINK_FILES = ['data/sources.json', 'data/states_us.json', 'data/states_in.json', 'data/us_tax.json', 'data/us_local.json', 'data/us_doc.json'];
const UA = 'Mozilla/5.0 (compatible; CarFinder-link-check)';

const days = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 86400000);

export function checkAges({ upkeep, sources }, today){
  const out = [];
  const add = (what, date, limit) => {
    const age = days(date, today);
    if (!(age <= limit)) out.push(Number.isNaN(age) ? `${what}: no readable date (${date})` : `${what} last checked ${date}, ${age} days ago (limit ${limit})`);
  };
  add('US car prices', upkeep.usCarPrices, LIMITS.usCarPrices);
  add('Exchange rates', sources.fx.date, LIMITS.fx);
  add('Tax and fee rules', upkeep.taxRules, LIMITS.taxRules);
  const names = { car: 'Car prices outside the US', moto: 'Motorcycle prices', boat: 'Boat prices', air: 'Aircraft prices' };
  for (const [vt, date] of Object.entries(sources.compiled)) add(names[vt] || vt, date, LIMITS.otherPrices);
  return out;
}

export function collectLinks(texts){
  const links = new Map();                                        // url -> files that cite it
  for (const [file, text] of Object.entries(texts)){
    for (const m of text.matchAll(/"(https?:\/\/[^"\s\\]+)"/g)){
      if (!links.has(m[1])) links.set(m[1], new Set());
      links.get(m[1]).add(file);
    }
  }
  return links;
}

export function classify(status, errorCode){
  if (status >= 200 && status < 400) return 'ok';
  if (status === 404 || status === 410 || errorCode === 'ENOTFOUND') return 'dead';
  return 'unverified';
}

async function probe(url){
  let status = 0, code = '';
  for (let attempt = 0; attempt < 2; attempt++){
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'user-agent': UA, accept: 'text/html,application/pdf,*/*' } });
      status = res.status; code = '';
      await res.body?.cancel();
    } catch (err) { status = 0; code = err.cause?.code || err.name; }
    if (classify(status, code) === 'ok') break;
  }
  return { url, status, code, result: classify(status, code) };
}

async function pool(items, size, fn){
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length){ const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}

async function checkLinks(){
  const links = collectLinks(Object.fromEntries(LINK_FILES.map(f => [f, read(f)])));
  const results = await pool([...links.keys()].sort(), 8, probe);
  return {
    total: results.length,
    dead: results.filter(r => r.result === 'dead').map(r => `${r.url} (${r.status || r.code}, cited in ${[...links.get(r.url)].join(', ')})`),
    unverified: results.filter(r => r.result === 'unverified').length,
  };
}

async function checkSite(){
  const out = [];
  const pages = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const results = await pool(pages, 4, probe);
  for (const r of results) if (r.result !== 'ok') out.push(`${r.url} answered ${r.status || r.code}`);
  try {
    const html = await (await fetch(SITE + 'carfinder.html', { signal: AbortSignal.timeout(30000), headers: { 'user-agent': UA } })).text();
    if (!html.includes('//<<core') || !html.trimEnd().endsWith('</html>')) out.push('The app page loads but is incomplete (no pricing core or no closing tag)');
  } catch (err) { out.push(`The app page could not be read (${err.cause?.code || err.name})`); }
  return out;
}

async function main(){
  const args = process.argv.slice(2);
  const at = args.indexOf('--report');
  const report = at >= 0 ? args.splice(at, 2)[1] : null;
  const run = args.length ? args : ['ages', 'links', 'site'];
  const today = new Date().toISOString().slice(0, 10);
  const sections = [], notes = [];
  if (run.includes('site')){
    const p = await checkSite();
    if (p.length) sections.push(['Site', p.length > 10 ? [...p.slice(0, 10), `and ${p.length - 10} more pages`] : p]);
  }
  if (run.includes('ages')){
    const p = checkAges({ upkeep: load('data/upkeep.json'), sources: load('data/sources.json') }, today);
    if (p.length) sections.push(['Old data', p]);
  }
  if (run.includes('links')){
    const r = await checkLinks();
    notes.push(`${r.total} source links checked, ${r.unverified} could not be verified (the site refused the script, timed out or erred).`);
    if (r.dead.length) sections.push(['Dead source links', r.dead]);
  }
  const body = sections.map(([h, items]) => `## ${h}\n\n${items.map(i => `- ${i}`).join('\n')}`).concat(notes).join('\n\n');
  const head = sections.length ? `Checked ${today}. Something needs attention.` : `Checked ${today}. Nothing broken.`;
  console.log(`${head}\n\n${body}`);
  if (report) fs.writeFileSync(report, `${head}\n\n${body}\n`);
  process.exitCode = sections.length ? 1 : 0;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(err => { console.error(err.stack); process.exit(2); });
