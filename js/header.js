(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.SiteHeader = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  // The header works without this script: «Изделия» and «Шоурум» are native
  // <details>, the links are plain anchors. The script only adds what a
  // <details> does not do by itself -- one panel open at a time; closing it
  // with Esc, with a click outside it, or when focus leaves it; folding it up
  // instead of cutting it off (a closed <details> hides its content at once, so
  // the panel is kept open while it folds) -- the one line under the row that
  // travels to the item under the pointer (and rests under the current
  // section), and, under MOBILE_QUERY, the menu button.
  const MOBILE_QUERY = '(max-width: 1000px)';
  const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
  const FOLD_MS = 260;   // a little longer than the fold (0.18 s): the fallback when no animationend comes
  // The phone capsule uncovering the menu and covering it back up, as an iOS sheet moves: the
  // drawer curve, a large surface given a little longer (2026-12-10, the owner: «коряво
  // раскрывается, не плавно» -- the old ease ran 90 % of the way in the first half).
  const MENU_OPEN_MS = 420;
  const MENU_CLOSE_MS = 280;
  const MENU_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

  // «Изделия» with the groups' photographs (2026-10-20, the owner: «переноси на сайт»). Built on
  // the panel's own markup -- the groups, their titles, their links -- so the configurator's copy
  // of the header gets it too. On a wide screen: how many directions each group has, and on the
  // right the photograph of the group under the pointer (or the keyboard), resting on the group of
  // the page you are on. On a phone: a row per group (its photograph, its name, its directions in
  // a line) that opens the group's own screen -- «Все изделия» back, its photograph, its
  // directions; a group of one page («Фасады») goes straight there.
  const NAV_PHOTOS = { 'Лестницы и ступени': 'stairs', 'Интерьер': 'interior', 'Кухня и ванная': 'kitchen', 'Фасады': 'facade', 'Спа и бассейны': 'spa' };
  const NAV_NOTES = { 'Фасады': 'Облицовка фасада камнем' };
  const NAV_ASSETS = '/sayanmramor-site/assets/nav/';
  const BACK_MS = 400;   // the rows' way back in (0.34 s), then the class goes
  // The places under «Изделия» in the phone menu (2026-11-03, the owner): «Камень» and «Готовые
  // изделия» as two tiles with a photograph, «Контакты» as a row with a strip of the brand green.
  // Built inside the links themselves, so the wide capsule still shows just their names.
  const NAV_PLACES = {
    'Камень': { photo: 't-kamen.webp', note: 'Мрамор, оникс, кварцит, гранит' },
    'Готовые изделия': { photo: 't-katalog.webp', note: 'Ванны, столы, консоли, вазы' },
    'Работы': { photo: 't-raboty.webp', row: true, note: 'Лестницы, камины, кухни, ванные' },
    'Контакты': { note: 'Ивантеевка, +7 (495) 215-51-45' },
  };
  // The bottom inset of a computed inset() clip: «inset(0px 0px 312.5px round 28px)» -> 312.5.
  function clipCut(value) {
    const m = /inset\(([^)]*?)(?:\s+round\b|\))/.exec(value || '');
    if (!m) return null;
    const v = m[1].trim().split(/\s+/).map(parseFloat);
    const b = v.length >= 3 ? v[2] : v[0];
    return Number.isFinite(b) ? b : null;
  }
  function directions(n) {
    const d = n % 10, h = n % 100;
    return n + ' ' + (d === 1 && h !== 11 ? 'направление' : d >= 2 && d <= 4 && (h < 10 || h >= 20) ? 'направления' : 'направлений');
  }

  function initProducts(doc, win, header, mq) {
    const drop = header.querySelector('.nav-products');
    const panel = drop && drop.querySelector ? drop.querySelector('.nav-panel') : null;
    if (!panel || !doc.createElement) return null;
    const groups = [...drop.querySelectorAll('.nav-group')].map(el => {
      const titleEl = el.querySelector('.nav-group-title');
      const name = titleEl ? titleEl.textContent.trim() : '';
      return { el, titleEl, name, slug: NAV_PHOTOS[name], links: [...el.querySelectorAll('a')] };
    }).filter(g => g.slug && g.links.length);
    if (!groups.length) return null;
    const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const photo = (file, w, h) => {
      const i = make('img');
      i.src = NAV_ASSETS + file; i.alt = ''; i.width = w; i.height = h; i.loading = 'lazy'; i.decoding = 'async';
      return i;
    };
    const single = g => g.links.length === 1;
    const noteOf = g => NAV_NOTES[g.name] || g.links.map(a => a.textContent.trim()).join(' · ');

    // Wide screen: the counts and the photograph.
    const shot = make('figure', 'nav-shot');
    shot.setAttribute('aria-hidden', 'true');
    const shots = groups.map(g => shot.appendChild(photo('p-' + g.slug + '.webp', 640, 800)));
    const caption = make('figcaption'), capTitle = make('p', 'nav-shot-title'), capNote = make('p', 'nav-shot-note');
    caption.append(capTitle, capNote);
    shot.appendChild(caption);
    panel.appendChild(shot);
    // Under the rows, for those who need their own size: the ready-made pieces and the
    // configurator (not the configurator's own link on the configurator).
    const foot = make('div', 'nav-panel-foot');
    foot.appendChild(make('p', null, 'Нужен свой размер или форма?'));
    const where = win.location && win.location.pathname ? win.location.pathname : '';
    [['Готовые изделия', '/sayanmramor-site/katalog.html'], ['Создать изделие', '/sayanmramor-calculator/sayanmramor-calculator.html']].forEach(([text, href]) => {
      if (where === href) return;
      const a = make('a', null, text);
      a.href = href;
      foot.appendChild(a);
    });
    panel.appendChild(foot);
    let shown = -1;
    function show(k) {
      if (k === shown) return;
      shown = k;
      groups.forEach((g, i) => { g.el.classList.toggle('is-on', i === k); shots[i].classList.toggle('is-on', i === k); });
      capTitle.textContent = groups[k].name;
      capNote.textContent = noteOf(groups[k]);
    }
    const here = groups.findIndex(g => g.links.some(a => a.classList.contains('active')));
    const rest = () => show(here >= 0 ? here : 0);

    // Phone: the rows and the groups' screens.
    const nav = header.querySelector('.site-nav');
    let open = -1, backTimer = null;
    // Focus moves into a group's screen and back only for the keyboard: after a tap Safari drew it
    // as the keyboard ring (2026-11-12, the owner).
    function openGroup(k, focus) {
      open = k;
      if (backTimer) { win.clearTimeout(backTimer); backTimer = null; }
      drop.classList.remove('is-back');
      groups.forEach((g, i) => g.el.classList.toggle('is-detail', i === k));
      header.classList.add('menu-detail');
      groups[k].row.setAttribute('aria-expanded', 'true');
      if (nav) nav.scrollTop = 0;
      const back = groups[k].el.querySelector('.nav-group-back');
      if (back && focus) back.focus({ preventScroll: true });
    }
    function closeGroup(returnFocus, focus) {
      if (open < 0) return;
      const g = groups[open];
      open = -1;
      header.classList.remove('menu-detail');
      groups.forEach(x => x.el.classList.remove('is-detail'));
      g.row.setAttribute('aria-expanded', 'false');
      if (!returnFocus) return;
      drop.classList.add('is-back');
      backTimer = win.setTimeout(() => { drop.classList.remove('is-back'); backTimer = null; }, BACK_MS);
      if (focus !== false) g.row.focus({ preventScroll: true });
    }

    groups.forEach((g, k) => {
      if (!single(g)) {
        const count = make('span', 'nav-group-count', String(g.links.length));
        count.setAttribute('aria-hidden', 'true');
        g.titleEl.appendChild(count);
      }
      g.el.addEventListener('mouseenter', () => { if (!mq.matches) show(k); });
      g.el.addEventListener('focusin', () => { if (!mq.matches) show(k); });

      const link = g.links[0];
      // A group of one page: its title already names it, so its link says where it goes.
      if (single(g) && link.textContent.trim() === g.name) link.textContent = 'Смотреть работы';
      const row = make(single(g) ? 'a' : 'button', 'nav-group-row');
      if (single(g)) {
        row.href = link.getAttribute('href');
        if (link.classList.contains('active')) { row.classList.add('active'); row.setAttribute('aria-current', 'page'); }
      } else {
        row.type = 'button';
        row.setAttribute('aria-expanded', 'false');
        row.addEventListener('click', e => openGroup(k, e.detail === 0));
      }
      const text = make('span');
      text.append(make('span', 'nav-group-row-name', g.name), make('span', 'nav-group-row-note', noteOf(g)));
      row.append(photo('t-' + g.slug + '.webp', 60, 60), text);
      g.row = row;
      g.el.insertBefore(row, g.el.firstChild);
      if (single(g)) return;
      const head = make('div', 'nav-group-head');
      const back = make('button', 'nav-group-back', 'Все изделия');
      back.type = 'button';
      back.addEventListener('click', e => closeGroup(true, e.detail === 0));
      const hero = make('figure', 'nav-group-hero'), heroCaption = make('figcaption');
      heroCaption.append(make('p', 'nav-group-hero-title', g.name), make('p', 'nav-group-hero-note', directions(g.links.length)));
      hero.append(photo('w-' + g.slug + '.webp', 800, 500), heroCaption);
      head.append(back, hero);
      g.el.insertBefore(head, g.titleEl);
    });
    drop.addEventListener('toggle', () => { if (drop.open && !mq.matches) rest(); });
    // A swipe to the right on a group's screen goes back, as on a phone's own screens.
    if (nav) {
      let sx = null, sy = 0;
      nav.addEventListener('touchstart', e => { const t = e.touches[0]; sx = open >= 0 && e.touches.length === 1 ? t.clientX : null; sy = t.clientY; }, { passive: true });
      nav.addEventListener('touchend', e => {
        if (sx === null) return;
        const t = e.changedTouches[0];
        if (t.clientX - sx > 70 && Math.abs(t.clientY - sy) < 40) closeGroup(true, false);
        sx = null;
      }, { passive: true });
    }
    rest();
    drop.classList.add('is-rich');
    return { show, openGroup, closeGroup, inGroup: () => open >= 0 };
  }

  function initPlaces(doc, header) {
    if (!doc.createElement || !header.querySelectorAll) return;
    const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    [...header.querySelectorAll('.site-nav > a')].forEach(a => {
      const name = a.textContent.trim(), place = NAV_PLACES[name];
      if (!place) return;
      a.textContent = '';
      const tile = place.photo && !place.row;
      a.classList.add('nav-place', tile ? 'is-tile' : 'is-row');
      if (place.photo) {
        const i = make('img', 'nav-place-pic');
        i.src = NAV_ASSETS + place.photo; i.alt = ''; i.width = tile ? 440 : 168; i.height = tile ? 476 : 168; i.loading = 'lazy'; i.decoding = 'async';
        a.append(i);
      } else {
        a.append(make('span', 'nav-place-pic'));
      }
      const text = make('span', 'nav-place-text');
      text.append(make('span', 'nav-place-name', name), make('span', 'nav-place-note', place.note));
      a.append(text);
    });
  }

  function init(doc, win) {
    const header = doc.querySelector('.site-header');
    if (!header) return null;
    initPlaces(doc, header);
    const drops = header.querySelectorAll ? [...header.querySelectorAll('.nav-drop')] : [];
    const toggle = header.querySelector('.nav-toggle');
    const mq = win.matchMedia ? win.matchMedia(MOBILE_QUERY) : { matches: false };
    const reduced = () => !!(win.matchMedia && win.matchMedia(REDUCED_QUERY).matches);
    const root = doc.documentElement;
    const summaryOf = drop => drop.querySelector('summary');
    const products = initProducts(doc, win, header, mq);
    const folding = new Map();   // drop -> its pending fold's timer

    let menuAnim = null;       // the capsule's running open / close
    let menuClosing = false;   // folding back up: still drawn open, already closed
    function menuOpen() { return header.classList.contains('menu-open') && !menuClosing; }

    function stopFold(drop) {
      if (!folding.has(drop)) return;
      if (win.clearTimeout) win.clearTimeout(folding.get(drop));
      folding.delete(drop);
      drop.classList.toggle('is-closing', false);
    }

    // Close one panel: on a wide screen it folds up first, then the <details> closes.
    function closePanel(drop, returnFocus) {
      if (!drop || !drop.open || folding.has(drop)) return;
      if (returnFocus && summaryOf(drop)) summaryOf(drop).focus();
      const panel = drop.querySelector('.nav-panel');
      if (mq.matches || reduced() || !panel || !win.setTimeout) { drop.open = false; return; }
      const done = () => { if (!folding.has(drop)) return; stopFold(drop); drop.open = false; };
      drop.classList.toggle('is-closing', true);
      folding.set(drop, win.setTimeout(done, FOLD_MS));
      if (panel.addEventListener) panel.addEventListener('animationend', done, { once: true });
    }
    const closeOthers = keep => drops.forEach(d => { if (d !== keep) closePanel(d, false); });

    function setLock(open) {
      root.classList.toggle('menu-lock', open);
      if (toggle) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Меню');
      }
    }
    // The open capsule lies over the page instead of pushing it (the owner, 2026-10-19):
    // as much as it grows, its bottom margin takes back, so its place in the page stays
    // the closed capsule's and nothing under it moves.
    // Where the next block is pulled up under the capsule by a negative margin of its own
    // (the home page's hero), the two margins collapse into the larger, not the sum: what
    // the page then still moves is measured once (pull) and taken back too.
    let closedH = 0, pull = 0;
    const heightOf = () => (header.getBoundingClientRect ? header.getBoundingClientRect().height : 0);
    const pageTop = el => el.getBoundingClientRect().top + (win.pageYOffset || 0);
    const marginFor = h => Math.min(0, closedH - h - pull);
    const overlay = h => { if (header.style) header.style.marginBottom = h > closedH ? marginFor(h) + 'px' : ''; };
    function applyMenu(open) {
      const opening = open && !header.classList.contains('menu-open');
      const next = opening && header.nextElementSibling && header.nextElementSibling.getBoundingClientRect ? header.nextElementSibling : null;
      const before = next ? pageTop(next) : 0;
      if (opening) { closedH = heightOf(); pull = 0; }
      header.classList.toggle('menu-open', open);
      setLock(open);
      if (!open && products) products.closeGroup(false);
      // In the open menu every panel is shown (no second tap); closed, they rest.
      drops.forEach(d => { stopFold(d); d.open = open; });
      overlay(open ? heightOf() : 0);
      if (next) { pull = pageTop(next) - before; overlay(heightOf()); }
    }

    // On a phone the capsule opens down into the menu and folds back up (the owner,
    // 2026-10-19). No height moves (2026-10-24, the owner): that laid the page out again in
    // every frame. The capsule stands at its open size at once, and a clip rounded as the
    // capsule uncovers it from its closed height down -- and covers it back up -- so a frame
    // is only drawn. Closing, the menu stays drawn until the clip is up; the page is unlocked
    // at once, so an anchor in the menu scrolls. A tap mid-way turns it round from where it is.
    function setMenu(open) {
      const animate = open !== menuOpen() && mq.matches && !reduced() && !!header.animate && !!header.getBoundingClientRect;
      const cut = animate && menuAnim && win.getComputedStyle ? clipCut(win.getComputedStyle(header).clipPath) : null;
      if (menuAnim) { menuAnim.onfinish = null; menuAnim.cancel(); menuAnim = null; }
      const settle = () => { menuClosing = false; header.classList.toggle('menu-closing', false); header.classList.toggle('menu-anim', false); };
      if (!animate) { settle(); applyMenu(open); return; }
      header.classList.toggle('menu-anim', true);
      if (open) {
        menuClosing = false;
        header.classList.toggle('menu-closing', false);
        applyMenu(true);
      } else {
        menuClosing = true;
        header.classList.toggle('menu-closing', true);
        header.classList.toggle('menu-open', false);   // measured closed, drawn open
        closedH = heightOf();
        header.classList.toggle('menu-open', true);
        setLock(false);
      }
      // The open capsule's margin already takes back its height, so the page under it never
      // moves; the clip is held at its end until the menu has settled, so no frame shows it open again.
      const full = Math.max(0, heightOf() - closedH);
      const from = cut != null ? Math.min(full, cut) : (open ? full : 0), to = open ? 0 : full;
      const round = win.getComputedStyle ? win.getComputedStyle(header).borderTopLeftRadius : '28px';
      const frame = c => ({ clipPath: 'inset(0 0 ' + c + 'px 0 round ' + round + ')' });
      const ms = (open ? MENU_OPEN_MS : MENU_CLOSE_MS) * (full ? Math.abs(to - from) / full : 1);   // turned round mid-way: only the rest of the way
      const anim = header.animate([frame(from), frame(to)], { duration: ms, easing: MENU_EASE, fill: 'forwards' });
      anim.onfinish = () => { menuAnim = null; settle(); if (!open) applyMenu(false); anim.cancel(); };
      menuAnim = anim;
    }

    // The panels' names are buttons only on a wide screen: in the mobile menu they are headings.
    function syncMode() {
      drops.forEach(d => {
        const s = summaryOf(d);
        if (!s) return;
        if (mq.matches) s.setAttribute('tabindex', '-1'); else s.removeAttribute('tabindex');
      });
      if (!mq.matches && menuOpen()) setMenu(false);
      if (!mq.matches && products) products.closeGroup(false);
    }

    drops.forEach(drop => {
      const summary = summaryOf(drop);
      if (summary) {
        summary.addEventListener('click', e => {
          if (mq.matches) { e.preventDefault(); return; }
          if (folding.has(drop)) { e.preventDefault(); stopFold(drop); return; }   // caught while folding: it stays open
          if (drop.open) { e.preventDefault(); closePanel(drop, false); return; }
          closeOthers(drop);                                                        // opening: the other panel folds away
        });
      }
      drop.addEventListener('focusout', e => {
        if (!mq.matches && e.relatedTarget && !drop.contains(e.relatedTarget)) closePanel(drop, false);
      });
    });
    if (toggle) {
      toggle.addEventListener('click', e => {
        const open = !menuOpen();
        setMenu(open);
        // Focus goes to the first row only when the menu was opened from the keyboard (a key press
        // clicks with detail 0). After a tap Safari drew that focus as the keyboard ring around
        // «Лестницы и ступени» until the next touch (2026-11-12, the owner).
        if (open && e.detail === 0) {
          const first = header.querySelector('.nav-group-row') || header.querySelector('.nav-group a');
          if (first) first.focus({ preventScroll: true });
        }
      });
    }
    // A link inside the menu leaves the page -- or, for an anchor on this page, must not leave the menu on top of it.
    header.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('.site-nav a, .site-header-actions a');
      if (a && menuOpen()) setMenu(false);
    });
    doc.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (menuOpen() && products && products.inGroup()) { products.closeGroup(true); return; }
      if (menuOpen()) { setMenu(false); if (toggle) toggle.focus(); return; }
      if (menuClosing) return;   // the menu's panels go with it
      drops.forEach(d => { if (d.open) closePanel(d, true); });
    });
    doc.addEventListener('click', e => {
      if (mq.matches) return;
      drops.forEach(d => { if (d.open && !d.contains(e.target)) closePanel(d, false); });
    });
    // A turned phone: the open menu takes a new height, its margin follows.
    if (win.addEventListener) win.addEventListener('resize', () => { if (menuOpen() && !menuAnim) overlay(heightOf()); });
    initTone(doc, win, header);
    initLens(doc, win, header);
    const indicator = initIndicator(doc, win, header, mq);
    const onModeChange = () => { syncMode(); if (indicator) indicator.rest(); };
    if (mq.addEventListener) mq.addEventListener('change', onModeChange); else if (mq.addListener) mq.addListener(onModeChange);
    syncMode();
    return { setMenu, closePanel, indicator };
  }

  // The glass takes the tone of the page under it (2026-11-07, the owner: «как в Telegram»):
  // three points along the capsule's middle line; at each, the first thing under the capsule
  // that shows a colour decides -- a photo by its own brightness there (drawn once into a small
  // canvas; same-origin files), else a solid enough background. Two dark of three: .is-on-dark.
  function luminance(css) {
    const m = String(css || '').match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    const [r, g, b, a = 1] = m.map(Number);
    if (a < 0.5) return null;
    const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  const DARK_ENTER = 0.18;
  const DARK_EXIT = 0.25;
  const TONE_HOLD = 300;
  function initTone(doc, win, header) {
    if (!doc.elementsFromPoint || !win.getComputedStyle || !win.requestAnimationFrame || !win.addEventListener) return null;
    const shots = new Map();
    let raf = 0, isDark = false, first = true, hold = 0, ripe = false;
    const ask = () => { if (!raf) raf = win.requestAnimationFrame(check); };
    function sample(data, fx, fy) {
      const px = Math.min(23, Math.max(0, Math.floor(fx * 24))), py = Math.min(23, Math.max(0, Math.floor(fy * 24)));
      let sum = 0, n = 0;
      for (let x = Math.max(0, px - 2); x <= Math.min(23, px + 2); x++) {
        const i = (py * 24 + x) * 4;
        sum += luminance(`rgb(${data[i]},${data[i + 1]},${data[i + 2]})`); n++;
      }
      return sum / n;
    }
    function picture(src, fx, fy, imgEl) {
      let s = shots.get(src);
      if (!s) {
        s = { data: null };
        shots.set(src, s);
        // Sample already-decoded <img> synchronously so scrolling onto a photo never flashes the
        // parent's background colour for 1-2 frames while a duplicate Image() loads.
        if (imgEl && imgEl.complete && imgEl.naturalWidth) {
          try {
            const c = doc.createElement('canvas'); c.width = c.height = 24;
            const g = c.getContext('2d'); g.drawImage(imgEl, 0, 0, 24, 24);
            s.data = g.getImageData(0, 0, 24, 24).data;
            return sample(s.data, fx, fy);
          } catch (e) { s.data = null; }
        }
        const im = new win.Image();
        im.onload = () => {
          try {
            const c = doc.createElement('canvas'); c.width = c.height = 24;
            const g = c.getContext('2d'); g.drawImage(im, 0, 0, 24, 24);
            s.data = g.getImageData(0, 0, 24, 24).data; ask();
          } catch (e) { s.data = false; }
        };
        im.onerror = () => { s.data = false; };
        im.src = src;
      }
      if (s.data === null) return undefined;   // still decoding: do not fall through to parent bg
      if (s.data === false) return null;
      return sample(s.data, fx, fy);
    }
    function toneAt(x, y) {
      for (const el of doc.elementsFromPoint(x, y)) {
        if (header.contains(el)) continue;
        if (el.closest && el.closest('#site-intro')) continue;   // the first-visit intro's slab is not the page
        const cs = win.getComputedStyle(el), b = el.getBoundingClientRect();
        if (el.tagName === 'IMG' && el.currentSrc && el.naturalWidth) {
          // where the point falls in a picture laid like object-fit: cover
          const k = Math.max(b.width / el.naturalWidth, b.height / el.naturalHeight), w = el.naturalWidth * k, h = el.naturalHeight * k;
          const L = picture(el.currentSrc, (x - b.left - (b.width - w) / 2) / w, (y - b.top - (b.height - h) / 2) / h, el);
          if (L === undefined) return undefined;
          if (L !== null) return L;
          continue;
        }
        const bg = /url\(["']?([^"')]+)/.exec(cs.backgroundImage || '');
        if (bg && b.width && b.height) {
          const L = picture(bg[1], (x - b.left) / b.width, (y - b.top) / b.height, null);
          if (L === undefined) return undefined;
          if (L !== null) return L;
        }
        const L = luminance(cs.backgroundColor);
        if (L !== null) return L;
      }
      return 1;
    }
    function check() {
      raf = 0;
      const r = header.getBoundingClientRect(), h = Math.min(r.height, 60);
      const pts = [[0.12, 0.35], [0.5, 0.35], [0.88, 0.35], [0.3, 0.65], [0.7, 0.65]];
      const threshold = isDark ? DARK_EXIT : DARK_ENTER;
      let dark = 0, known = 0, pending = 0;
      pts.forEach(([tx, ty]) => {
        const L = toneAt(r.left + r.width * tx, r.top + h * ty);
        if (L === undefined) { pending++; return; }
        known++;
        if (L < threshold) dark++;
      });
      if (!known || (pending > 0 && dark < 3 && (known - dark) < 3)) return;
      // The first tone by a simple majority, at once. After that (2026-12-07, the owner: the
      // capsule «быстро меняет с белого на темный», Apple's bar does not flicker) only a clear one
      // -- four points in five -- turns it, and only once it has held TONE_HOLD ms: a photograph's
      // edge or a short strip passing under the capsule leaves the glass as it is.
      if (first) { first = false; isDark = dark * 2 > known; header.classList.toggle('is-on-dark', isDark); return; }
      const light = known - dark;
      const want = isDark ? light * 5 < known * 4 : dark * 5 >= known * 4;
      if (want === isDark) { if (hold) { win.clearTimeout(hold); hold = 0; } return; }
      if (ripe || !win.setTimeout) {
        isDark = want;
        header.classList.toggle('is-on-dark', isDark);
        return;
      }
      if (!hold) hold = win.setTimeout(() => { hold = 0; ripe = true; check(); ripe = false; }, TONE_HOLD);
    }
    win.addEventListener('scroll', ask, { passive: true });
    win.addEventListener('resize', ask);
    // The first-visit intro (js/intro.js) lies over the whole page while <html> has .si-on; it is
    // skipped above, and the tone is read again at once when it goes, without waiting for a frame
    // (2026-11-07: the capsule stayed dark over a light page until the first scroll).
    if (win.MutationObserver && doc.documentElement) {
      new win.MutationObserver(() => check()).observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    win.addEventListener('load', ask);
    win.addEventListener('pageshow', ask);
    // The first tone at once, without a fade (else the capsule lit up light and faded to dark on
    // every load over the dark hero); the glass changes smoothly only from the next frame on.
    check();
    win.requestAnimationFrame(() => header.classList.add('tone-ready'));
    return { check, toneAt };
  }

  // One graphite line for the whole row: it rests under the current section
  // (none on the home page), moves to the item under the pointer or the
  // keyboard focus, and comes back when they leave the row. Wide screens only.
  function initIndicator(doc, win, header, mq) {
    const nav = header.querySelector('.site-nav');
    if (!nav || !nav.querySelectorAll || !doc.createElement) return null;
    const items = [...nav.querySelectorAll(':scope > a, .nav-drop > summary')];
    if (!items.length) return null;
    const bar = doc.createElement('span');
    bar.className = 'nav-indicator';
    bar.setAttribute('aria-hidden', 'true');
    nav.appendChild(bar);
    const current = items.find(item => item.classList.contains('active')) || null;
    // Measured from the header's row (the line's containing block), not the
    // nav: the «Изделия» panel hangs from that row too.
    const box = nav.parentNode;

    function show(item) {
      if (!item || mq.matches) { bar.classList.remove('is-on'); return; }
      const n = box.getBoundingClientRect();
      const r = item.getBoundingClientRect();
      bar.style.transform = 'translateX(' + (r.left - n.left) + 'px) scaleX(' + r.width + ')';
      bar.classList.add('is-on');
    }
    const rest = () => show(current);

    items.forEach(item => {
      item.addEventListener('mouseenter', () => show(item));
      item.addEventListener('focus', () => show(item));
    });
    nav.addEventListener('mouseleave', rest);
    nav.addEventListener('focusout', e => { if (!e.relatedTarget || !nav.contains(e.relatedTarget)) rest(); });
    win.addEventListener('resize', rest);
    rest();
    // Placed first without a transition, so it does not slide in from the left edge on load.
    (win.requestAnimationFrame || (f => f()))(() => bar.classList.add('is-ready'));
    return { show, rest, bar };
  }

  // ---- The capsule's lens (2026-12-07, the owner: «liquid glass как на айфоне ... эффект рыбьего
  // глаза», text always readable). Like a thick glass rim, the capsule's edge bends the page under
  // it: in a band LENS.bezel px wide the glass shows what lies a little further in, most at the
  // very edge, where the picture folds back on itself as in Apple's own glass; the band fades into
  // the frosted middle, which stays as it was, so the letters keep their quiet ground. One shape,
  // two ways to draw it:
  // - Chromium bends the real backdrop: an SVG filter the capsule's size (#lg-lens) -- a
  //   displacement map for the rim, a frost for the middle, the map's blue channel between them;
  // - Safari (so every browser on an iPhone) and Firefox draw no url() in backdrop-filter: there a
  //   <canvas class="glass-lens"> in the capsule paints the rim itself with WebGL -- the photographs
  //   and the coloured blocks under the capsule (not their text) bent the same way, as saturated
  //   and tinted as the glass -- over the real frost, fading into it the same way.
  // Neither when less transparency is asked or the browser lacks what it needs: the glass stays.
  const LENS = { bezel: 20, shift: 18, frost: 30 };
  // Inside a box w×h with corners of radius r: how deep (x, y) lies, px from the edge, and the
  // edge's outward direction there.
  function edgeAt(w, h, r, x, y) {
    const cx = w / 2, cy = h / 2, qx = Math.abs(x - cx) - (cx - r), qy = Math.abs(y - cy) - (cy - r);
    const sx = x < cx ? -1 : 1, sy = y < cy ? -1 : 1;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; return [r - l, sx * qx / l, sy * qy / l]; }
    return qx > qy ? [r - qx, sx, 0] : [r - qy, 0, sy];
  }
  // At depth d: how far the glass bends (0..1 of LENS.shift; a round rim, steepest at the edge)
  // and how much the rim shows over the frost (0..1; all of it in the band's outer 40 %).
  function lensAt(d, bezel) {
    const t = Math.min(1, Math.max(0, 1 - d / bezel));
    const u = Math.min(1, t / 0.6);
    return [1 - Math.sqrt(1 - t * t), u * u * (3 - 2 * u)];
  }
  // The map as RGBA bytes: red / green the sideways / upward pull (128 = none; inward, so the rim
  // shows what lies further in), blue the rim's share, alpha full.
  function lensMap(w, h, r, bezel) {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [d, nx, ny] = edgeAt(w, h, r, x + 0.5, y + 0.5);
        const [bend, share] = d < 0 ? [0, 0] : lensAt(d, bezel), i = (y * w + x) * 4;
        px[i] = 128 - nx * bend * 127; px[i + 1] = 128 - ny * bend * 127; px[i + 2] = share * 255; px[i + 3] = 255;
      }
    }
    return px;
  }
  // The map laid from nine pieces (2026-12-10, the owner: on a phone the glass came on only after
  // the menu had opened): a rounded box's map is four equal corners, four edges that do not change
  // along their side, and a flat middle. The pieces come from the smallest such box (2r + 1 square)
  // and are built once per radius; a new size only moves them -- no new map, no new picture.
  const LENS_TILES = ['tl', 't', 'tr', 'l', 'rt', 'bl', 'b', 'br'];
  function lensTiles(r, bezel) {
    const n = 2 * r + 1, full = lensMap(n, n, r, bezel);
    const cut = (x, y, w, h) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let j = 0; j < h; j++) data.set(full.subarray(((y + j) * n + x) * 4, ((y + j) * n + x + w) * 4), j * w * 4);
      return { w, h, data };
    };
    return {
      tl: cut(0, 0, r, r), t: cut(r, 0, 1, r), tr: cut(r + 1, 0, r, r),
      l: cut(0, r, r, 1), rt: cut(r + 1, r, r, 1),
      bl: cut(0, r + 1, r, r), b: cut(r, r + 1, 1, r), br: cut(r + 1, r + 1, r, r)
    };
  }
  // Where each piece lies in a box w×h (the edges stretched along their side; 0 long where the
  // round ends meet).
  function lensPlaces(w, h, r) {
    const mw = Math.max(0, w - 2 * r), mh = Math.max(0, h - 2 * r);
    return [
      { key: 'tl', x: 0, y: 0, width: r, height: r }, { key: 't', x: r, y: 0, width: mw, height: r }, { key: 'tr', x: w - r, y: 0, width: r, height: r },
      { key: 'l', x: 0, y: r, width: r, height: mh }, { key: 'rt', x: w - r, y: r, width: r, height: mh },
      { key: 'bl', x: 0, y: h - r, width: r, height: r }, { key: 'b', x: r, y: h - r, width: mw, height: r }, { key: 'br', x: w - r, y: h - r, width: r, height: r }
    ];
  }
  function lensFilter(urls) {
    return '<filter id="lg-lens" x="0" y="0" width="1" height="1" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
      '<feFlood flood-color="rgb(128,128,0)" result="flat"/>' +
      LENS_TILES.map(k => '<feImage data-tile="' + k + '" href="' + urls[k] + '" preserveAspectRatio="none" result="m-' + k + '"/>').join('') +
      '<feMerge result="map"><feMergeNode in="flat"/>' + LENS_TILES.map(k => '<feMergeNode in="m-' + k + '"/>').join('') + '</feMerge>' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="' + LENS.frost + '" edgeMode="duplicate" result="frost"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + 2 * LENS.shift + '" xChannelSelector="R" yChannelSelector="G" result="bent"/>' +
      '<feGaussianBlur in="bent" stdDeviation="0.6" edgeMode="duplicate" result="rim"/>' +
      '<feColorMatrix in="map" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="share"/>' +
      '<feComposite in="rim" in2="share" operator="in" result="edge"/>' +
      '<feComposite in="edge" in2="frost" operator="over"/></filter>';
  }
  function initLens(doc, win, header) {
    if (!header || !doc.createElement || !win.ResizeObserver || !win.matchMedia || !win.navigator) return null;
    if (win.matchMedia('(prefers-reduced-transparency: reduce)').matches) return null;
    const lens = 'userAgentData' in win.navigator ? lensSvg(doc, win, header) : lensCanvas(doc, win, header);
    if (lens) header.classList.add('has-lens');
    return lens;
  }
  // The capsule's size and the radius of its corners, as drawn.
  function capsuleBox(win, header) {
    const b = header.getBoundingClientRect(), w = Math.round(b.width), h = Math.round(b.height);
    const r = Math.min(parseFloat(win.getComputedStyle(header).borderTopLeftRadius) || 0, w / 2, h / 2);
    return { b, w, h, r, bezel: Math.max(4, Math.min(LENS.bezel, r - 2, h / 2 - 2)) };
  }

  function lensSvg(doc, win, header) {
    const holder = doc.createElement('div');
    holder.innerHTML = '<svg id="lg-lens-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"></svg>';
    const svg = holder.firstChild;
    doc.body.appendChild(svg);
    let pieces = '', size = '';
    const picture = t => {
      const c = doc.createElement('canvas'); c.width = t.w; c.height = t.h;
      const g = c.getContext('2d'), img = g.createImageData(t.w, t.h);
      img.data.set(t.data); g.putImageData(img, 0, 0);
      return c.toDataURL();
    };
    // On every size, the phone menu opening included: the pieces move, the filter grows with the box.
    function fit() {
      const box = capsuleBox(win, header), r = Math.floor(box.r), { w, h, bezel } = box;
      if (!w || !h || !r) return;
      if (pieces !== r + 'x' + bezel) {
        pieces = r + 'x' + bezel; size = '';
        const tiles = lensTiles(r, bezel), urls = {};
        LENS_TILES.forEach(k => { urls[k] = picture(tiles[k]); });
        svg.innerHTML = lensFilter(urls);
      }
      if (size === w + 'x' + h) return;
      size = w + 'x' + h;
      const filter = svg.firstChild;
      filter.setAttribute('width', w); filter.setAttribute('height', h);
      lensPlaces(w, h, r).forEach(({ key, x, y, width, height }) => {
        const im = filter.querySelector('[data-tile="' + key + '"]');
        im.setAttribute('x', x); im.setAttribute('y', y); im.setAttribute('width', width); im.setAttribute('height', height);
      });
      header.classList.add('lens-svg');
    }
    new win.ResizeObserver(fit).observe(header);
    fit();
    return { fit };
  }

  // Safari / Firefox: the rim drawn. What lies under the capsule is gathered once (and again when
  // the page's elements change): the pictures, the videos, everything with a background of its own;
  // each frame the ones under the capsule are drawn, in page order, into a small scene, which the
  // shader bends.
  const LENS_VERT = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x,-p.y)*0.5+0.5;gl_Position=vec4(p,0.,1.);}';
  const LENS_FRAG = [
    'precision mediump float;',
    'uniform sampler2D scene;uniform vec2 size,box;uniform float r,bezel,shift,pad,sat;uniform vec4 tint;varying vec2 v;',
    'vec3 at(vec2 q){return texture2D(scene,(q+pad)/box).rgb;}',
    'void main(){',
    ' vec2 p=v*size,c=size*0.5,s=sign(p-c),q=abs(p-c)-(c-r);float d;vec2 n;',
    ' if(q.x>0.&&q.y>0.){float l=length(q);d=r-l;n=s*q/l;}else if(q.x>q.y){d=r-q.x;n=vec2(s.x,0.);}else{d=r-q.y;n=vec2(0.,s.y);}',
    ' if(d<0.||d>bezel)discard;',
    ' float t=clamp(1.-d/bezel,0.,1.),u=min(1.,t/0.6),share=u*u*(3.-2.*u)*clamp(d+0.5,0.,1.);',
    ' vec2 o=p-n*(1.-sqrt(1.-t*t))*shift;',
    ' vec3 col=(at(o)*4.+at(o+vec2(.7,0.))+at(o-vec2(.7,0.))+at(o+vec2(0.,.7))+at(o-vec2(0.,.7)))/8.;',
    ' float g=dot(col,vec3(0.2126,0.7152,0.0722));col=clamp(mix(vec3(g),col,sat),0.,1.);',
    ' col=mix(col,tint.rgb,tint.a);',
    ' gl_FragColor=vec4(col*share,share);}',
  ].join('\n');
  const SCENE_SCALE = 1, SCENE_PAD = 4;
  function rgba(css) {
    const m = String(css || '').match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    return [m[0] / 255, m[1] / 255, m[2] / 255, m.length > 3 ? +m[3] : 1];
  }
  // Where a picture iw×ih lies in a box bw×bh: object-fit / background-size, object- / background-position.
  function placeIn(fit, pos, bw, bh, iw, ih) {
    let w = bw, h = bh;
    if (fit === 'cover' || fit === 'contain' || fit === 'none' || fit === 'scale-down') {
      let k = fit === 'cover' ? Math.max(bw / iw, bh / ih) : fit === 'none' ? 1 : Math.min(bw / iw, bh / ih);
      if (fit === 'scale-down') k = Math.min(1, k);
      w = iw * k; h = ih * k;
    } else if (fit && fit !== 'fill' && fit !== 'auto') {
      const [a, b] = fit.split(' '), len = (v, whole, own) => (/%$/.test(v) ? whole * parseFloat(v) / 100 : v && v !== 'auto' ? parseFloat(v) : own);
      w = len(a, bw, NaN); h = len(b, bh, NaN);
      if (isNaN(w) && isNaN(h)) { w = iw; h = ih; } else if (isNaN(w)) w = iw * h / ih; else if (isNaN(h)) h = ih * w / iw;
    } else if (fit === 'auto') { w = iw; h = ih; }
    const words = { left: '0%', top: '0%', center: '50%', right: '100%', bottom: '100%' };
    const [px = '50%', py = '50%'] = String(pos || '50% 50%').split(' ').map(t => words[t] || t);
    const at = (v, free) => (/%$/.test(v) ? free * parseFloat(v) / 100 : parseFloat(v) || 0);
    return [at(px, bw - w), at(py, bh - h), w, h];
  }
  // A list at its top level: «a(b, c), d» -> ['a(b, c)', 'd'].
  function splitTop(s) {
    const out = []; let depth = 0, from = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '(') depth++; else if (ch === ')') depth--;
      else if (ch === ',' && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
    }
    out.push(s.slice(from).trim());
    return out;
  }
  // A computed linear-gradient() as a canvas gradient over the box b (angles, «to» sides,
  // stops in % or px; null for what it cannot read, such as calc()).
  function linearGradient(g, css, b) {
    const args = splitTop(css.slice(css.indexOf('(') + 1, css.lastIndexOf(')')));
    let a = Math.PI;
    const sides = { top: 0, right: 90, bottom: 180, left: 270 };
    if (/^-?[\d.]+(deg|turn|rad)$/.test(args[0])) {
      const v = parseFloat(args[0]);
      a = /turn$/.test(args[0]) ? v * 2 * Math.PI : /rad$/.test(args[0]) ? v : v * Math.PI / 180; args.shift();
    } else if (/^to /.test(args[0])) {
      const words = args.shift().slice(3).split(' ');
      if (words.length === 1) a = sides[words[0]] * Math.PI / 180;
      else { const sx = words.includes('right') ? 1 : -1, sy = words.includes('bottom') ? 1 : -1; a = Math.atan2(sx * b.height, -sy * b.width); }
    }
    const dx = Math.sin(a), dy = -Math.cos(a), len = Math.abs(b.width * dx) + Math.abs(b.height * dy);
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const stops = [];
    for (const arg of args) {
      if (/calc\(/.test(arg)) return null;
      const m = /^(.*\))\s*(-?[\d.]+(?:%|px))?$/.exec(arg) || /^(\S+)\s*(-?[\d.]+(?:%|px))?$/.exec(arg);
      if (!m) return null;
      const at = m[2] ? (/%$/.test(m[2]) ? parseFloat(m[2]) / 100 : parseFloat(m[2]) / (len || 1)) : null;
      stops.push([m[1], at]);
    }
    if (stops.length < 2) return null;
    if (stops[0][1] === null) stops[0][1] = 0;
    if (stops[stops.length - 1][1] === null) stops[stops.length - 1][1] = 1;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i][1] !== null) { stops[i][1] = Math.max(stops[i][1], stops[i - 1][1]); continue; }
      let j = i; while (stops[j][1] === null) j++;
      for (let k = i; k < j; k++) stops[k][1] = stops[i - 1][1] + (stops[j][1] - stops[i - 1][1]) * (k - i + 1) / (j - i + 1);
    }
    const gr = g.createLinearGradient(cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2);
    try { stops.forEach(([c, t]) => gr.addColorStop(Math.min(1, Math.max(0, t)), c)); } catch (e) { return null; }
    return gr;
  }
  function compareKeys(a, b) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  }
  function lensCanvas(doc, win, header) {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext && canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl || !doc.body.querySelectorAll) return null;
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, LENS_VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, LENS_FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
      .forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    const u = {};
    ['size', 'box', 'r', 'bezel', 'shift', 'pad', 'sat', 'tint'].forEach(k => { u[k] = gl.getUniformLocation(prog, k); });
    gl.uniform1f(u.shift, LENS.shift); gl.uniform1f(u.pad, SCENE_PAD); gl.uniform1f(u.sat, 1.6);
    const scene = doc.createElement('canvas'), g = scene.getContext('2d');
    canvas.className = 'glass-lens';
    canvas.setAttribute('aria-hidden', 'true');
    header.appendChild(canvas);

    // What lies under: gathered once, again a little after the page's elements change -- the
    // pictures, the videos, everything with a background of its own, and the ::before / ::after
    // laid over a box (the darkening over a photograph).
    let parts = [], gatherT = 0;
    const clipsOf = new WeakMap(), pictures = new Map();
    const painted = cs => cs && cs.content !== 'none' && cs.display !== 'none' && (/(url|gradient)\(/.test(cs.backgroundImage) || (rgba(cs.backgroundColor) || [0, 0, 0, 0])[3] > 0.02);
    function gather() {
      gatherT = 0; parts = [];
      // In tree order -- a ::before right after its box, an ::after after the box's last
      // descendant -- then sorted by stacking (stackKey).
      const open = [];
      const close = el => { while (open.length && !(el && open[open.length - 1].el.contains(el))) parts.push(...open.pop().over); };
      for (const el of doc.body.querySelectorAll('*')) {
        close(el);
        if (header.contains(el) || el === canvas) continue;
        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg' || tag === 'TEMPLATE') continue;
        const cs = win.getComputedStyle(el);
        if (cs.position === 'fixed' || cs.display === 'none') continue;
        const own = tag === 'IMG' || tag === 'VIDEO' || painted(cs);
        const over = ['::before', '::after'].filter(p => { const ps = win.getComputedStyle(el, p); return painted(ps) && (ps.position === 'absolute' || ps.position === 'fixed'); });
        if (!own && !over.length) continue;
        if (own) parts.push({ el, pseudo: null });
        if (over.includes('::before')) parts.push({ el, pseudo: '::before' });
        if (over.includes('::after')) open.push({ el, over: [{ el, pseudo: '::after' }] });
        [cs, ...over.map(p => win.getComputedStyle(el, p))].forEach(s => {
          const re = /url\(["']?([^"')]+)/g; let m;
          while ((m = re.exec(s.backgroundImage || ''))) if (m[1][0] !== '#' && !pictures.has(m[1])) { const im = new win.Image(); im.onload = () => kick(0); im.src = m[1]; pictures.set(m[1], im); }
        });
        const clips = [];
        for (let a = el.parentElement; a && a !== doc.body; a = a.parentElement) {
          const ac = win.getComputedStyle(a);
          if (ac.overflowX !== 'visible' || ac.overflowY !== 'visible' || ac.clipPath !== 'none') clips.push(a);
        }
        clipsOf.set(el, clips);
      }
      close(null);
      parts.forEach(part => { part.key = stackKey(part.el, part.pseudo); });
      parts.sort((a, b) => compareKeys(a.key, b.key));
      kick(0);
    }
    // Where a box paints among the others: one entry per stacking context it lies in, from the
    // page's down -- its layer there (negative z-index, in-flow -0.5, positioned 0, positive z) --
    // the last for the box itself (-Infinity: a context's own background, under all inside it).
    // An in-flow box paints with its nearest positioned ancestor; equal keys keep the tree order.
    function stackKey(el, pseudo) {
      const nodes = [];
      for (let a = el; a && a !== doc.body; a = a.parentElement) nodes.unshift(a);
      const key = [];
      let local = -0.5;
      const step = (cs, self) => {
        const positioned = cs.position !== 'static', z = parseInt(cs.zIndex, 10);
        const level = positioned ? (isNaN(z) ? 0 : z) : local;
        const context = (positioned && !isNaN(z)) || cs.isolation === 'isolate' || +cs.opacity < 1 || cs.transform !== 'none' ||
          cs.filter !== 'none' || cs.position === 'sticky';
        if (context) { key.push(level); local = self ? -Infinity : -0.5; } else local = level;
      };
      nodes.forEach((a, i) => step(win.getComputedStyle(a), !pseudo && i === nodes.length - 1));
      if (pseudo) step(win.getComputedStyle(el, pseudo), true);
      key.push(local);
      return key;
    }
    const regather = () => { if (!gatherT) gatherT = win.setTimeout(gather, 400); };
    if (win.MutationObserver) new win.MutationObserver(regather).observe(doc.body, { childList: true, subtree: true });

    const shape = (b, cs) => {
      const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, b.width / 2, b.height / 2);
      g.beginPath();
      if (rad > 0.5 && g.roundRect) g.roundRect(b.left, b.top, b.width, b.height, rad); else g.rect(b.left, b.top, b.width, b.height);
    };
    function opacityOf(el) {
      let o = 1;
      for (let a = el; a && a !== doc.body && o > 0.02; a = a.parentElement) {
        const cs = win.getComputedStyle(a);
        if (cs.visibility === 'hidden') return 0;
        o *= +cs.opacity;
      }
      return o;
    }
    // A pseudo-element laid over its box: where its insets put it.
    function pseudoBox(r, ps) {
      const px = v => (/px$/.test(v) ? parseFloat(v) : 0);
      const left = r.left + px(ps.left), top = r.top + px(ps.top);
      const w = /px$/.test(ps.width) ? parseFloat(ps.width) : r.width - px(ps.left) - px(ps.right);
      const h = /px$/.test(ps.height) ? parseFloat(ps.height) : r.height - px(ps.top) - px(ps.bottom);
      return { left, top, width: w, height: h, right: left + w, bottom: top + h };
    }
    function paintLayers(b, cs) {
      const fill = rgba(cs.backgroundColor);
      if (fill && fill[3] > 0.02) { g.fillStyle = cs.backgroundColor; g.fillRect(b.left, b.top, b.width, b.height); }
      const layers = splitTop(cs.backgroundImage || 'none'), sizes = splitTop(cs.backgroundSize || 'auto'), places = splitTop(cs.backgroundPosition || '0% 0%');
      for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i], url = /^url\(["']?([^"')]+)/.exec(layer);
        if (url) {
          const im = pictures.get(url[1]);
          if (!im || !im.complete || !im.naturalWidth) continue;
          const [px, py, pw, ph] = placeIn(sizes[i % sizes.length], places[i % places.length], b.width, b.height, im.naturalWidth, im.naturalHeight);
          g.drawImage(im, b.left + px, b.top + py, pw, ph);
        } else if (/^linear-gradient\(/.test(layer)) {
          const gr = linearGradient(g, layer, b);
          if (gr) { g.fillStyle = gr; g.fillRect(b.left, b.top, b.width, b.height); }
        }
      }
    }
    function compose(box) {
      const { b } = box, x0 = b.left - SCENE_PAD, y0 = b.top - SCENE_PAD, x1 = b.right + SCENE_PAD, y1 = b.bottom + SCENE_PAD;
      const sw = Math.ceil((x1 - x0) * SCENE_SCALE), sh = Math.ceil((y1 - y0) * SCENE_SCALE);
      if (scene.width !== sw || scene.height !== sh) { scene.width = sw; scene.height = sh; }
      g.setTransform(SCENE_SCALE, 0, 0, SCENE_SCALE, -x0 * SCENE_SCALE, -y0 * SCENE_SCALE);
      g.globalAlpha = 1;
      const ground = [doc.body, doc.documentElement].map(e => win.getComputedStyle(e).backgroundColor).find(c => (rgba(c) || [0, 0, 0, 0])[3] >= 0.5);
      g.fillStyle = ground || '#fff';
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      for (const { el, pseudo } of parts) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.right < x0 || r.left > x1 || r.bottom < y0 || r.top > y1) continue;
        const cs = win.getComputedStyle(el, pseudo);
        const alpha = opacityOf(el) * (pseudo ? +cs.opacity : 1);
        if (alpha < 0.02) continue;
        const pb = pseudo ? pseudoBox(r, cs) : r;
        g.save();
        g.globalAlpha = alpha;
        for (const a of clipsOf.get(el) || []) { shape(a.getBoundingClientRect(), win.getComputedStyle(a)); g.clip(); }
        shape(pb, cs); g.clip();
        paintLayers(pb, cs);
        const iw = el.tagName === 'IMG' && !pseudo ? el.complete && el.naturalWidth : el.tagName === 'VIDEO' && !pseudo ? el.readyState >= 2 && el.videoWidth : 0;
        if (iw) {
          const ih = el.tagName === 'IMG' ? el.naturalHeight : el.videoHeight;
          const [px, py, pw, ph] = placeIn(cs.objectFit || 'fill', cs.objectPosition, r.width, r.height, iw, ih);
          try { g.drawImage(el, r.left + px, r.top + py, pw, ph); } catch (e) { /* not drawable yet */ }
        }
        g.restore();
      }
    }

    let raf = 0, until = 0, lost = false;
    const now = () => (win.performance ? win.performance.now() : Date.now());
    // force: the phone menu has just taken its new size -- drawn once, before its first frame, so
    // the glass is on from the start; while it moves it is not drawn again (the page under it stands still).
    function draw(force) {
      if (lost || (!force && header.classList.contains('menu-anim'))) return;
      const box = capsuleBox(win, header);
      if (!box.w || !box.h || box.b.bottom < 0) return;
      const dpr = Math.min(2, win.devicePixelRatio || 1), cw = Math.round(box.w * dpr), ch = Math.round(box.h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      compose(box);
      // The glass's own tint, as it stands this frame (it fades between light and dark).
      const wide = win.getComputedStyle(header, '::before').content !== 'none';
      const tint = rgba(win.getComputedStyle(header, wide ? '::before' : null).backgroundColor) || [1, 1, 1, 0.56];
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
      gl.uniform2f(u.size, box.w, box.h);
      gl.uniform2f(u.box, scene.width / SCENE_SCALE, scene.height / SCENE_SCALE);
      gl.uniform1f(u.r, box.r); gl.uniform1f(u.bezel, box.bezel);
      gl.uniform4f(u.tint, tint[0], tint[1], tint[2], tint[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function frame() { raf = 0; draw(); if (now() < until) raf = win.requestAnimationFrame(frame); }
    function kick(ms) { until = Math.max(until, now() + ms); if (!raf) raf = win.requestAnimationFrame(frame); }
    win.addEventListener('scroll', () => kick(120), { passive: true });
    win.addEventListener('resize', () => kick(120));
    new win.ResizeObserver(() => { if (header.classList.contains('menu-anim')) draw(true); else kick(0); }).observe(header);
    doc.addEventListener('load', () => kick(0), true);   // a picture arrived
    ['transitionend', 'animationend'].forEach(t => doc.addEventListener(t, e => { if (!header.contains(e.target)) kick(0); }, true));
    if (win.MutationObserver) new win.MutationObserver(() => kick(600)).observe(header, { attributes: true, attributeFilter: ['class'] });
    // Something moving by itself under the glass (a slow photo, a fade): looked at twice a second.
    win.setInterval(() => { if (!doc.hidden) kick(0); }, 500);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; canvas.remove(); header.classList.remove('has-lens'); });
    gather();
    return { draw, gather };
  }

  // Liquid glass (2026-10-10, the owner's choice: the five places of
  // .claude/concepts/liquid-glass.html, then the configurator's step track).
  // Here, in the one script the site, the showroom and the configurator all
  // load. css/site.css, css/showroom.css and the configurator frost the glass
  // everywhere; where the browser can bend the backdrop
  // through an SVG filter -- Chromium; Safari and Firefox do not draw url()
  // in backdrop-filter -- the glass also refracts near its edges: the filter
  // goes into the page once and <html> gets .glass-bend, which the CSS reads.
  // Not when the visitor asks for less transparency (the CSS then makes the
  // glass solid).
  const GLASS_FILTER = '<svg id="lg-bend-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">' +
    '<filter id="lg-bend" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise"/>' +
    '<feGaussianBlur in="noise" stdDeviation="2" result="soft"/>' +
    '<feDisplacementMap in="SourceGraphic" in2="soft" scale="38" xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter></svg>';
  function mountGlass(doc, nav, matchMedia) {
    if (!doc || !doc.body || !nav || !('userAgentData' in nav)) return false;
    if (matchMedia && matchMedia('(prefers-reduced-transparency: reduce)').matches) return false;
    if (!doc.getElementById('lg-bend-defs')) {
      const holder = doc.createElement('div');
      holder.innerHTML = GLASS_FILTER;
      doc.body.appendChild(holder.firstChild);
    }
    doc.documentElement.classList.add('glass-bend');
    return true;
  }
  if (typeof document !== 'undefined' && typeof navigator !== 'undefined') {
    mountGlass(document, navigator, typeof window !== 'undefined' && window.matchMedia ? q => window.matchMedia(q) : null);
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') init(document, window);

  return { init, initIndicator, initProducts, initTone, TONE_HOLD, initLens, edgeAt, lensAt, lensMap, lensTiles, lensPlaces, placeIn, splitTop, compareKeys, luminance, mountGlass, clipCut, MOBILE_QUERY, REDUCED_QUERY, FOLD_MS };
});
