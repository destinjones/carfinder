/* CarFinder drawn parts, the moving half (brand/site/graphics.css has the look). Two jobs:
     - a figure marked data-draw draws itself once, when it first scrolls into view. Figures already on screen, and every
       figure under prefers-reduced-motion, are simply there.
     - the state map reads out the tile under the pointer or the focus on its price scale.
   Nothing here is needed to read the page: the figures are complete HTML without it. */
(function () {
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var figs = document.querySelectorAll('[data-draw]');
  function seen(f) { f.classList.remove('wait'); setTimeout(function () { f.classList.add('done'); }, 1400); }
  if (!calm && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); seen(e.target); } });
    }, { rootMargin: '0px 0px -15% 0px', threshold: 0.15 });
    figs.forEach(function (f) {
      if (f.getBoundingClientRect().top < innerHeight * 0.85) return;
      f.classList.add('wait'); io.observe(f);
    });
  }
  document.querySelectorAll('.statemap').forEach(function (m) {
    var key = m.querySelector('.map-key'), now = m.querySelector('.map-now');
    if (!now) return;                                       // the trade-in map has a legend, not a scale
    function show(e) {
      var a = e.target.closest('.map a');
      if (!a) return key.classList.remove('on');
      key.style.setProperty('--x', a.dataset.x + '%');
      now.firstChild.data = a.dataset.t; now.lastChild.textContent = a.lastChild.textContent;
      var half = now.offsetWidth / 2, room = key.offsetWidth;   // over its mark, but never past the ends of the scale
      now.style.left = Math.max(half, Math.min(room - half, room * a.dataset.x / 100)) + 'px';
      key.classList.add('on');
    }
    m.addEventListener('pointerover', function (e) { if (e.pointerType === 'mouse') show(e); });
    m.addEventListener('pointerleave', function () { key.classList.remove('on'); });
    m.addEventListener('focusin', show);
    m.addEventListener('focusout', function () { key.classList.remove('on'); });
  });
})();
