// js/intro.js
//
// The first moment on the site: «Линия» (2026-12-15: the owner found the drawn marble of «Свет на
// камне» childish and asked for something calm and premium; of six quiet ones he picked «Линия»,
// with the name large: «надпись САЯНМРАМОР сделай побольше прям»). On the site's dark the name
// comes up, large; under it a thin warm line of light runs out from the middle, as the light strip
// under a stone bench in the hammam of the first screen, and glows; then a quiet line: what the
// company makes and since when. When the fonts and the first photo are ready, the words go and the
// dark lifts off the page. Nothing drawn, nothing flies: one name, one line of light.
//
// The earlier ones: .claude/concepts/intro/ (А «Хребет», Б «Полировка», В «Вырез»), «Свет на камне»
// in git before 2026-12-15, the six quiet ones on the branch intro-calm (concepts/intro-calm).
//
// In <head>, without defer, so the dark is there before the first paint. The letters of the name are
// outlines (the logo's Unbounded, weight 800), so no font has to load for them. The quiet line is in
// Montserrat and shows only once that font is there. Once a session in a tab: not on a way in from a
// page of this address, not back or on reload, not to an anchor, not with reduced motion. A press, a
// key or the wheel ends it at once, and it never stays past MAX_MS.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.SiteIntro = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const KEY = 'sayan-intro-seen';
  const NAME = 'САЯНМРАМОР';
  // Outlines in 1/1000 em, y down, the top of the capitals at 0; [path, advance]. The contours of
  // each letter are merged into one (skia-pathops), one clean edge per letter.
  const GLYPHS = {
    'А': ['M642.4 0H334.2L-1 750H247.2L304 614.8H672.6L729.4 750H977.6ZM594.5 429H382.1L488.3 176.2L594.5 429Z', 977],
    'М': ['M1190.6 0H831L628.4 519.6L424.4 0H64.8V750H286V204.2L511.6 750H743.8L969.4 202V750H1190.6Z', 1255],
    'Н': ['M64.8 0V750H297.6V470.8H649.2V750H882V0H649.2V265.2H297.6V0Z', 947],
    'О': ['M485.2 767.2Q620.4 767.2 721.8 718.2Q823.2 669.2 879.6 580.9Q936 492.6 936 375Q936 257.4 879.6 169.1Q823.2 80.8 721.8 31.8Q620.4 -17.2 485.2 -17.2Q350 -17.2 248.6 31.8Q147.2 80.8 90.8 169.1Q34.4 257.4 34.4 375Q34.4 492.6 90.8 580.9Q147.2 669.2 248.6 718.2Q350 767.2 485.2 767.2ZM485.2 559.6Q418.4 559.6 369.9 537.4Q321.4 515.2 295.3 473.8Q269.2 432.4 269.2 375Q269.2 317.6 295.3 276.2Q321.4 234.8 369.9 212.6Q418.4 190.4 485.2 190.4Q552.2 190.4 600.6 212.6Q649 234.8 675.1 276.2Q701.2 317.6 701.2 375Q701.2 432.4 675.1 473.8Q649 515.2 600.6 537.4Q552.2 559.6 485.2 559.6Z', 970],
    'Р': ['M493.8 0H64.8V750H297.6V531.6H493.8Q592.2 531.6 662.5 498.8Q732.8 466 769.9 406.1Q807 346.2 807 265.8Q807 185.4 769.9 125.5Q732.8 65.6 662.5 32.8Q592.2 0 493.8 0ZM297.6 348V183.6H479.2Q523.2 183.6 547.7 205Q572.2 226.4 572.2 265.8Q572.2 304.4 547.7 326.2Q523.2 348 479.2 348H297.6Z', 825],
    'С': ['M912.6 430.6H678.8Q669.4 475.4 642.9 506.1Q616.4 536.8 574 552.2Q531.6 567.6 474.8 567.6Q410.8 567.6 364.7 544.2Q318.6 520.8 294 477.8Q269.4 434.8 269.4 375Q269.4 315.2 294 271.8Q318.6 228.4 364.7 205.4Q410.8 182.4 474.8 182.4Q531.6 182.4 574 198.7Q616.4 215 642.9 245.6Q669.4 276.2 678.8 319.4H912.6Q901 218.4 843.3 142.8Q785.6 67.2 691.2 25Q596.8 -17.2 475 -17.2Q342.6 -17.2 243.6 31.8Q144.6 80.8 89.6 169.1Q34.6 257.4 34.6 375Q34.6 492.6 89.6 580.9Q144.6 669.2 243.6 718.2Q342.6 767.2 475 767.2Q596.8 767.2 691.2 725Q785.6 682.8 843.3 607.1Q901 531.4 912.6 430.6Z', 942],
    'Я': ['M225.6 470.8 23 750H290.4L472.5 490H574V750H806.8V0H336.8Q249 0 183.1 30.9Q117.2 61.8 80.5 116.7Q43.8 171.6 43.8 245.8Q43.8 318.4 80.5 372.4Q117.2 426.4 183.1 455.6Q203.3 464.5 225.6 470.8ZM574 327.2H371.8Q327.6 327.2 302.9 305.9Q278.2 284.6 278.2 245.8Q278.2 207 302.9 185.8Q327.6 164.6 371.8 164.6H574V327.2Z', 872],
  };

  const TRACKING = 140;           // the logo's own spacing (0.14em), not a wide-set wordmark
  const CAP = 750;
  const PAD = 20;                 // room around the letters in the name's svg, glyph units
  const DARK = '#0c0d0d';         // the site's dark (--bg-dark)
  const NAME_COLOUR = '#e9e7e1';  // --on-dark
  const QUIET = '#a3a89f';        // --on-dark-muted
  const LIGHT = '#ffe2c6';        // the warm light of the strips in the hammam photo
  const LINE = 'Изделия из натурального камня с 2014 года';   // index.html, «О компании»
  const EASE_SOFT = 'cubic-bezier(0.22, 0.68, 0.24, 1)';      // the site's own curve (--ease)
  const EASE_RUN = 'cubic-bezier(0.16, 1, 0.3, 1)';           // the light runs out fast, settles slow
  const EASE_FADE = 'cubic-bezier(0.65, 0, 0.35, 1)';
  // From the start, ms. The name, then the line of light, then the quiet line; the words go at HOLD
  // at the soonest (when the page is ready), then the dark lifts.
  const TIMELINE = { name: 150, nameMs: 1100, line: 650, lineMs: 1500, quiet: 1400, quietMs: 800, quietLate: 2300, hold: 2800, out: 450, fade: 900, cap: 3400 };
  const MAX_MS = 6500;

  function shouldPlay({ reduced, canAnimate, hash, navigationType, seen, fromThisAddress }) {
    return !reduced && !!canAnimate && !hash && navigationType !== 'back_forward' && navigationType !== 'reload' && !seen && !fromThisAddress;
  }

  // The letters of the name laid out in glyph units: x of each, the width of the whole.
  function layout() {
    let x = 0;
    const letters = NAME.split('').map(ch => {
      const at = x;
      x += GLYPHS[ch][1] + TRACKING;
      return { ch, x: at, adv: GLYPHS[ch][1], d: GLYPHS[ch][0] };
    });
    return { letters, units: x - TRACKING };
  }

  // How big things are on a w x h screen, css px: the name large (the owner: larger than the line,
  // clearly), the line of light a little more than half of it.
  function sizes(w) {
    const units = layout().units;
    const nameW = Math.min(640, w * (w < 600 ? 0.84 : 0.62));
    const fontSize = nameW / units * 1000;
    return { nameW, fontSize, capPx: CAP * fontSize / 1000, lineW: Math.round(nameW * 0.56) };
  }

  const STYLE = `
    #site-intro { position: fixed; top: 0; bottom: 0; left: 0; width: 100vw; z-index: 2147483000; overflow: hidden; cursor: default; -webkit-user-select: none; user-select: none; background: ${DARK}; }
    #site-intro svg { display: block; position: absolute; left: 0; top: 0; overflow: visible; fill: ${NAME_COLOUR}; opacity: 0; }
    #site-intro .si-light { position: absolute; height: 2px; border-radius: 2px; background: ${LIGHT}; transform: scaleX(0);
      box-shadow: 0 0 6px 1px rgba(255, 205, 160, 0.75), 0 0 22px 4px rgba(255, 170, 110, 0.35), 0 0 60px 10px rgba(255, 150, 90, 0.14); }
    #site-intro .si-quiet { position: absolute; left: 0; width: 100%; margin: 0; padding: 0 24px; box-sizing: border-box; text-align: center; text-wrap: balance; color: ${QUIET}; opacity: 0;
      font: 400 16px/1.5 Montserrat, 'Helvetica Neue', Arial, sans-serif; }
    @media (max-width: 560px) { #site-intro .si-quiet { font-size: 15px; } }
  `;

  const SVG = 'http://www.w3.org/2000/svg';
  function svgEl(doc, tag, attrs) {
    const node = doc.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(k => node.setAttribute(k, attrs[k]));
    return node;
  }
  function el(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function play(doc, win) {
    const root = doc.documentElement;
    const w = win.innerWidth, h = win.innerHeight;
    const T = TIMELINE;
    const S = sizes(w);

    const style = doc.createElement('style');
    style.textContent = STYLE;
    doc.head.appendChild(style);
    const box = el(doc, 'div');
    box.id = 'site-intro';
    box.setAttribute('aria-hidden', 'true');

    const timers = [];
    const later = (fn, ms) => timers.push(win.setTimeout(fn, ms));
    let ended = false, leaving = false;

    // ---- the name, the line of light, the quiet line, one under another round the middle
    const scale = S.fontSize / 1000;
    const lay = layout();
    const name = svgEl(doc, 'svg', {
      viewBox: (-PAD) + ' ' + (-PAD) + ' ' + (lay.units + PAD * 2) + ' ' + (CAP + PAD * 2),
      width: (lay.units + PAD * 2) * scale, height: (CAP + PAD * 2) * scale,
    });
    const nameTop = Math.round(h * 0.44 - S.capPx / 2);
    name.style.transform = 'translate(' + ((w - S.nameW) / 2 - PAD * scale) + 'px,' + (nameTop - PAD * scale) + 'px)';
    lay.letters.forEach(l => name.appendChild(svgEl(doc, 'path', { d: l.d, transform: 'translate(' + l.x + ' 0)' })));
    box.appendChild(name);

    const lineTop = Math.round(nameTop + S.capPx + Math.max(22, S.fontSize * 0.55));
    const light = el(doc, 'div', 'si-light');
    light.style.cssText = 'left:' + Math.round((w - S.lineW) / 2) + 'px;top:' + lineTop + 'px;width:' + S.lineW + 'px';
    box.appendChild(light);

    const quiet = el(doc, 'p', 'si-quiet', LINE);
    quiet.style.top = (lineTop + Math.max(20, S.fontSize * 0.45)) + 'px';
    box.appendChild(quiet);

    root.classList.add('si-on');
    root.appendChild(box);

    // The page and the font of the quiet line: once the document is there.
    const dom = doc.readyState === 'loading' ? new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true })) : Promise.resolve();
    const fontOf = (spec, text) => (doc.fonts && doc.fonts.load ? doc.fonts.load(spec, text) : Promise.resolve()).catch(() => null);
    const quietFont = dom.then(() => fontOf('400 16px Montserrat', LINE));
    const ready = dom.then(() => {
      const wait = [fontOf('800 16px Unbounded', 'САЯН'), fontOf('700 16px Unbounded', 'Изделия'), fontOf('400 16px Montserrat', 'Изделия')];
      const hero = doc.querySelector('.home-hero-picture img');
      if (hero && hero.decode) wait.push(hero.decode().catch(() => null));
      return Promise.all(wait);
    });

    // ---- the show
    const t0 = win.performance.now();
    later(() => name.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.nameMs, easing: EASE_SOFT, fill: 'both' }), T.name);
    later(() => light.animate([{ transform: 'scaleX(0)', opacity: 0.4 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: T.lineMs, easing: EASE_RUN, fill: 'both' }), T.line);
    // the quiet line only in its own font: if that is late, without it
    let quietTime = false, quietReady = false;
    const showQuiet = () => {
      if (!quietTime || !quietReady || ended || leaving) return;
      if (win.performance.now() - t0 > T.quietLate) return;
      quiet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.quietMs, easing: EASE_SOFT, fill: 'both' });
    };
    quietFont.then(() => { quietReady = true; showQuiet(); });
    later(() => { quietTime = true; showQuiet(); }, T.quiet);
    const held = new Promise(resolve => later(resolve, T.hold));
    Promise.all([ready, held]).then(leave);
    later(leave, T.cap);

    // ---- the end
    const listeners = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pagehide'];
    const remove = () => {
      box.remove();
      style.remove();
      root.classList.remove('si-on');
    };
    const end = () => {
      if (ended) return;
      ended = true;
      timers.forEach(t => win.clearTimeout(t));
      listeners.forEach(type => win.removeEventListener(type, cut, true));
      win.removeEventListener('resize', onResize);
    };
    // Cut short: it steps aside at once. The press that did it does not reach what lay under the dark.
    function cut() {
      if (ended) return;
      end();
      box.style.pointerEvents = 'none';
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'both' }).onfinish = remove;
    }
    function onResize() { if (Math.abs(win.innerWidth - w) > 2) cut(); }
    listeners.forEach(type => win.addEventListener(type, cut, { capture: true, passive: true }));
    win.addEventListener('resize', onResize);

    // ---- the words go, then the dark lifts off the page
    function leave() {
      if (leaving || ended) return;
      leaving = true;
      [name, light, quiet].forEach(n => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.out, easing: 'ease-in', fill: 'forwards', composite: 'replace' }));
      later(() => {
        box.style.pointerEvents = 'none';
        box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T.fade, easing: EASE_FADE, fill: 'both' });
      }, T.out * 0.6);
      later(() => { end(); remove(); }, T.out * 0.6 + T.fade + 30);
    }

    later(cut, MAX_MS);
  }

  function start(doc, win) {
    let seen = false;
    try {
      seen = !!win.sessionStorage.getItem(KEY);
      win.sessionStorage.setItem(KEY, '1');
    } catch (e) { /* no storage: the way in from this address still stops it repeating */ }
    const navigation = win.performance && win.performance.getEntriesByType ? win.performance.getEntriesByType('navigation')[0] : null;
    if (!shouldPlay({
      reduced: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
      canAnimate: typeof win.Element !== 'undefined' && !!win.Element.prototype.animate,
      hash: win.location.hash,
      navigationType: navigation && navigation.type,
      seen,
      fromThisAddress: doc.referrer.indexOf(win.location.origin + '/') === 0,
    })) return;
    try {
      play(doc, win);
    } catch (e) {
      const left = doc.getElementById('site-intro');
      if (left) left.remove();
      doc.documentElement.classList.remove('si-on');
    }
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined') start(document, window);

  return { GLYPHS, NAME, TIMELINE, MAX_MS, shouldPlay, layout, sizes };
});
