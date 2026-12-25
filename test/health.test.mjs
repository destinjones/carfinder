// The weekly health check's judgement calls (tools/health.mjs): what counts as old and what counts as dead. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkAges, classify, collectLinks, LIMITS } from '../tools/health.mjs';

const load = f => JSON.parse(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const fixture = { upkeep: { usCarPrices: '2027-01-01', taxRules: '2027-01-01' }, sources: { fx: { date: '2027-01-01' }, compiled: { car: '2027-01-01' } } };

test('a date is reported only once it is past its limit', () => {
  assert.deepEqual(checkAges(fixture, '2027-02-15'), []);                       // 45 days
  const late = checkAges(fixture, '2027-02-16');                                // 46 days
  assert.equal(late.length, 2, late.join('; '));
  assert.match(late[0], /US car prices .* 46 days ago \(limit 45\)/);
  assert.equal(LIMITS.usCarPrices, 45);
});

test('a missing or unreadable date is reported, never passed over', () => {
  const out = checkAges({ ...fixture, upkeep: { taxRules: '2027-01-01' } }, '2027-01-02');
  assert.equal(out.length, 1);
  assert.match(out[0], /no readable date/);
});

test('the repository carries every date the check reads', () => {
  const out = checkAges({ upkeep: load('data/upkeep.json'), sources: load('data/sources.json') }, '2026-12-25');
  assert.ok(out.every(l => !/no readable date/.test(l)), out.join('; '));
});

test('only 404, 410 and a vanished host count as dead', () => {
  assert.equal(classify(200, ''), 'ok');
  assert.equal(classify(404, ''), 'dead');
  assert.equal(classify(410, ''), 'dead');
  assert.equal(classify(0, 'ENOTFOUND'), 'dead');
  for (const s of [403, 429, 500, 503]) assert.equal(classify(s, ''), 'unverified');
  assert.equal(classify(0, 'TimeoutError'), 'unverified');
});

test('links are collected once, with every file that cites them', () => {
  const links = collectLinks({ a: '{"u":"https://example.com/x"}', b: '["https://example.com/x","https://example.com/y"]' });
  assert.equal(links.size, 2);
  assert.deepEqual([...links.get('https://example.com/x')], ['a', 'b']);
});
