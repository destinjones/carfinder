#!/usr/bin/env node
/* Write the public dataset (the folder that goes to Kaggle and Hugging Face) from data/*.json.

     node tools/dataset.mjs [outDir]                          # default dist/dataset
     KAGGLE_DATASET=user/slug node tools/dataset.mjs [outDir] # also writes dataset-metadata.json for Kaggle

   One CSV per vertical with named columns, the US tax tables as CSV, the other rule files as JSON, a dataset card and
   the licence. Photos are left out on purpose: the repository only links to Wikimedia Commons, under each file's own
   licence, so there is nothing here for us to redistribute under MIT. No dependencies, no network. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Q = require('../src/quality.js');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));

const CURRENCY = {US:'USD', IN:'INR', CN:'CNY', UK:'GBP', AU:'AUD', MX:'MXN', ES:'EUR', TH:'THB', RU:'RUB', BR:'BRL', CA:'CAD'};
const SITE = 'https://destinjones.github.io/carfinder/';
const REPO = 'https://github.com/destinjones/carfinder';

/* row schemas, in the order documented in docs/DATA.md */
const fields = s => s.split(' ');
const US_CAR = fields('make model model_year body size class fuel price_min price_max destination_charge mpg_city mpg_hwy mpg_combined electric_range_mi mpge hp seats drivetrain market_heat note is_estimate');
const IN_CAR = fields('make model body size class fuels fuel price_min price_max gst_pct kmpl electric_range_km battery_kwh hp seats drivetrain market_heat note is_estimate is_new');
const G_CAR = fields('make model body size class fuels fuel price_min price_max co2_g_km l_per_100km electric_range_km battery_kwh hp seats drivetrain market_heat note is_estimate is_new');
const MOTO = fields('make model body size class fuels fuel price_min price_max engine_cc l_per_100km electric_range_km battery_kwh hp seats transmission market_heat note is_estimate is_new freight_charge');
const BOAT = fields('make model body size class fuels fuel price_min price_max length_ft fuel_burn_gph electric_range_km battery_kwh hp seats propulsion market_heat note is_estimate is_new freight_charge');
const AIR = fields('make model body size class fuels fuel price_min price_max cruise_ktas fuel_burn_gph range_km battery_kwh hp_or_lbf_thrust seats engines market_heat note is_estimate is_new delivery_charge');

const FILES = {
  cars:        {vt:'car',  stem:'cars', schema:cc => cc === 'US' ? US_CAR : cc === 'IN' ? IN_CAR : G_CAR},
  motorcycles: {vt:'moto', stem:'moto', schema:() => MOTO},
  boats:       {vt:'boat', stem:'boat', schema:() => BOAT},
  aircraft:    {vt:'air',  stem:'air',  schema:() => AIR}
};

export const csvCell = v => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (cols, rows) => [cols.join(',')].concat(rows.map(r => cols.map(c => csvCell(r[c])).join(','))).join('\n') + '\n';

export function vehicleTable(name){
  const {vt, stem, schema} = FILES[name];
  const sources = json('data/sources.json');
  const cols = ['country', 'currency'], rows = [];
  for (const cc of Q.CCS){
    const f = `data/${stem}_${cc.toLowerCase()}.json`;
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    const names = schema(cc);
    for (const c of names) if (!cols.includes(c)) cols.push(c);
    for (const raw of json(f)){
      if (raw.length !== names.length) throw new Error(`${f}: ${raw[0]} ${raw[1]} has ${raw.length} fields, expected ${names.length}`);
      const row = {country:cc, currency:CURRENCY[cc]};
      names.forEach((c, i) => { row[c] = raw[i]; });
      if (vt === 'car' && cc === 'IN') for (const k of ['price_min', 'price_max']) row[k] = Math.round(row[k] * 100000);   // lakh -> rupees
      row.price_status = Q.statusOf(vt, cc, row.is_estimate, null);
      row.dataset_compiled = sources.compiled[vt];
      rows.push(row);
    }
  }
  cols.push('price_status', 'dataset_compiled');
  return {cols, rows};
}

function stateTable(){
  const st = json('data/states_us.json'), tax = json('data/us_tax.json'), doc = json('data/us_doc.json');
  const cols = fields('code name sales_tax_pct typical_dealer_fees dealer_fees_cover dealer_fees_source_url doc_fee_limit doc_fee_rule doc_fee_rule_source_name doc_fee_rule_source_url note rate_source_name rate_source_url tax_name trade_in_rule trade_in_cap trade_in_reason trade_in_source_name trade_in_source_url rules_as_of');
  const RULE = {full:'taxed on price less trade-in', none:'taxed on full price', notax:'no tax to reduce'};
  const rows = Object.entries(st).map(([code, r]) => {
    const t = tax.states[code] || {};
    const capped = typeof t.trade === 'number';
    const limit = doc.states[code], rule = limit || doc.rules[code] || {};
    const docOnly = limit || rule.ask || rule.typ;      // as in usState(): the figure is the doc fee alone, elsewhere every fee the dealer keeps
    const own = limit ? limit.cap - r[2] < 1 : docOnly || code === 'DC';      // the figure comes from the row's own source, not from the national report
    return {code, name:r[0], sales_tax_pct:r[1], typical_dealer_fees:r[2], dealer_fees_cover:docOnly ? 'doc fee' : 'all dealer fees (estimate)',
      dealer_fees_source_url:(own ? rule : doc.typical).src[0], doc_fee_limit:limit && limit.cap, doc_fee_rule:rule.note, doc_fee_rule_source_url:rule.src && rule.src[0],
      doc_fee_rule_source_name:rule.src && rule.src[1], note:r[3], rate_source_url:r[4], rate_source_name:r[5],
      tax_name:t.tax, trade_in_rule:capped ? 'credit capped' : RULE[t.trade], trade_in_cap:capped ? t.trade : null,
      trade_in_reason:t.why, trade_in_source_url:t.src && t.src[0], trade_in_source_name:t.src && t.src[1], rules_as_of:tax.asof};
  });
  return {cols, rows};
}

function localTable(){
  const local = json('data/us_local.json');
  const cols = fields('state place combined_rate_pct applies_up_to_price rate_pct_above as_of source_url rate_set_by');
  const rows = [];
  for (const [state, d] of Object.entries(local)){
    if (!d || !Array.isArray(d.places)) continue;
    const url = Array.isArray(d.src) ? d.src[0] : d.src;
    // a rate can change above a price (Florida, Arkansas, some Arizona cities): [label, rate, price, rate above it]
    for (const [place, rate, upTo, above] of d.places) rows.push({state, place, combined_rate_pct:rate, applies_up_to_price:upTo, rate_pct_above:above, as_of:d.asof, source_url:url, rate_set_by:d.where === 'buy' ? 'dealer location' : 'buyer location'});
  }
  return {cols, rows};
}

function card(counts, localStates){
  const s = json('data/sources.json');
  const total = Object.keys(FILES).reduce((a, k) => a + counts[k], 0);
  const estimated = Object.keys(FILES).reduce((a, k) => a + counts.estimated[k], 0);
  const yaml = ['---', 'license: mit', 'pretty_name: CarFinder new-vehicle prices and purchase taxes', 'language:', '- en',
    'tags:', '- tabular', '- prices', '- cars', '- motorcycles', '- boats', '- aircraft', '- taxes', 'configs:'];
  for (const name of Object.keys(counts).filter(k => k !== 'estimated')) yaml.push(`- config_name: ${name}`, `  data_files: ${name}.csv`);
  yaml.push('---');
  const n = x => x.toLocaleString('en-US');
  return `${yaml.join('\n')}

# CarFinder: new-vehicle list prices and purchase taxes in 11 countries

${n(total)} rows, one per model (not per trim), priced from base to top trim in local currency, with the US state
purchase-tax and trade-in rules and each state's source. Built from [${REPO.replace('https://', '')}](${REPO});
try it at [${SITE.replace('https://', '')}](${SITE}).

## Files
| File | Rows | What |
|---|---:|---|
| cars.csv | ${n(counts.cars)} | cars and trucks |
| motorcycles.csv | ${n(counts.motorcycles)} | motorcycles and scooters |
| boats.csv | ${n(counts.boats)} | boats and jet skis |
| aircraft.csv | ${n(counts.aircraft)} | planes, jets, helicopters, eVTOLs |
| us_states.csv | ${n(counts.us_states)} | state (and DC, nationwide average) rate, typical dealer fees, doc fee limit, trade-in rule, sources |
| us_local_rates.csv | ${n(counts.us_local_rates)} | combined state and local rates by city or county in ${localStates} states. Where \`applies_up_to_price\` is set, \`rate_pct_above\` applies to the price above it |
| states_in.json, vfees.json | | Indian road-tax slabs; motorcycle, boat and aircraft fee rules |
| sources.json | | compile dates, price basis per country, price sources, exchange rates |
| PRICES.md | | US car rows re-priced after the compile date, with their sources |

## Read this before using a number
- **Prices are a snapshot.** Cars were compiled ${s.compiled.car}, motorcycles ${s.compiled.moto}, boats ${s.compiled.boat}, aircraft
  ${s.compiled.air}. US car rows re-priced later are listed in PRICES.md.
- **${n(estimated)} of ${n(total)} prices are estimates or conversions** (\`is_estimate\` = 1; \`price_status\` says which). No row
  has yet been checked by a person against the maker's page.
- **Dealer fees are typical values**, not quotes, and are the least certain figure. \`dealer_fees_cover\` says what each one
  is: the doc fee, held to \`doc_fee_limit\` where a state has one, or an estimate of all the fees a dealer keeps (the
  median in ${json('data/us_doc.json').typical.src[1]}, ${json('data/us_doc.json').typical.src[0]}).
- **Price basis differs by country** (what tax or delivery is already inside the number): see sources.json.
- \`market_heat\` (hot, steady, deals) is the compiler's judgement of demand, not a measured transaction price.
- Indian car prices are in rupees here (the repository stores them in lakh).

## Licence and attribution
MIT, copyright Destin Jones. Vehicle names, prices and specifications belong to their manufacturers and are compiled for
reference. Exchange rates: European Central Bank reference rates and the Bank of Russia. Photos are not included.

Cite as: Jones, D. (2026). *CarFinder 2026* [Data set and software]. Zenodo. https://doi.org/10.5281/zenodo.23382016
`;
}

export function build(outDir, kaggleId){
  fs.rmSync(outDir, {recursive:true, force:true});
  fs.mkdirSync(outDir, {recursive:true});
  const write = (f, s) => fs.writeFileSync(path.join(outDir, f), s);
  const counts = {estimated:{}};
  for (const name of Object.keys(FILES)){
    const t = vehicleTable(name);
    write(`${name}.csv`, csv(t.cols, t.rows));
    counts[name] = t.rows.length;
    counts.estimated[name] = t.rows.filter(r => r.is_estimate).length;
  }
  for (const [name, t] of [['us_states', stateTable()], ['us_local_rates', localTable()]]){
    write(`${name}.csv`, csv(t.cols, t.rows));
    counts[name] = t.rows.length;
  }
  for (const f of ['data/states_in.json', 'data/vfees.json', 'data/sources.json', 'docs/PRICES.md', 'LICENSE'])
    write(path.basename(f), read(f));
  const readme = card(counts, new Set(localTable().rows.map(r => r.state)).size);
  write('README.md', readme);
  if (kaggleId){
    write('dataset-metadata.json', JSON.stringify({
      id:kaggleId,
      title:'CarFinder: vehicle prices and taxes',
      subtitle:'New car, bike, boat and aircraft list prices in 11 countries',
      description:readme.replace(/^---[\s\S]*?\n---\n\n/, ''),
      licenses:[{name:'other'}],            // Kaggle has no MIT choice; the description and LICENSE say MIT
      keywords:['automobiles and vehicles', 'transportation']
    }, null, 2) + '\n');
  }
  return counts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const out = path.resolve(process.argv[2] || path.join(ROOT, 'dist/dataset'));
  // the folder is emptied first, so refuse anything that could hold the repository
  if (ROOT === out || ROOT.startsWith(out + path.sep)) throw new Error('refusing to write over ' + out);
  console.log(build(out, process.env.KAGGLE_DATASET), '->', out);
}
