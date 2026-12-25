/* Keeps the figures on the hand-written landing page true. index.html is edited by hand, except for:
     - what stands between <!--build:NAME--> and <!--/build--> (written here)
     - the text of elements with a data-k name in the window sticker (the Texas figures, so the page reads without JavaScript)
     - the ?v= stamp on the site's stylesheets, here and on about.html and 404.html: the service worker serves CSS cache-first
   All of it comes from the app's own engine, so the sticker, the price steps, the map and the table agree with the app
   and with the state pages. src/pages.js calls this; `node src/build.js --check` fails when a figure is out of date. */
const {driveOffs, stateMap, taxWords, $, pct, esc} = require('./graphics.js');

const STICKER = ['TX', 'CA', 'FL', 'MT', 'WA'];                                 // the states on the sticker's switch, Texas first
const TABLE = ['MT', 'OR', 'NC', 'TX', 'FL', 'CA', 'NY', 'WA'];                 // the states spelled out under the map
const TITLE_FEES = 350;                                                         // title, registration and plates, as in bdUS()

function region(html, name, content){
  const re = new RegExp(`(<!--build:${name}-->)[\\s\\S]*?(<!--/build-->)`);
  if (!re.test(html)) throw new Error(`index.html: no <!--build:${name}--> region`);
  return html.replace(re, (m, a, b) => a + content + b);
}
function text(html, key, value){
  const re = new RegExp(`(<[a-z]+[^>]*\\bdata-k="${key}"[^>]*>)[^<]*(<)`);
  if (!re.test(html)) throw new Error(`index.html: no data-k="${key}" element`);
  return html.replace(re, (m, a, b) => a + esc(value) + b);
}
const versioned = (html, v) => html.replace(/(href="[^"]*brand\/(?:tokens|site\/[a-z]+)\.css)(?:\?v=[0-9a-f]+)?"/g, (m, u) => `${u}?v=${v}"`);

/* one state's column of the sticker */
function quote(E, car, s){
  const o = E.breakdown('US', car, car.price, s.code, E.MONEY.US), due = trade => E.usTax(s.st, E.usTaxedPrice(s.st, o.dlo), car, trade), tax = due(0), noTax = s.rule.trade === 'notax';
  if (Math.abs(o.dlo + tax + s.st.doc + TITLE_FEES - o.lo) > 1) throw new Error(`the sticker's rows no longer add up in ${s.name}`);
  const saved = tax - due(15000), flat = E.US_LOCAL[s.code] && E.US_LOCAL[s.code].typ;
  return {o, n:s.name, s:s.slug, tax:$(tax), doc:$(s.st.doc), total:$(o.lo), high:$(o.hi),
    taxl:`Sales tax, ${noTax ? 'none' : pct(s.st.rate) + (flat ? ' plus county' : !E.usLocalTable(s.code) ? '' : E.US_LOCAL[s.code].where === 'buy' ? ' typical' : ' average')}`,
    trade:noTax ? 'No sales tax, so a trade-in has none to reduce.' : saved < 1 ? `No trade-in credit: ${s.name} taxes the full price.` : `A $15,000 trade-in saves ${$(saved)} in tax.`};
}

/* what the table's rows rest on: which rates are averages, which dealer fees are a legal limit and which are estimates */
function basis(E, rows, dealer, DOC){
  const and = L => L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`, names = L => and(L.map(s => s.name).sort());
  const local = rows.filter(s => E.US_LOCAL[s.code]).sort((a, b) => a.name.localeCompare(b.name)).map(s => { const L = E.US_LOCAL[s.code], r = pct(s.st.rate);
    return L.typ ? `${s.name} with ${pct(L.typ[0] - L.typ[2])} of local tax on the first ${$(L.typ[1])}` : L.where === 'buy' ? `${s.name} at a typical ${r}` : `${s.name} at its ${r} average`; });
  const cap = rows.filter(s => DOC.states[s.code]), ask = rows.filter(s => !cap.includes(s) && (DOC.rules[s.code] || {}).ask), est = rows.filter(s => !s.st.docOnly);
  if (cap.some(s => Math.abs(s.st.doc - DOC.states[s.code].cap) >= 1) || cap.length + ask.length + est.length !== rows.length) throw new Error('index.html: the note under the state table no longer fits the dealer fees in it');
  return `Dealer price ${$(dealer)} in every row, title and plates about ${$(TITLE_FEES)}; ${and(local)}. Dealer fees are the legal limit on the doc fee in ${names(cap)}, ${ask.map(s => `the ${$(DOC.rules[s.code].ask)} filing threshold in ${s.name}`).join(', ')}, and estimates in ${names(est)}.`;
}

/* list, dealer and drive-off price of the base trim on one axis; each step starts where the last one ended */
function climb(car, q){
  const {dlo, dhi, lo, hi} = q.o, a = Math.floor(car.price / 1000) * 1000, b = Math.ceil(hi / 1000) * 1000, at = v => ((v - a) / (b - a) * 100).toFixed(2) + '%';
  const ticks = []; for (let v = a; v <= b; v += 1000) ticks.push(`<span style="left:${at(v)}">$${v / 1000}k</span>`);
  return `<div class="climb-plot" style="--list:${at(car.price)};--dlo:${at(dlo)};--dhi:${at(dhi)};--lo:${at(lo)};--hi:${at(hi)}">
<div class="step s1"><p><b>List</b> <span class="fig">${$(car.price)}</span></p><i class="dots"></i><i class="pt"></i><small>+ ${$(car.dest)} destination</small></div>
<div class="step s2"><p><b>Dealer</b> <span class="fig">${$(dlo)} to ${$(dhi)}</span></p><i class="band"></i><small>at sticker, up to ${Math.round((dhi / dlo - 1) * 100)}% over</small></div>
<div class="step s3"><p><b>Drive-off in ${esc(q.n)}</b> <span class="fig">${$(lo)} to ${$(hi)}</span></p><i class="dots"></i><i class="band"></i><small>+ ${$(lo - dlo)} tax, dealer fees and plates</small></div>
<p class="climb-axis" aria-hidden="true">${ticks.join('')}</p>
</div>`;
}

function home(html, {E, ST, car, drawings, v, DOC}){
  const by = code => ST.find(s => s.code === code), Q = Object.fromEntries(STICKER.map(c => [c, quote(E, car, by(c))])), tx = Q.TX;
  const list = driveOffs(E, car, ST), lo = c => list.find(s => s.code === c).lo;
  const trims = `${$(car.price)} to ${$(car.top)}`;
  html = versioned(html, v);
  for (const [k, t] of Object.entries({car:`${car.year} ${car.make} ${car.model}, base trim`, low:$(car.price), top:$(car.top), msrp:$(car.price), dest:$(car.dest), dealer:$(tx.o.dlo),
    taxl:tx.taxl, tax:tx.tax, doc:tx.doc, totl:`Drive-off in ${tx.n}`, total:tx.total, high:tx.high, trade:tx.trade})) html = text(html, k, t);
  html = region(html, 'states', STICKER.map((c, i) => { const q = Q[c]; return `<button type="button" data-st="${c}" aria-pressed="${!i}" aria-label="${c}, ${esc(q.n)}" data-n="${esc(q.n)}" data-s="${q.s}" data-taxl="${esc(q.taxl)}" data-tax="${q.tax}" data-doc="${q.doc}" data-total="${q.total}" data-high="${q.high}" data-trade="${esc(q.trade)}">${c}</button>`; }).join(''));
  html = region(html, 'climb', climb(car, tx));
  html = region(html, 'trims', trims);
  html = region(html, 'apart', $(list[list.length - 1].lo - list[0].lo));
  html = region(html, 'map', stateMap(list, {base:'tax/', caption:`${car.year} ${car.make} ${car.model}, base trim, bought at ${$(tx.o.dlo)}, with each state’s tax, typical dealer fees and about $350 for title and plates. Estimates; pick a state for its rule and the source.`}));
  html = region(html, 'table', '\n' + TABLE.map(by).sort((a, b) => lo(a.code) - lo(b.code)).map(s => `          <tr><td><a href="tax/${s.slug}/">${esc(s.name)}</a></td><td class="rule">${esc(taxWords(E, s))}</td><td class="rule">${s.rule.trade === 'none' ? 'No' : s.rule.trade === 'notax' ? 'No tax to reduce' : typeof s.rule.trade === 'number' ? 'Capped at ' + $(s.rule.trade) : 'Yes'}</td><td class="num">${$(s.st.doc)}</td><td class="num total">${$(lo(s.code))}</td></tr>`).join('\n') + '\n          ');
  html = region(html, 'basis', basis(E, TABLE.map(by), tx.o.dlo, DOC));
  html = region(html, 'drawings', drawings(['suv', 'moto', 'boat', 'plane']));
  return html;
}

module.exports = {home, versioned};
