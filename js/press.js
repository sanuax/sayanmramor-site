// js/press.js
//
// The press of the buttons of the first screen, of the map and of the header (on every page), «как у Apple» (the owner, 2026-12-17,
// from a video of five small things). The shape is in css/site.css: round, letters a little tighter,
// a thin light line on top. Here the touch:
//  - pressed, the button grows, by about 10 px on each side, so it shows round the finger instead of
//    hiding under it (an ordinary one shrinks);
//  - it gets there on a spring, not in one jump: it overshoots a little and settles;
//  - a soft light lies under the finger and follows it;
//  - dragged, the button leans after the hand, at most 8 px, longer along the pull and a little lower;
//  - let go, it springs back.
// Nothing of this with reduced motion: there the buttons keep their plain press.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.SitePress = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const SELECTOR = '.home-hero .home-actions .btn, .contacts-actions .btn, .site-header-actions .btn';
  const GROW_PX = 8;           // on each side (the video's 10 felt too much in the hand)
  const GROW_MAX = 1.1;
  const LEAN = 8;              // px at most, after the hand
  const LEAN_SOFT = 90;        // px of drag for most of the lean
  const STRETCH = 0.05;        // how much longer along a sideways pull
  // The spring, per second: soft (12 rad/s) and well damped (0.7): one small swing past and home.
  // The video's numbers were per frame; read per ms the first try was 16 times too quick, a tremble.
  const OMEGA = 12, ZETA = 0.7;
  const K = OMEGA * OMEGA, D = 2 * ZETA * OMEGA;

  function growFor(width) {
    if (!(width > 0)) return 1;
    return Math.min(GROW_MAX, (width + GROW_PX * 2) / width);
  }

  // One step of the spring towards `to`, dt ms, worked in steps of 1 ms so the frame rate does not
  // change the path.
  function springStep(state, to, dt) {
    let x = state.x, v = state.v;
    for (let i = 0; i < Math.round(dt); i++) {   // v per second, steps of 1 ms
      v += ((to - x) * K - v * D) * 0.001;
      x += v * 0.001;
    }
    return { x, v };
  }

  // How far the button leans after a drag of dx, dy px from where it was pressed.
  function pull(dx, dy) {
    const tx = Math.tanh(dx / LEAN_SOFT), ty = Math.tanh(dy / LEAN_SOFT);
    return { x: LEAN * tx || 0, y: LEAN * 0.6 * ty || 0, long: 1 + STRETCH * Math.abs(tx) };
  }

  function attach(button, win) {
    button.setAttribute('data-press', '');
    // a held link is not the browser's to drag away: the hand stays with the button
    button.setAttribute('draggable', 'false');
    button.addEventListener('dragstart', e => e.preventDefault());
    const s = { grow: { x: 1, v: 0 }, long: { x: 1, v: 0 }, tx: { x: 0, v: 0 }, ty: { x: 0, v: 0 } };
    const to = { grow: 1, long: 1, tx: 0, ty: 0 };
    let frame = 0, last = 0, start = null, box = null;

    const light = (e) => {
      button.style.setProperty('--px', (e.clientX - box.left) + 'px');
      button.style.setProperty('--py', (e.clientY - box.top) + 'px');
    };
    const tick = (now) => {
      const dt = Math.min(48, now - (last || now - 16));
      last = now;
      let moving = false;
      Object.keys(s).forEach(k => {
        s[k] = springStep(s[k], to[k], dt);
        if (Math.abs(s[k].x - to[k]) > 0.0005 || Math.abs(s[k].v) > 0.0005) moving = true;
      });
      button.style.scale = (s.grow.x * s.long.x).toFixed(4) + ' ' + (s.grow.x / s.long.x).toFixed(4);
      button.style.translate = s.tx.x.toFixed(2) + 'px ' + s.ty.x.toFixed(2) + 'px';
      if (moving) frame = win.requestAnimationFrame(tick);
      else {
        frame = 0; last = 0;
        if (!start) { button.style.scale = ''; button.style.translate = ''; }
      }
    };
    const run = () => { if (!frame) frame = win.requestAnimationFrame(tick); };

    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      // the size and place as it stands at rest, before the spring moves it
      box = { left: button.getBoundingClientRect().left - s.tx.x, top: button.getBoundingClientRect().top - s.ty.x };
      box.left += (button.getBoundingClientRect().width - button.offsetWidth) / 2;
      box.top += (button.getBoundingClientRect().height - button.offsetHeight) / 2;
      start = { x: e.clientX, y: e.clientY, far: false };
      try { button.setPointerCapture(e.pointerId); } catch (err) { /* the press still works without */ }
      light(e);
      button.setAttribute('data-pressed', '');
      to.grow = growFor(button.offsetWidth);
      run();
    });
    button.addEventListener('pointermove', (e) => {
      if (!start) return;
      light(e);
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 60) start.far = true;
      const p = pull(dx, dy);
      to.tx = p.x; to.ty = p.y; to.long = p.long;
      run();
    });
    // pulled well away and let go: that was play, not a choice; the link stays where it is
    let played = false;
    button.addEventListener('click', e => { if (played) { e.preventDefault(); played = false; } }, true);
    const release = (e) => {
      if (!start) return;
      played = !!(e && e.type === 'pointerup' && start.far);
      start = null;
      button.removeAttribute('data-pressed');
      to.grow = 1; to.long = 1; to.tx = 0; to.ty = 0;
      run();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => button.addEventListener(type, release));
    win.addEventListener('blur', () => release());
  }

  function start(doc, win) {
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('scale' in doc.documentElement.style) || !('translate' in doc.documentElement.style)) return;
    doc.querySelectorAll(SELECTOR).forEach(b => attach(b, win));
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start(document, window), { once: true });
    else start(document, window);
  }

  return { growFor, springStep, pull, SELECTOR };
});
