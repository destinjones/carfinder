#!/usr/bin/env node
/* Release helpers. See docs/RELEASING.md.

     node tools/release.mjs prepare 1.5.0 [YYYY-MM-DD]   # bump every place that states the version, date the changelog
     node tools/release.mjs check v1.5.0                 # exit 1 unless those places agree with the tag
     node tools/release.mjs notes v1.5.0                 # print the release notes (that version's changelog section) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function notes(changelog, version){
  const lines = changelog.split('\n');
  const start = lines.findIndex(l => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && (l.startsWith('## [') || /^\[[^\]]+\]:\s/.test(l)));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim() || null;
}

export function stated(){
  const m = (f, re) => (read(f).match(re) || [])[1];
  return {
    'src/build.js':m('src/build.js', /const VERSION = '([^']+)'/),
    'CITATION.cff':m('CITATION.cff', /^version: (\S+)/m),
    'index.html':m('index.html', /"softwareVersion":"([^"]+)"/)
  };
}

export function prepare(version, date, files){
  const out = {...files};
  const sub = (f, re, to) => { if (!re.test(out[f])) throw new Error(`${f}: nothing matches ${re}`); out[f] = out[f].replace(re, to); };
  if (notes(out['CHANGELOG.md'], version)) throw new Error(`CHANGELOG.md already has ${version}`);
  if (!notes(out['CHANGELOG.md'], 'Unreleased')) throw new Error('CHANGELOG.md has nothing under [Unreleased]');
  sub('CHANGELOG.md', /^## \[Unreleased\]$/m, `## [Unreleased]\n\n## [${version}] - ${date}`);
  sub('src/build.js', /const VERSION = '[^']+'/, `const VERSION = '${version}'`);
  sub('CITATION.cff', /^version: .*$/m, `version: ${version}`);
  sub('CITATION.cff', /^date-released: .*$/m, `date-released: ${date}`);
  sub('index.html', /"softwareVersion":"[^"]+"/, `"softwareVersion":"${version}"`);
  return out;
}

function main([cmd, arg, date]){
  const version = String(arg || '').replace(/^v/, '');
  if (!VERSION_RE.test(version)) throw new Error('usage: node tools/release.mjs prepare|check|notes <x.y.z>');
  if (cmd === 'prepare'){
    const names = ['CHANGELOG.md', 'src/build.js', 'CITATION.cff', 'index.html'];
    const out = prepare(version, date || new Date().toISOString().slice(0, 10), Object.fromEntries(names.map(f => [f, read(f)])));
    for (const f of names) fs.writeFileSync(path.join(ROOT, f), out[f]);
    console.log(`version ${version} written; now run: node src/build.js && node --test`);
  } else if (cmd === 'check'){
    const wrong = Object.entries(stated()).filter(([, v]) => v !== version);
    for (const [f, v] of wrong) console.error(`${f} says ${v}, the tag says ${version}`);
    if (!notes(read('CHANGELOG.md'), version)) { console.error(`CHANGELOG.md has no section for ${version}`); process.exit(1); }
    if (wrong.length) process.exit(1);
    console.log(`everything says ${version}`);
  } else if (cmd === 'notes'){
    const n = notes(read('CHANGELOG.md'), version);
    if (!n) throw new Error(`CHANGELOG.md has no section for ${version}`);
    console.log(n);
  } else throw new Error('unknown command ' + cmd);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
