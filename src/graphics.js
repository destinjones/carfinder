/* The figures the landing page and the generated pages draw from the app's own engine: a map of the states inked by what
   the same car costs to drive off, and the strip that places one state among the rest. Plain HTML; the look is in
   brand/site/graphics.css, the movement in brand/site/graphics.js. No number is typed in here, so a figure cannot drift
   from the page it sits on. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
const $ = n => '$' + Math.round(n).toLocaleString('en-US');
const pct = r => (Math.round(r * 1000) / 1000) + '%';

/* where each state's tile stands, as [row, column]: the usual one-tile-per-state arrangement, eleven columns wide so that
   a tile is still a thumb tall and readable on a phone */
const GRID = [
  'AK . . . . . . . . . ME',
  '. . . . . . . . . VT NH',
  'WA ID MT ND MN IL WI MI NY RI MA',
  'OR NV WY SD IA IN OH PA NJ CT .',
  'CA UT CO NE MO KY WV VA MD DE .',
  '. AZ NM KS AR TN NC SC DC . .',
  '. . . OK LA MS AL GA . . .',
  'HI . . TX . . . . FL . .'
];
const TILE = {};
GRID.forEach((row, r) => row.split(' ').forEach((code, c) => { if (code !== '.') TILE[code] = [r, c]; }));

/* what one car, base trim at the low end of its dealer band, costs to drive off in every state, cheapest first */
function driveOffs(E, car, ST){
  const L = ST.map(s => ({code:s.code, name:s.name, slug:s.slug, lo:Math.round(E.breakdown('US', car, car.price, s.code, E.MONEY.US).lo), tax:taxWords(E, s)}));
  return L.sort((a, b) => a.lo - b.lo || a.name.localeCompare(b.name));
}

/* a state's tax on a car in a few words */
function taxWords(E, s){
  const T = E.usLocalTable(s.code), name = s.rule.tax === 'Sales tax' ? '' : ' ' + s.rule.tax.toLowerCase().replace('(tavt)', '(TAVT)');
  if (s.rule.trade === 'notax') return 'No sales tax';
  if (s.code === 'DC') return '1–11%' + name;
  const flat = {FL:6, AR:6.5, TN:7}[s.code]; if (flat) return pct(flat) + ' + local';      // the local part is charged on part of the price only
  if (!T) return pct(s.st.rate) + name;
  const r = T.places.map(p => p[1]); return pct(Math.min(...r)).replace('%', '') + '–' + pct(Math.max(...r)) + (E.US_LOCAL[s.code].where === 'buy' ? ' by dealer’s city' : ' by city or county');
}

/* seven price classes of $500, centred on the middle state, open at both ends */
function classes(list){
  const mid = Math.floor(list[list.length >> 1].lo / 500) * 500, edges = [-3, -2, -1, 0, 1, 2].map(i => mid + i * 500);
  return {edges, of: v => edges.filter(e => v >= e).length};
}

function stateMap(list, {base = '', caption}){
  const min = list[0], max = list[list.length - 1], span = max.lo - min.lo, at = v => Math.round((v - min.lo) / span * 1000) / 10;
  const K = classes(list), stops = [min.lo, ...K.edges, max.lo];
  const tiles = list.map((s, i) => ({s, i, rc:TILE[s.code]})).sort((a, b) => a.rc[0] - b.rc[0] || a.rc[1] - b.rc[1]);
  return `<figure class="statemap" data-draw>
<ul class="map" aria-label="Drive-off price by state">${tiles.map(({s, i, rc}) => `<li style="grid-area:${rc[0] + 1}/${rc[1] + 1}"><a class="q${K.of(s.lo)}" style="--i:${i}" href="${base}${s.slug}/" aria-label="${s.code}, ${esc(s.name)}: ${$(s.lo)}" data-x="${at(s.lo)}" data-t="${esc(s.name)}, ${esc(s.tax.charAt(0).toLowerCase() + s.tax.slice(1))}"><b>${s.code}</b><span>${$(s.lo)}</span></a></li>`).join('')}</ul>
<div class="map-key"><p class="map-ends"><span>${esc(min.name)} <b>${$(min.lo)}</b></span><span>${esc(max.name)} <b>${$(max.lo)}</b></span></p><p class="map-now" aria-hidden="true">State<b></b></p><div class="ramp" aria-hidden="true">${stops.slice(1).map((v, i) => `<i class="q${i}" style="--w:${v - stops[i]}"></i>`).join('')}<i class="at"></i></div><p class="map-ticks" aria-hidden="true">${K.edges.map(e => `<span style="--x:${at(e)}%">${'$' + e / 1000}k</span>`).join('')}</p></div>
<figcaption class="fine">${caption}</figcaption>
</figure>`;
}

/* the trade-in rules on the same tiles: filled where the full price is taxed, partly filled where the credit is capped,
   dashed where there is no tax to reduce. `saved` is what the trade-in in the caption takes off the tax */
function ruleMap(states, {base = '', caption}){
  const kind = s => s.rule.trade === 'none' ? 'none' : s.rule.trade === 'notax' ? 'notax' : typeof s.rule.trade === 'number' ? 'cap' : 'full';
  const words = {full:'taxes the price less the trade-in', none:'taxes the full price', cap:'caps the credit', notax:'has no tax to reduce'};
  const n = k => states.filter(s => kind(s) === k).length;
  const tiles = states.map(s => ({s, k:kind(s), rc:TILE[s.code]})).sort((a, b) => a.rc[0] - b.rc[0] || a.rc[1] - b.rc[1]);
  return `<figure class="statemap rules">
<ul class="map" aria-label="Trade-in rule by state">${tiles.map(({s, k, rc}) => `<li style="grid-area:${rc[0] + 1}/${rc[1] + 1}"><a class="k-${k}" href="${base}${s.slug}/" aria-label="${s.code}, ${esc(s.name)} ${words[k]}${k === 'notax' ? '' : `: ${$(s.saved)}`}"><b>${s.code}</b><span>${k === 'notax' ? '–' : $(s.saved)}</span></a></li>`).join('')}</ul>
<ul class="map-key rule-key">${[['full', 'Trade-in comes off first'], ['none', 'Full price is taxed'], ['cap', 'Credit is capped'], ['notax', 'No tax to reduce']].map(([k, t]) => `<li><i class="k-${k}"></i>${t} <b>${n(k)}</b></li>`).join('')}</ul>
<figcaption class="fine">${caption}</figcaption>
</figure>`;
}

/* one state among all of them, on the same price axis as the map */
function stateStrip(list, code, car){
  const min = list[0], max = list[list.length - 1], me = list.find(s => s.code === code), at = v => (v - min.lo) / (max.lo - min.lo) * 100;
  const below = list.filter(s => s.lo < me.lo).length, above = list.filter(s => s.lo > me.lo).length, x = at(me.lo);
  const states = n => `${n} ${n === 1 ? 'is' : 'are'}`;
  const words = me === min || !below ? `No state is cheaper: ${esc(me.name)} costs least of the 50 states and DC for this car.`
    : !above ? `No state is dearer: ${esc(me.name)} costs most of the 50 states and DC for this car.`
    : `Of the other states and DC, ${states(below)} cheaper than ${esc(me.name)} for the same car and ${states(above)} dearer.`;
  return `<figure class="strip" style="--x:${x.toFixed(1)}%;--k:${(x / 100).toFixed(2)}"><div class="strip-plot"><p class="strip-lbl">${esc(me.name)}<b>${$(me.lo)}</b></p><svg viewBox="0 0 1000 18" preserveAspectRatio="none" aria-hidden="true"><path d="${list.map(s => `M${Math.round(at(s.lo) * 10)} 0V18`).join('')}"/></svg><div class="strip-base"></div><i class="strip-at"></i></div><p class="strip-ends"><span>${esc(min.name)}<b>${$(min.lo)}</b></span><span>${esc(max.name)}<b>${$(max.lo)}</b></span></p><figcaption class="fine">${words} One mark per state: ${esc(car)}, at the low end of its dealer price.</figcaption></figure>`;
}

module.exports = {driveOffs, taxWords, classes, stateMap, ruleMap, stateStrip, TILE, $, pct, esc};
