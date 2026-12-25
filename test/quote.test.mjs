// The dealer quote check: what it calls high, what it only asks about, and that estimates are never called high.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const src = fs.readFileSync(new URL('../src/script.html', import.meta.url), 'utf8');
const core = src.slice(src.indexOf('//<<core'), src.indexOf('//core>>'));
const DOC = load('data/us_doc.json'), STATES = load('data/states_us.json');
const X = new Function('STATES_US', 'US_TAX', 'US_LOCAL', 'US_DOC', 'VFEES', 'SOURCES', 'STATES_IN', core + '\nreturn {usQuoteCheck, usState, MONEY, US_ONE_RATE};')(
  STATES, load('data/us_tax.json'), load('data/us_local.json'), DOC, load('data/vfees.json'), load('data/sources.json'), load('data/states_in.json'));

const car = {price: 30000, top: 40000, dest: 1000, mkt: 'steady', body: 'SUV', size: 'Compact', fuel: 'Gas', city: 28, mpg: 30};
const check = (q, code, opt) => Object.fromEntries(X.usQuoteCheck(car, q, X.usState(code), X.MONEY.US, opt).rows.map(r => [r.id, r]));

test('every doc fee limit has a state, a sane figure and an https source', () => {
  for (const [k, v] of Object.entries(DOC.states)) {
    assert.ok(STATES[k], k);
    assert.ok(v.cap >= 50 && v.cap <= 1000 && (!v.soft || v.soft > v.cap), k);
    assert.match(v.src[0], /^https:\/\//, k);
    assert.ok(STATES[k][2] <= (v.soft || v.cap) + 0.5, `${k}: the typical doc fee is above the legal limit`);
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
  assert.equal(check({doc: 499}, 'CA').doc.status, 'high');
  assert.equal(check({doc: 85}, 'CA').doc.status, 'ok');
  assert.equal(check({doc: 290}, 'MI').doc.status, 'ask');
  assert.equal(check({doc: 301}, 'MI').doc.status, 'high');
  assert.equal(check({doc: 1500}, 'FL').doc.status, 'ask');
  assert.equal(check({doc: 500}, 'US').doc.status, 'unknown');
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
