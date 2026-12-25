// The release helpers and the public dataset export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, csvCell, vehicleTable } from '../tools/dataset.mjs';
import { notes, prepare, stated } from '../tools/release.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = prefix => fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.startsWith(prefix + '_'))
  .reduce((a, f) => a + JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')).length, 0);

test('release notes are one changelog section and nothing else', () => {
  const log = '# Changelog\n\n## [Unreleased]\n\n## [1.1.0] - 2026-01-02\n\n### Added\n- b\n\n## [1.0.0] - 2026-01-01\n- a\n\n[1.0.0]: https://x\n';
  assert.equal(notes(log, '1.1.0'), '### Added\n- b');
  assert.equal(notes(log, '1.0.0'), '- a');
  assert.equal(notes(log, 'Unreleased'), null);
  assert.equal(notes(log, '9.9.9'), null);
});

test('prepare moves Unreleased to the version and bumps every place that states it', () => {
  const out = prepare('2.0.0', '2027-01-05', {
    'CHANGELOG.md':'## [Unreleased]\n\n- new thing\n\n## [1.0.0] - 2026-01-01\n- a\n',
    'src/build.js':"const VERSION = '1.0.0';",
    'CITATION.cff':'cff-version: 1.2.0\nversion: 1.0.0\ndate-released: 2026-01-01\n',
    'index.html':'{"softwareVersion":"1.0.0"}'
  });
  assert.equal(notes(out['CHANGELOG.md'], '2.0.0'), '- new thing');
  assert.equal(out['src/build.js'], "const VERSION = '2.0.0';");
  assert.equal(out['CITATION.cff'], 'cff-version: 1.2.0\nversion: 2.0.0\ndate-released: 2027-01-05\n');
  assert.equal(out['index.html'], '{"softwareVersion":"2.0.0"}');
});

test('the app, the citation file and the website state the same version', () => {
  const s = stated();
  assert.equal(s['CITATION.cff'], s['src/build.js']);
  assert.equal(s['index.html'], s['src/build.js']);
});

test('the dataset holds every row, quoted properly, with no photos', () => {
  assert.equal(csvCell('a, "b"'), '"a, ""b"""');
  for (const [name, stem] of [['cars', 'cars'], ['motorcycles', 'moto'], ['boats', 'boat'], ['aircraft', 'air']])
    assert.equal(vehicleTable(name).rows.length, rows(stem), name);
  const india = vehicleTable('cars').rows.filter(r => r.country === 'IN');
  assert.ok(india.every(r => r.price_min > 100000), 'India is in rupees, not lakh');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-dataset-'));
  try {
    build(out, 'someone/slug');
    const files = fs.readdirSync(out);
    assert.ok(!files.includes('images.json'));
    for (const f of ['README.md', 'LICENSE', 'cars.csv', 'us_states.csv', 'us_local_rates.csv', 'dataset-metadata.json'])
      assert.ok(files.includes(f), f);
    const meta = JSON.parse(fs.readFileSync(path.join(out, 'dataset-metadata.json'), 'utf8'));
    assert.ok(meta.title.length >= 6 && meta.title.length <= 50);
    assert.ok(meta.subtitle.length >= 20 && meta.subtitle.length <= 80);
    assert.ok(fs.readFileSync(path.join(out, 'us_local_rates.csv'), 'utf8').split('\n').length > 500);
    const us = fs.readFileSync(path.join(out, 'us_states.csv'), 'utf8').split('\n');
    assert.match(us[0], /typical_dealer_fees,dealer_fees_cover,dealer_fees_source_url,doc_fee_limit,/);
    assert.match(us.find(l => l.startsWith('CA,')), /,85,doc fee,https:[^,]+,85,/);
    assert.match(us.find(l => l.startsWith('FL,')), /,1299,all dealer fees \(estimate\),https:[^,]*caredge[^,]*,,/);
  } finally { fs.rmSync(out, {recursive:true, force:true}); }
});
