/* CarFinder site script, on every page but the app: the theme toggle, the menu's scroll position on a phone, and
   rollFigure() for a figure that changes. The stored choice is localStorage "cf_theme" holding a JSON string
   ("light" or "dark"), the same key and encoding the app's save() helper uses. Pages also carry a two-line inline copy
   of the read in <head> so the stored theme applies before first paint. */
(function () {
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function current() {
    var t = root.getAttribute('data-theme');
    if (t === 'light' || t === 'dark') return t;
    return mq && mq.matches ? 'dark' : 'light';
  }
  function label(btn) {
    var next = current() === 'dark' ? 'light' : 'dark';
    btn.setAttribute('aria-label', 'Switch to ' + next + ' theme');
    btn.setAttribute('title', 'Switch to ' + next + ' theme');
  }
  var meta = document.querySelectorAll('meta[name="theme-color"]');
  function syncMeta() {
    var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (root.hasAttribute('data-theme')) for (var i = 0; i < meta.length; i++) meta[i].setAttribute('content', bg);
  }
  var btns = document.querySelectorAll('.theme-toggle, .theme');
  for (var i = 0; i < btns.length; i++) {
    btns[i].hidden = false; label(btns[i]);
    btns[i].addEventListener('click', function () { spread(this, turn); });
  }
  syncMeta();
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { for (var k = 0; k < btns.length; k++) label(btns[k]); });
  // on a phone the menu scrolls sideways: start it at this page's entry
  var here = document.querySelector('.site-nav [aria-current]'), box = here && (here.closest('.links') || here.closest('.site-nav'));
  if (box && box.scrollWidth > box.clientWidth) box.scrollLeft = here.getBoundingClientRect().left - box.getBoundingClientRect().left - 16;
  function turn() {
    var next = current() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('cf_theme', JSON.stringify(next)); } catch (e) {}
    for (var j = 0; j < btns.length; j++) label(btns[j]);
    syncMeta();
  }
  function calm() { return document.visibilityState === 'hidden' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  // the other theme spreads from the toggle where the browser can do it, and switches at once where it cannot
  function spread(btn, change) {
    if (!document.startViewTransition || calm()) return change();
    var r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    var far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('inking');
    var v = document.startViewTransition(change);
    v.ready.then(function () {
      root.animate({ clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + far + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(function () {});
    v.finished.finally(function () { root.classList.remove('inking'); });
  }
  // the new text is in the page at once; for half a second a hidden copy on top draws the characters that changed
  window.rollFigure = function (el, was) {
    var now = Array.from(el.textContent), old = Array.from(was || ''), n = Math.max(now.length, old.length), k = 0;
    if (calm() || !was || now.join('') === was) return;
    var over = document.createElement('span');
    over.className = 'roll'; over.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < n; i++) {
      var d = document.createElement('i'), a = old[i] || '', b = now[i] || '';
      d.dataset.a = a; d.dataset.b = b || a;
      if (!b) d.className = 'go'; else if (a !== b) { d.className = 'ch'; d.style.setProperty('--i', k++); }
      over.append(d);
    }
    over.style.color = getComputedStyle(el).color;
    el.classList.add('rolling'); el.append(over);
    setTimeout(function () { if (over.isConnected) el.classList.remove('rolling'); over.remove(); }, 620);
  };
})();
