// js/category-page.js
//
// A category page's stone section: the site's own gallery of the stones in
// /sayanmramor-calculator/data/stone-index.json -- the light index built from the
// calculator's slabs.json (its one source of truth) by
// scripts/build_stone_index.py: the same stone fields, only the few this
// page needs, only the stones that can still be ordered -- and the hand-off to
// the configurator through the canonical URL
// /sayanmramor-calculator/sayanmramor-calculator.html?product=<product-key>&stone=<stone-id>
// (built by ShowroomData.buildConfiguratorUrl -- one owner of that contract
// in this site). Each card shows the stone's price per m2 «от …». The gallery has
// the configurator's own filters (2026-10-10): «Страна», «Тип», «Цвет» -- pills
// opening lists to tick, any number at once -- «Цена» «от … до …» (price_from:
// the cheapest slab, js/price-filter.js), «Сбросить», and the sort «Витрина» (SHOWCASE below: the
// default) / «Цвет» (the gradient, the index's tone, from the photos) / «A-Z» / «Цена ↑». The price of a piece, its sizes and every other part of the
// configuration live only in the configurator; this page never loads calculator code.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./showroom/showroom-data.js'), require('./price-filter.js'), require('./stone-view.js'));
  } else {
    root.CategoryPage = factory(root.ShowroomData, root.PriceFilter, root.StoneView);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (ShowroomData, PriceFilter, StoneView) {

  const STONE_INDEX_URL = '/sayanmramor-calculator/data/stone-index.json';
  // The index (like slabs.json) stores stone images relative to its own folder.
  const STONE_IMAGE_BASE = '/sayanmramor-calculator/data/';
  const PAGE_SIZE = 24;

  // The stone's lowest price per m2: the index's price_from or, for a slabs.json
  // record, its cheapest slab; null without a price.
  function lowestPrice(s) {
    const ok = p => typeof p === 'number' && Number.isFinite(p) && p > 0;
    if (ok(s.price_from)) return Math.round(s.price_from);
    const prices = (s.slabs || []).map(slab => slab && slab.price_per_m2_rub).filter(ok);
    return prices.length ? Math.round(Math.min(...prices)) : null;
  }

  // [{ label_ru: 'Италия', ... }, ...] (the index and slabs.json alike) -> ['Италия', ...]
  function labels(items) {
    return [...new Set((items || []).map(x => x && x.label_ru).filter(Boolean))];
  }

  // stone-index.json (or slabs.json itself: the same fields) -> the stones
  // this page shows: the ones that can still be
  // ordered, with only the fields the gallery needs, sorted by name.
  function normalizeStones(data) {
    return ((data && data.stones) || [])
      .filter(s => s && s.id && s.name && s.available !== false)
      .map(s => ({
        id: s.id,
        name: s.name,
        type: s.category_label_ru || '',
        image: s.image ? STONE_IMAGE_BASE + s.image : null,
        price: lowestPrice(s),
        countries: labels(s.countries),
        colors: labels(s.colors),
        tone: typeof s.tone === 'number' ? s.tone : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  // Natural stone and the man-made one (experiment, round 2: a designer could not tell them apart in
  // the catalogue). The index's own types; the card and the stone's view say «Искусственный камень».
  const { ARTIFICIAL_TYPES, isArtificial } = StoneView;

  // The search a link brings (kamen.html?q=<name>, from a photo's caption in a gallery's viewer).
  function linkedQuery(search) {
    try { return (new URLSearchParams(search || '').get('q') || '').trim().slice(0, 80); } catch (e) { return ''; }
  }
  // The one stone of that very name, if there is exactly one: it opens at once.
  function exactStone(stones, query) {
    const norm = s => s.toLowerCase().replace(/ё/g, 'е');
    const same = query ? stones.filter(s => norm(s.name) === norm(query)) : [];
    return same.length === 1 ? same[0] : null;
  }

  // The stone of a shared link (kamen.html?stone=<id>, js/stone-view.js stoneUrl), or ''.
  function linkedStone(search) {
    try { return (new URLSearchParams(search || '').get('stone') || '').slice(0, 120); } catch (e) { return ''; }
  }
  // This page's address with the open stone in it, or without one; the rest of it stays.
  function stoneAddress(href, id) {
    const url = new URL(href);
    if (id) url.searchParams.set('stone', id); else url.searchParams.delete('stone');
    return url.pathname + url.search + url.hash;
  }

  // A filter's choices: every value the stones have, in alphabetical order (as the configurator lists them).
  function listOptions(stones, field) {
    const values = new Set();
    stones.forEach(s => [].concat(s[field] || []).forEach(v => { if (v) values.add(v); }));
    return [...values].sort((a, b) => a.localeCompare(b, 'ru'));
  }

  // The search matches the stone's name or type, ignoring case and ё/е. Within a list
  // filter, any ticked value will do; the filters together must all hold. The price
  // ({ from, to }, either end open) keeps the stones whose lowest price per m2 is inside it.
  function filterStones(stones, { query, types, countries, colors, price } = {}) {
    const norm = s => s.toLowerCase().replace(/ё/g, 'е');
    const q = norm((query || '').trim());
    const any = (chosen, values) => !chosen || !chosen.length || [].concat(values).some(v => chosen.includes(v));
    return stones.filter(s =>
      any(types, s.type) && any(countries, s.countries) && any(colors, s.colors) &&
      PriceFilter.inRange(s.price, price) &&
      (!q || norm(s.name).includes(q) || norm(s.type).includes(q)));
  }

  // «Витрина», the order a gallery opens in (2026-12-26, the owner's design audit: by colour the first
  // screens were white stone on a pale page, ten of the first 24 man-made): natural stones of every
  // colour first, light and dark in turns, chosen by eye from their photos; then all the others by
  // colour. A stone that leaves the catalogue is simply skipped. To change the first screen, change this list.
  const SHOWCASE = [
    'calacatta-picasso', 'jade-royal', 'crystal-portoro', 'patagonia', 'azul-bahia', 'onice-miele',
    'rosso-laguna', 'calacatta-borghini', 'sahara-noir', 'onice-blue', 'bidasar-brown', 'verde-luana',
    'panda', 'travertine-autumn', 'amazon-green', 'notre-dame', 'black-taurus', 'calacatta-oyster',
    'amo-rose', 'copacabana-7', 'desert-silk', 'opera', 'cremo-ondulato', 'jacaranda-6',
  ];

  // 'show-asc' (the showcase) | 'tone-asc' | 'tone-desc' | 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc'; a
  // stone without a place in the gradient or a price always last, whichever way it runs.
  function sortStones(stones, key) {
    const [field, dir] = (key || 'name-asc').split('-');
    const k = dir === 'desc' ? -1 : 1;
    const byName = (a, b) => a.name.localeCompare(b.name, 'ru');
    if (field === 'show') {
      const place = new Map(SHOWCASE.map((id, i) => [id, i]));
      const lead = stones.filter(s => place.has(s.id)).sort((a, b) => place.get(a.id) - place.get(b.id));
      return lead.concat(sortStones(stones.filter(s => !place.has(s.id)), 'tone-asc'));
    }
    if (field === 'tone') {
      return stones.slice().sort((a, b) => (a.tone == null) - (b.tone == null) || (a.tone - b.tone) * k || byName(a, b));
    }
    return stones.slice().sort(field === 'price'
      ? (a, b) => (a.price == null) - (b.price == null) || (a.price - b.price) * k || byName(a, b)
      : (a, b) => byName(a, b) * k);
  }

  // A page's own kinds of stone first (experiment, round 3: «Фасады» opened on white marble and
  // quartz agglomerate; the stone for outdoors comes first there). Nothing is hidden: the stones of
  // those types keep their order and lead, the rest follow in theirs.
  function typesFirst(stones, firstTypes) {
    if (!firstTypes || !firstTypes.length) return stones;
    const lead = stones.filter(s => firstTypes.includes(s.type));
    return lead.concat(stones.filter(s => !firstTypes.includes(s.type)));
  }

  // Whether «Сбросить» shows: any search text, any ticked value, any price end.
  function hasActiveFilters({ query, types, countries, colors, price } = {}) {
    return !!(query && query.trim()) || [types, countries, colors].some(l => l && l.length > 0) || PriceFilter.isActive(price);
  }

  // The stone window (js/stone-view.js, shared with the configurator's stone picker) and its facts.
  const { STONE_SLABS_URL, neighbour, inStock, priceSpan, stockDate } = StoneView;

  const SORT_LABELS = { 'show-asc': 'Витрина', 'tone-asc': 'Цвет', 'tone-desc': 'Цвет ↓', 'name-asc': 'A-Z', 'name-desc': 'Z-A', 'price-asc': 'Цена ↑', 'price-desc': 'Цена ↓' };

  // The configurator with only a stone (the page «Камень», kamen.html: no product of its own;
  // the configurator picks the stone and leaves the product to the client).
  const CONFIGURATOR = '/sayanmramor-calculator/sayanmramor-calculator.html';
  const stoneOnlyUrl = stoneId => CONFIGURATOR + (stoneId ? '?stone=' + encodeURIComponent(stoneId) : '');

  // productKey: the direction page's product, or null on «Камень». options.firstTypes: the types
  // that lead the gallery in «Витрина» (the default) and in its colour order; «A-Z» and «Цена» stay plain.
  function init(productKey, options) {
    const firstTypes = (options && options.firstTypes) || [];
    const buildUrl = stoneId => (productKey ? ShowroomData.buildConfiguratorUrl(productKey, stoneId) : stoneOnlyUrl(stoneId));
    const search = document.getElementById('stoneSearch');
    const filtersBox = document.getElementById('stoneFilters');
    const status = document.getElementById('stoneStatus');
    const grid = document.getElementById('stoneGrid');
    const more = document.getElementById('stoneMore');
    const cta = document.getElementById('configureCta');
    const chosen = document.getElementById('configureStone');

    let stones = [];
    let filtered = [];
    let shown = 0;
    const state = { types: [], countries: [], colors: [], price: null, sort: 'show-asc' };
    let selected = null;

    cta.href = buildUrl(null);
    // In the bar at the foot, the one thing that stays in view all the way through the stones.
    if (window.Picks) {
      const way = window.Picks.link(document);
      if (productKey) way.href = window.Picks.PAGE + '?product=' + encodeURIComponent(productKey);   // «Собрать» there keeps this page's product
      cta.parentNode.insertBefore(way, cta);
    }

    // The empty state as in the page's HTML: «Не выбран» plus a tail that
    // site.css drops on very narrow screens (the bar keeps its one line).
    function emptyChoice() {
      const tail = document.createElement('span');
      tail.className = 'configure-tail';
      tail.textContent = ' - подберёте в конфигураторе';
      return ['Не выбран', tail];
    }

    // The bar at the foot (2026-11-07, the audit: on a phone the capsule above and the bar below took
    // 118 px of 812, and «Не выбран» on every page read as an error): it comes up only once the
    // visitor has scrolled past most of the first screen, or has chosen a stone, and it says nothing
    // about the stone until one is chosen. css/site.css hides it under .js until .is-shown.
    const bar = cta.closest ? cta.closest('.configure-bar') : null;
    // It steps aside (.is-aside) while the request form or the footer is on screen (experiment,
    // round 1: on a phone it lay over the name and phone fields with their buttons, and over the
    // footer's phone and e-mail -- right where the visitor writes or looks for a way to call).
    const aside = new Set();
    const showBar = () => {
      if (!bar) return;
      const far = (window.scrollY || 0) > (window.innerHeight || 800) * 0.6;
      bar.classList.toggle('is-shown', far || !!selected);
      bar.classList.toggle('is-aside', aside.size > 0);
      bar.classList.toggle('has-stone', !!selected);
    };
    if (bar && window.addEventListener) {
      let raf = 0;
      window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; showBar(); }); }, { passive: true });
      if (typeof IntersectionObserver !== 'undefined') {
        const io = new IntersectionObserver(entries => {
          entries.forEach(e => { if (e.isIntersecting) aside.add(e.target); else aside.delete(e.target); });
          showBar();
        });
        [document.getElementById('offer'), document.querySelector('.site-footer')].forEach(t => { if (t) io.observe(t); });
      }
      showBar();
    }

    function renderSelection() {
      cta.href = buildUrl(selected && selected.id);
      if (selected) chosen.textContent = selected.name;
      else chosen.replaceChildren(...emptyChoice());
      chosen.classList.toggle('is-empty', !selected);
      showBar();
      grid.querySelectorAll('.stone-card').forEach(card => {
        card.setAttribute('aria-pressed', String(!!selected && card.dataset.id === selected.id));
      });
    }

    // ---- The stone, large (js/stone-view.js) ----
    // A press on the card's corner button opens the stone over the page (the owner chose concept
    // «Б. Шторка», 2026-11-15): its arrows turn through this gallery as it is filtered and sorted;
    // its action leads to the configurator with this stone; its note to this page's request.
    let view = null;
    const canView = StoneView.canView;
    // While the window is open the page's address is the stone's, so the address line can be sent too.
    function putAddress(id) {
      if (window.history && window.history.replaceState) window.history.replaceState(window.history.state, '', stoneAddress(window.location.href, id));
    }
    function openView(stone, viaKeys) {
      if (!view) view = StoneView.create({ list: () => filtered, action: { label: 'Рассчитать в конфигураторе', href: s => buildUrl(s.id) }, offer: true,
        onShow: s => putAddress(s.id), onClose: () => putAddress('') });
      view.open(stone, viaKeys);
    }

    function cardFor(stone) {
      const li = document.createElement('li');
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'stone-card';
      card.dataset.id = stone.id;
      card.setAttribute('aria-pressed', String(!!selected && selected.id === stone.id));
      const media = document.createElement('span');
      media.className = 'stone-card-media';
      if (stone.image) {
        const img = document.createElement('img');
        img.src = stone.image;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('error', () => img.remove());
        media.appendChild(img);
      }
      if (isArtificial(stone)) {
        const made = document.createElement('span');
        made.className = 'stone-card-made';
        made.textContent = 'Искусственный камень';
        media.appendChild(made);
      }
      const name = document.createElement('span');
      name.className = 'stone-card-name';
      name.textContent = stone.name;
      const kind = document.createElement('span');
      kind.className = 'stone-card-type';
      kind.textContent = stone.type;
      card.append(media, name, kind);
      // «от … ₽/м²» -- the stone's lowest price per m2, as the configurator's card shows it.
      if (stone.price != null) {
        const price = document.createElement('span');
        price.className = 'stone-card-price';
        price.textContent = 'от ' + PriceFilter.formatRub(stone.price) + ' ₽/м²';
        card.appendChild(price);
      }
      card.addEventListener('click', () => {
        // A press chooses the stone (the bar below), a second press lets it go, as before. The stone
        // opens large only by its own button on the photo (the owner, 2026-11-12: a dialog on every
        // press got in the way of choosing).
        selected = selected && selected.id === stone.id ? null : stone;
        renderSelection();
      });
      li.appendChild(card);
      if (canView()) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'stone-open';
        open.setAttribute('aria-haspopup', 'dialog');
        open.setAttribute('aria-label', 'Открыть крупно: ' + stone.name);
        open.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/></svg>';
        // It only opens: choosing the stone would change the bottom bar behind the window (2026-11-12,
        // the owner: the background jerked on a phone); the window has its own «Рассчитать» and «В подборку».
        open.addEventListener('click', e => openView(stone, e.detail === 0));
        li.appendChild(open);
      }
      const picks = window.Picks;
      if (picks) li.appendChild(picks.heart(document, picks.STONES, stone.id, stone.name));
      return li;
    }

    function showMore() {
      const next = filtered.slice(shown, shown + PAGE_SIZE);
      const frag = document.createDocumentFragment();
      next.forEach(stone => frag.appendChild(cardFor(stone)));
      grid.appendChild(frag);
      shown += next.length;
      more.hidden = shown >= filtered.length;
    }

    let resetBtn = null;
    function apply() {
      const query = search.value;
      filtered = sortStones(filterStones(stones, Object.assign({ query }, state)), state.sort);
      if (/^(show|tone)-/.test(state.sort)) filtered = typesFirst(filtered, firstTypes);
      grid.innerHTML = '';
      shown = 0;
      status.textContent = filtered.length ? 'Камней: ' + filtered.length : 'Ничего не найдено';
      if (resetBtn) resetBtn.hidden = !hasActiveFilters(Object.assign({ query }, state));
      paintWays();
      showMore();
    }

    // ---- The filter row: pills that open a panel, one panel at a time ----
    const closers = [];
    const closeAll = except => closers.forEach(c => { if (c !== except) c(); });
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

    function dropdown(name, buildPanel) {
      const box = el('div', 'stone-dd');
      box.dataset.filter = name;
      const btn = el('button', 'stone-dd-btn');
      btn.type = 'button';
      btn.setAttribute('aria-haspopup', 'true');
      btn.setAttribute('aria-expanded', 'false');
      const label = el('span', 'stone-dd-label');
      btn.append(label, el('span', 'stone-dd-caret'));
      const panel = el('div', 'stone-dd-panel');
      panel.hidden = true;
      box.append(btn, panel);
      const close = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
      closers.push(close);
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const open = panel.hidden;
        closeAll();
        if (open) { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
      });
      panel.addEventListener('click', e => e.stopPropagation());
      buildPanel(panel);
      return { box, btn, label, close };
    }

    // «Страна» / «Тип» / «Цвет»: a list to tick; the pill counts what is ticked.
    function listFilter(name, title, key, values) {
      const dd = dropdown(name, panel => {
        values.forEach(v => {
          const option = el('label', 'stone-dd-option');
          const box = el('input');
          box.type = 'checkbox';
          box.value = v;
          box.addEventListener('change', () => {
            state[key] = [...panel.querySelectorAll('input:checked')].map(i => i.value);
            update();
            apply();
          });
          option.append(box, el('span', null, v));
          panel.appendChild(option);
        });
      });
      function update() {
        const n = state[key].length;
        dd.label.textContent = n ? title + ' (' + n + ')' : title;
        dd.btn.classList.toggle('is-active', n > 0);
      }
      update();
      return {
        box: dd.box,
        reset() { dd.box.querySelectorAll('input').forEach(i => { i.checked = false; }); state[key] = []; update(); dd.close(); },
        set(chosen) { dd.box.querySelectorAll('input').forEach(i => { i.checked = chosen.includes(i.value); }); state[key] = values.filter(v => chosen.includes(v)); update(); dd.close(); },
      };
    }

    // «Цена»: the «от» / «до» fields and the slider; the pill names the range.
    function priceFilter() {
      const ends = PriceFilter.bounds(stones.map(s => s.price));
      if (!ends) return null;
      let control = null;
      const dd = dropdown('price', panel => {
        panel.classList.add('stone-dd-price');
        control = PriceFilter.mount(panel, {
          min: ends.min, max: ends.max, label: 'Цена камня, ₽/м²', prices: stones.map(s => s.price),
          onChange: value => { state.price = value; update(); apply(); },
        });
      });
      function update() {
        const text = PriceFilter.summary(state.price);
        dd.label.textContent = text ? 'Цена: ' + text : 'Цена';
        dd.btn.classList.toggle('is-active', !!text);
      }
      update();
      return { box: dd.box, reset() { control.reset(); state.price = null; update(); dd.close(); } };
    }

    // «Витрина» / «Цвет» / «A-Z» / «Цена ↑»: one of four; the chosen one again turns its direction
    // («Витрина» has only one).
    function sortControl() {
      const box = el('div', 'stone-sort');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', 'Сортировка');
      const buttons = ['show', 'tone', 'name', 'price'].map(field => {
        const b = el('button', 'stone-sort-btn');
        b.type = 'button';
        b.dataset.field = field;
        b.dataset.dir = 'asc';
        b.addEventListener('click', () => {
          const [current] = state.sort.split('-');
          if (current === field && field === 'show') return;
          if (current === field) b.dataset.dir = b.dataset.dir === 'asc' ? 'desc' : 'asc';
          else buttons.forEach(x => { x.dataset.dir = 'asc'; });
          state.sort = field + '-' + b.dataset.dir;
          paint();
          apply();
        });
        return b;
      });
      function paint() {
        buttons.forEach(b => {
          const on = state.sort.startsWith(b.dataset.field + '-');
          b.textContent = SORT_LABELS[b.dataset.field + '-' + b.dataset.dir];
          b.setAttribute('aria-pressed', String(on));
        });
      }
      paint();
      box.append(...buttons);
      return box;
    }

    // A page's own ways into the gallery by type (the kitchen's advice, experiment, round 1):
    // <button data-stone-types="Гранит|Кварцит"> ticks exactly those types in «Тип»; again, it unticks
    // them. A type the catalogue does not hold today is left out; a button with none left stays hidden.
    const ways = [...document.querySelectorAll('[data-stone-types]')];
    const sameTypes = types => types.length > 0 && types.length === state.types.length && types.every(t => state.types.includes(t));
    const wayTypes = new Map();
    function paintWays() {
      wayTypes.forEach((types, b) => b.setAttribute('aria-pressed', String(sameTypes(types))));
    }
    function enableWays(typeFilter, typeOptions) {
      ways.forEach(b => {
        const types = b.dataset.stoneTypes.split('|').filter(t => typeOptions.includes(t));
        b.hidden = !types.length;   // the page's inline script shows them all at first, to hold their room
        if (!types.length) return;
        wayTypes.set(b, types);
        const count = b.querySelector('.stone-way-count');
        if (count) count.textContent = stones.filter(s => types.includes(s.type)).length + ' в каталоге';
        b.addEventListener('click', () => {
          typeFilter.set(sameTypes(types) ? [] : types);
          apply();
          const controls = filtersBox && filtersBox.closest('.stone-controls');
          if (controls && controls.getBoundingClientRect().top > window.innerHeight * 0.5) controls.scrollIntoView({ block: 'start', behavior: 'smooth' });
        });
      });
      const box = ways.length ? ways[0].closest('.stone-ways') : null;
      if (box) { box.hidden = ways.every(b => b.hidden); box.inert = false; }
    }

    function renderFilters() {
      if (!filtersBox) return;
      const typeOptions = listOptions(stones, 'type');
      const typeFilter = listFilter('category', 'Тип', 'types', typeOptions);
      enableWays(typeFilter, typeOptions);
      const parts = [
        listFilter('country', 'Страна', 'countries', listOptions(stones, 'countries')),
        typeFilter,
        listFilter('color', 'Цвет', 'colors', listOptions(stones, 'colors')),
        priceFilter(),
      ].filter(Boolean);
      resetBtn = el('button', 'stone-reset', 'Сбросить');
      resetBtn.type = 'button';
      resetBtn.hidden = true;
      resetBtn.addEventListener('click', () => {
        search.value = '';
        parts.forEach(p => p.reset());
        apply();
      });
      const row = el('div', 'stone-filter-row');
      row.append(...parts.map(p => p.box), resetBtn);
      filtersBox.replaceChildren(row, sortControl());
      filtersBox.hidden = false;
      document.addEventListener('click', () => closeAll());
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
    }

    search.addEventListener('input', apply);
    more.addEventListener('click', showMore);
    // The page's inline script held the room of the filters, the plates and «Показать ещё»
    // (.is-waiting); the real ones are in place now.
    function ready() {
      const section = grid.closest && grid.closest('.stone-section');
      if (section) section.classList.remove('is-waiting');
      if (filtersBox) filtersBox.inert = false;
    }

    fetch(STONE_INDEX_URL)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(data => {
        stones = normalizeStones(data);
        search.disabled = false;
        renderFilters();
        // A link from a photo's caption brings the stone's name: it stands in the search, and the
        // one stone of that very name opens at once (experiment, round 2).
        const query = linkedQuery(window.location && window.location.search);
        if (query) search.value = query;
        apply();
        ready();
        const shared = linkedStone(window.location && window.location.search);
        const linked = shared ? stones.find(s => s.id === shared) : exactStone(stones, query);
        if (linked && canView()) openView(linked);
        else if (shared && !linked) status.textContent = 'Камня по этой ссылке уже нет в каталоге. Посмотрите, что есть сейчас.';
      })
      .catch(() => {
        grid.innerHTML = '';
        if (filtersBox) filtersBox.hidden = true;
        ways.forEach(b => { b.closest('.stone-ways').hidden = true; });
        more.hidden = true;
        ready();
        status.textContent = 'Не удалось загрузить каталог камня - выберите камень в конфигураторе.';
      });
  }

  return { STONE_INDEX_URL, STONE_SLABS_URL, neighbour, inStock, priceSpan, stockDate, STONE_IMAGE_BASE, PAGE_SIZE, SHOWCASE, SORT_LABELS, ARTIFICIAL_TYPES, isArtificial, linkedQuery, exactStone, linkedStone, stoneAddress, normalizeStones, listOptions, filterStones, sortStones, typesFirst, hasActiveFilters, stoneOnlyUrl, init };
});
