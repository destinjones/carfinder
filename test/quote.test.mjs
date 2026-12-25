// The dealer quote check: what it calls high, what it only asks about, and that estimates are never called high.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../src/script.html', import.meta.url), 'utf8');
const core = src.slice(src.indexOf('//<<core'), src.indexOf('//core>>'));
const DOC = load('data/us_doc.json'), STATES = load('data/states_us.json');
const X = new Function('STATES_US', 'US_TAX', 'US_LOCAL', 'US_DOC', 'VFEES', 'SOURCES', 'STATES_IN', core + '\nreturn {usQuoteCheck, usState, breakdown, MONEY, US_ONE_RATE};')(
  STATES, load('data/us_tax.json'), load('data/us_local.json'), DOC, load('data/vfees.json'), load('data/sources.json'), load('data/states_in.json'));

const car = {price: 30000, top: 40000, dest: 1000, mkt: 'steady', body: 'SUV', size: 'Compact', fuel: 'Gas', city: 28, mpg: 30};
const check = (q, code, opt) => Object.fromEntries(X.usQuoteCheck(car, q, X.usState(code), X.MONEY.US, opt).rows.map(r => [r.id, r]));

test('every doc fee limit and rule has a state, a sane figure and an https source', () => {
  for (const [k, v] of Object.entries(DOC.states)) {
    assert.ok(STATES[k], k);
    assert.ok(v.cap >= 50 && v.cap <= 1000 && (!v.soft || v.soft > v.cap), k);
    assert.ok(STATES[k][2] <= v.cap + 0.5, `${k}: the typical doc fee is above the legal limit`);
    const cap = Number.isInteger(v.cap) ? v.cap : v.cap.toFixed(2);
    assert.ok(STATES[k][3].includes(`doc fee capped at $${cap}`), `${k}: the note in states_us.json gives the same limit`);
    assert.ok(!DOC.rules[k], `${k} is either limited or has a rule, not both`);
  }
  for (const [k, v] of Object.entries(DOC.rules)) assert.ok(STATES[k] && /\.$/.test(v.note), k);
  for (const [k, v] of Object.entries(STATES)) if (/doc fee capped/.test(v[3])) assert.ok(DOC.states[k], `${k}: the note names a limit that us_doc.json does not have`);
  for (const v of [DOC.typical, ...Object.values(DOC.states), ...Object.values(DOC.rules)]) assert.ok(/^https:\/\//.test(v.src[0]) && v.src[1].length > 5, v.src[0]);
});

test('the breakdown calls the fee a doc fee only where the figure is one', () => {
  const line = code => X.breakdown('US', car, car.price, code, X.MONEY.US).lines.find(l => /^Dealer (doc fee|fees)$/.test(l.k));
  for (const code of Object.keys(STATES)) {
    const doc = !!(DOC.states[code] || ['SC', 'TX'].includes(code)), l = line(code);
    assert.equal(l.k, doc ? 'Dealer doc fee' : 'Dealer fees', code);
    assert.equal(/estimate/.test(l.sub), !doc, `${code}: an estimate says so`);
    assert.equal(l.v, X.MONEY.US.money(STATES[code][2]), code);
  }
});

test('price is high only above the window sticker', () => {
  assert.equal(check({price: 36000, sticker: 34000}, 'TX').price.status, 'high');
  assert.equal(check({price: 33900, sticker: 34000}, 'TX').price.status, 'ok');
  assert.equal(check({price: 45000}, 'TX').price.status, 'ask');
  assert.equal(check({price: 35000}, 'TX').price.status, 'unknown');
});

test('tax is high only against a single state rate or a chosen city', () => {
  assert.equal(check({price: 30000, tax: 2400}, 'TX').tax.status, 'high');
  assert.equal(check({price: 30000, tax: 1875}, 'TX').tax.status, 'ok');
  assert.equal(check({price: 30000, tax: 3600}, 'AZ').tax.status, 'ask', 'local rates vary, so never high');
  assert.equal(check({price: 30000, tax: 3600}, 'CA').tax.status, 'ask');
  assert.equal(check({price: 30000, tax: 3600}, 'CA', {loc: load('data/us_local.json').CA.places[0][0]}).tax.status, 'high');
  assert.equal(check({price: 30000, tax: 100}, 'TX').tax.status, 'ask');
});

test('a missed trade-in credit is named', () => {
  assert.match(check({price: 30000, tax: 1875, trade: 10000}, 'TX').tax.why, /trade-in was not taken off/);
  assert.equal(check({price: 30000, tax: 1250, trade: 10000}, 'TX').tax.status, 'ok');
});

test('tax on dealer fees is allowed for', () => {
  assert.equal(check({price: 30000, tax: 2000, doc: 200, addons: 1800}, 'TX').tax.status, 'ok');
});

test('doc fee: over a limit is high; without a checked limit it is only a question', () => {
  const doc = (d, code) => check({doc: d}, code).doc.status;
  assert.equal(doc(499, 'CA'), 'high');
  assert.equal(doc(85, 'CA'), 'ok');
  assert.equal(doc(290, 'MI'), 'ask');
  assert.equal(doc(301, 'MI'), 'high');
  assert.equal(doc(262.5, 'IN'), 'high');
  assert.equal(doc(1299, 'FL'), 'ok');
  assert.equal(doc(1500, 'FL'), 'ask');
  assert.equal(doc(225, 'TX'), 'ok');
  assert.equal(doc(250, 'TX'), 'ask', 'above $225 Texas wants a filing, but it is not a limit');
  assert.equal(doc(500, 'US'), 'unknown');
  for (const [k, v] of Object.entries(DOC.states)) {
    assert.equal(doc(v.cap, k), 'ok', k);
    if (v.soft) assert.equal(doc(v.soft, k), 'ask', k);
    assert.equal(doc((v.soft || v.cap) + 1, k), 'high', k);
  }
  for (const k of Object.keys(STATES)) if (k !== 'US' && !DOC.states[k]) assert.equal(doc(5000, k), 'ask', `${k}: never high without a legal limit`);
});

test('a doc fee without a limit is compared with an estimate that says so, and cites the estimate and the state rule', () => {
  const fl = check({doc: 899, other: 700}, 'FL');
  assert.match(fl.doc.why, /^No more than the \$1,299 a typical Florida dealer charges in doc and other fees together \(an estimate\)\. We found no law that limits the doc fee\. An advertised price must already include the doc fee\.$/);
  assert.deepEqual([fl.doc.src, fl.doc.src2], [DOC.typical.src, DOC.rules.FL.src]);
  assert.match(fl.other.why, /With the doc fee they come to \$1,599; a typical Florida dealer charges \$1,299 for both \(an estimate\)\.$/);
  assert.equal(check({doc: 85, other: 700}, 'CA').other.why.includes('With the doc fee'), false);
  assert.match(check({doc: 700}, 'SC').doc.why, /^Above the \$589 the median new-car dealer files with the state\./);
  assert.equal(check({doc: 700}, 'WY').doc.src2, null);
});

test('registration and add-ons are never called high', () => {
  const r = check({title: 2500, addons: 1995, other: 995}, 'CO');
  assert.deepEqual([r.title.status, r.addons.status, r.other.status], ['ask', 'ask', 'ask']);
});

test('a picked place with a price-capped local rate is applied to the quote', () => {
  const r = check({price: 30000, tax: 1850}, 'FL', {loc: 'Alachua County'}).tax;   // 7.5% on the first $5,000, 6% above it = $1,875
  assert.equal(r.status, 'ok');
  assert.match(r.why, /Alachua County \(7\.5% on the first \$5,000 and 6% above it\)/);
  assert.equal(check({price: 30000, tax: 2250}, 'FL', {loc: 'Alachua County'}).tax.status, 'high');
});

test('a picked place is cited to its rate table, keeps the Chicago qualifier, and a limit in cents shows both digits', () => {
  const loc = 'Addison (DuPage County), buyer lives in Chicago', T = load('data/us_local.json').IL;
  const r = check({price: 30000, tax: 2550, doc: 999}, 'IL', {loc});
  assert.match(r.tax.why, /the rate for Addison, buyer lives in Chicago \(8\.5%\)/);
  assert.deepEqual(r.tax.src, T.src);
  assert.match(r.doc.why, /limit of \$391\.60\./);
});
