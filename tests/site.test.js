// tests/site.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const SiteCommon = require('../js/site.js');
const SiteHeader = require('../js/header.js');

const site = path.join(__dirname, '..');
const pages = ['index.html', 'katalog.html', 'raboty.html', 'showroom.html']
  .concat(fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f));
// The two legal pages: the policy and, since 2026-12-07, the consent of its own (152-ФЗ since 1.09.2025).
const legal = ['privacy.html', 'soglasie.html'];

test('between pages: every page opts in inline, before its stylesheets; the header stays out of it', () => {
  const tokens = fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8');
  assert.match(tokens, /::view-transition-old\(card-photo\)/);
  assert.doesNotMatch(tokens, /@view-transition \{/, 'from a stylesheet the switch comes too late for the first render');
  assert.doesNotMatch(fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8'), /view-transition/);
  pages.concat(legal).forEach(p => {
    const html = fs.readFileSync(path.join(site, p), 'utf8');
    const rule = html.indexOf('<style>@view-transition { navigation: auto; }</style>');
    assert.ok(rule > 0 && rule < html.indexOf('css/tokens.css'), p);
  });
});

test('between pages: a browser without them gets the fade, only when it came from this origin', () => {
  const head = fs.readFileSync(path.join(site, 'index.html'), 'utf8').match(/<script>(if \(!\('onpagereveal'[^<]*)<\/script>/);
  assert.ok(head, 'index.html carries the script');
  pages.concat(legal).forEach(p => {
    const html = fs.readFileSync(path.join(site, p), 'utf8');
    const script = html.indexOf(head[0]);
    assert.ok(script > 0 && script < html.indexOf('css/tokens.css'), p);
  });
  const run = (win, referrer, type) => {
    const added = [];
    new Function('window', 'document', 'location', 'performance', head[1])(
      win,
      { referrer, documentElement: { classList: { add: c => added.push(c) } } },
      { origin: 'https://a.example' },
      { getEntriesByType: () => [{ type }] },
    );
    return added;
  };
  assert.deepEqual(run({}, 'https://a.example/x.html', 'navigate'), ['page-fade']);
  assert.deepEqual(run({ onpagereveal: null }, 'https://a.example/x.html', 'navigate'), [], 'real transitions there');
  assert.deepEqual(run({}, '', 'navigate'), [], 'a first visit');
  assert.deepEqual(run({}, 'https://a.example.evil/x.html', 'navigate'), [], 'another site');
  assert.deepEqual(run({}, 'https://a.example/x.html', 'reload'), [], 'a reload');
});

test('between pages: without them only a plain press on a link to another page of this origin waits for the fade', () => {
  const here = { href: 'https://a.example/site/index.html?x=1', origin: 'https://a.example', pathname: '/site/index.html', search: '?x=1' };
  const press = over => Object.assign({ defaultPrevented: false, detail: 1, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false }, over);
  const link = (href, attrs = {}) => ({ href, target: attrs.target || '', hasAttribute: name => name in attrs });
  const fades = (e, l) => SiteCommon.leavesWithFade(e, l, here);
  assert.equal(fades(press(), link('https://a.example/site/katalog.html')), true);
  assert.equal(fades(press(), link('https://a.example/site/index.html')), true, 'the same page without its query');
  assert.equal(fades(press(), link('https://a.example/site/index.html?x=1#offer')), false, 'an anchor on this page');
  assert.equal(fades(press(), link('https://b.example/')), false, 'another site');
  assert.equal(fades(press(), link('tel:+74952155145')), false);
  assert.equal(fades(press(), link('mailto:sayan-mramor@yandex.ru')), false);
  assert.equal(fades(press(), link('https://a.example/x.html', { target: '_blank' })), false);
  assert.equal(fades(press(), link('https://a.example/x.pdf', { download: '' })), false);
  ['ctrlKey', 'metaKey', 'shiftKey', 'altKey', 'defaultPrevented'].forEach(k => assert.equal(fades(press({ [k]: true }), link('https://a.example/x.html')), false, k));
  assert.equal(fades(press({ detail: 0 }), link('https://a.example/x.html')), false, 'from the keyboard');
  assert.equal(fades(press({ button: 1 }), link('https://a.example/x.html')), false, 'the middle button');
});

test('between pages: only the pressed card\'s photo goes along, and only a frame in the clear', () => {
  const frameAt = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  const linkIn = (selector, frame, frameSelector) => ({
    closest: s => (s === selector ? { querySelector: q => (q === frameSelector ? frame : null) } : null),
  });
  const frame = frameAt(200, 500);
  assert.equal(SiteCommon.pressedCardPhoto(linkIn('.home-group', frame, '.home-group-frame'), 80, 800), frame);
  assert.equal(SiteCommon.pressedCardPhoto(linkIn('.home-showroom', frame, '.home-showroom-house'), 80, 800), frame);
  assert.equal(SiteCommon.pressedCardPhoto(linkIn('.home-group', frameAt(40, 340), '.home-group-frame'), 80, 800), null, 'under the header');
  assert.equal(SiteCommon.pressedCardPhoto(linkIn('.home-group', frameAt(600, 900), '.home-group-frame'), 80, 800), null, 'below the screen');
  assert.equal(SiteCommon.pressedCardPhoto({ closest: () => null }, 80, 800), null, 'any other link');
});

// The header and the buttons it uses live in css/header.css, shared with the
// configurator; the site loads it before css/site.css.
const headerAndSiteCss = () => fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8') + '\n' + fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
// The pages' own CSS / JS carry ?v=<hash> (scripts/stamp_assets.js); the tests below read the links without it.
const unstamp = html => html.replace(/\?v=[0-9a-f]{8}"/g, '"');
const headerSection = () => { const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8'); return h.slice(h.indexOf('/* ---- Header: the capsule')); };

function filesIn(dir, ext) {
  return fs.readdirSync(path.join(site, dir), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? filesIn(path.join(dir, e.name), ext) : e.name.endsWith(ext) ? [path.join(dir, e.name)] : []);
}

test('SiteCommon exports the expected functions', () => {
  assert.equal(typeof SiteCommon.renderPortfolio, 'function');
  assert.equal(typeof SiteCommon.loadPortfolio, 'function');
});

// Path convention (see README, «Локальный запуск»): one server rooted at
// D:\ serves this site as /sayanmramor-site/ and the calculator as
// /sayanmramor-calculator/. Every page loads only this site's own CSS/JS -- never a
// calculator script or stylesheet, and never through <base>.
test('every page loads only this site\'s own CSS/JS, and every file exists', () => {
  pages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.ok(!/<base\b/i.test(html), page + ': <base> is not allowed');
    const refs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="stylesheet"[^>]*\shref)="([^"]+)"/g)].map(m => m[1].replace(/\?v=[0-9a-f]{8}$/, ''));
    assert.ok(refs.length > 0, page);
    refs.forEach(ref => {
      assert.ok(ref.startsWith('/sayanmramor-site/'), page + ': ' + ref + ' is not a /sayanmramor-site/ file');
      assert.ok(fs.existsSync(path.join(site, ref.slice('/sayanmramor-site/'.length))), page + ': missing ' + ref);
    });
  });
});

// The only two contracts with the calculator: links to the configurator
// page, and the stone data in /sayanmramor-calculator/data/ (stone-index.json and the images
// it names). Any other /sayanmramor-calculator/ reference would couple the site to the
// calculator's internals.
test('site code references the calculator only through the configurator URL and /sayanmramor-calculator/data/', () => {
  const sources = pages.concat(filesIn('js', '.js'), filesIn('css', '.css'));
  sources.forEach(file => {
    const text = fs.readFileSync(path.join(site, file), 'utf8');
    [...text.matchAll(/\/sayanmramor-calculator\/[^\s"'`)<>]*/g)].forEach(([ref]) => {
      assert.ok(ref.startsWith('/sayanmramor-calculator/sayanmramor-calculator.html') || ref.startsWith('/sayanmramor-calculator/data/'),
        file + ': ' + ref + ' is outside the site -> calculator contract');
    });
  });
});

test('site tests never load calculator modules', () => {
  filesIn('tests', '.js').forEach(file => {
    const text = fs.readFileSync(path.join(site, file), 'utf8');
    assert.ok(!/require\([^)]*calculator[\\/]/.test(text) && !/import[^;]*calculator[\\/]/.test(text), file);
  });
});

// ---- Home: the scenes ---------------------------------------------------------------

const homeHtml = () => fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const sectionOf = (html, start) => html.slice(html.indexOf(start), html.indexOf('</section>', html.indexOf(start)));
// Every photograph a direction's own page shows: inline items and its portfolio key.
function photosOfPage(page) {
  const portfolio = JSON.parse(fs.readFileSync(path.join(site, 'data', 'portfolio.json'), 'utf8'));
  const html = fs.readFileSync(path.join(site, page), 'utf8');
  const inline = [...html.matchAll(/image: '([^']+)'/g)].map(m => m[1]);
  const key = html.match(/SiteCommon\.loadPortfolio\('([^']+)'/);
  return inline.concat(key ? portfolio[key[1]].map(p => p.image) : []);
}

// The width and height of a WebP photograph, from its header.
function webpSize(file) {
  const b = fs.readFileSync(file);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test('all 16 pages share one header: <header class="site-header"> and header.js, no masthead anywhere', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.match(html, /<header class="site-header">/, page);
    assert.ok(html.includes('js/header.js'), page);
    assert.doesNotMatch(html, /mast-|masthead\.js|home-hero\.js/, page);
  });
});


// ---- Header: one row, «Изделия» panel with the 13 directions in five groups ----------

const NAV_START = '<nav class="site-nav"';
const navOf = html => html.slice(html.indexOf(NAV_START), html.indexOf('</nav>'));
const DIRECTIONS = {
  'Лестницы': 'categories/lestnitsy.html', 'Ступени': 'categories/stupeni.html',
  'Полы': 'categories/poly.html', 'Стены': 'categories/steny.html', 'Панно': 'categories/panno.html',
  'Подоконники': 'categories/podokonniki.html', 'Камины': 'categories/kaminy.html',
  'Кухня': 'categories/stoleshnitsy-kuhnya.html', 'Ванная': 'categories/stoleshnitsy-vannaya.html',
  'Фасады': 'categories/fasady.html',
  'Спа зоны': 'categories/spa-zony.html', 'Хаммамы': 'categories/hammamy.html', 'Бассейны': 'categories/basseyny.html',
};
const GROUPS = [
  ['Лестницы и ступени', ['Лестницы', 'Ступени']],
  ['Интерьер', ['Полы', 'Стены', 'Панно', 'Подоконники', 'Камины']],   // (2026-10-14, the owner: «Пространство» -> «Интерьер»)
  ['Кухня и ванная', ['Кухня', 'Ванная']],
  ['Фасады', ['Фасады']],
  ['Спа и бассейны', ['Спа зоны', 'Хаммамы', 'Бассейны']],
];
// One header on every page but the showroom: the home page has the same header as the other 15.
const headerPages = pages.filter(p => p !== 'showroom.html').concat(legal);

test('every page: the header is «Изделия» (a panel with all 13 directions in five groups), Камень, Готовые изделия, Работы, Шоурум (a panel: the house, the way in, its rooms), Контакты', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const nav = navOf(html);
    const panel = nav.slice(nav.indexOf('<details class="nav-drop nav-products">'), nav.indexOf('</details>'));
    assert.ok(panel.includes('<summary'), page);
    const groups = [...panel.matchAll(/<div class="nav-group">\s*<p class="nav-group-title">([^<]+)<\/p>([\s\S]*?)<\/ul>/g)]
      .map(m => [m[1], [...m[2].matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(a => [a[2], a[1]])]);
    assert.deepEqual(groups, GROUPS.map(([title, names]) => [title, names.map(n => [n, '/sayanmramor-site/' + DIRECTIONS[n]])]), page);
    // The places in order: the products' panel, the ready-made pieces, the showroom's panel, the contacts.
    const places = [...nav.matchAll(/\n      (?:<details class="([^"]+)">\s*<summary[^>]*>([^<]+)<\/summary>|<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>)/g)]
      .map(m => (m[1] ? ['details:' + m[1], m[2]] : ['a:' + m[3], m[4]]));
    assert.deepEqual(places, [
      ['details:nav-drop nav-products', 'Изделия'],
      ['a:/sayanmramor-site/kamen.html', 'Камень'],
      ['a:/sayanmramor-site/katalog.html', 'Готовые изделия'],
      ['a:/sayanmramor-site/raboty.html', 'Работы'],   // (2026-12-26, the owner's audit)
      ['details:nav-drop nav-showroom', 'Шоурум'],
      ['a:/sayanmramor-site/index.html#contacts', 'Контакты'],
    ], page);
    const showroom = nav.slice(nav.indexOf('<details class="nav-drop nav-showroom">'));
    assert.match(showroom, /<a class="nav-showroom-house" href="\/sayanmramor-site\/showroom\.html" tabindex="-1" aria-hidden="true"><img src="\/sayanmramor-site\/assets\/home\/showroom-house-640\.webp"[^>]*alt="" width="640" height="400" loading="lazy"/, page);
    assert.match(showroom, /<p class="nav-showroom-title">Дом из натурального камня<\/p>/, page);
    assert.match(showroom, /<a class="btn btn-primary nav-showroom-enter" href="\/sayanmramor-site\/showroom\.html">Открыть шоурум<\/a>/, page);
    const rooms = [...showroom.matchAll(/<li><a href="\/sayanmramor-site\/showroom\.html#(\w+)">([^<]+)<\/a><\/li>/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(rooms, [['hall', 'Холл'], ['living', 'Гостиная'], ['kitchen', 'Кухня'], ['staircase', 'Лестница'], ['bathroom', 'Ванная']], page);
  });
  ['showroom-house-640.webp', 'showroom-house-1600.webp'].forEach(f => assert.ok(fs.existsSync(path.join(site, 'assets', 'home', f)), f));
});

test('the page\'s own direction is marked active (and aria-current) in the panel, and «Изделия» is marked too; «Готовые изделия» is its own item', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const nav = navOf(html);
    const active = [...nav.matchAll(/<a class="active" href="([^"]+)" aria-current="page">([^<]+)<\/a>/g)].map(m => m[1]);
    const isDirection = page.startsWith('categories/');
    assert.deepEqual(active, isDirection || ['katalog.html', 'kamen.html', 'raboty.html'].includes(page) ? ['/sayanmramor-site/' + page] : [], page);
    assert.equal(nav.includes('<summary class="active">Изделия</summary>'), isDirection, page);
    assert.equal((nav.match(/aria-current/g) || []).length, active.length, page);
  });
});

test('every page: the header button keeps its full name, with «изделие» as the tail hidden on very narrow screens; one menu button', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.ok(html.includes('<a class="btn btn-secondary site-header-cta" href="/sayanmramor-calculator/sayanmramor-calculator.html" aria-label="Создать изделие"><span>Создать<span class="site-header-cta-tail"> изделие</span></span></a>'), page);
    assert.equal((html.match(/<button class="nav-toggle" type="button" aria-controls="siteNav" aria-expanded="false" aria-label="Меню">/g) || []).length, 1, page);
    assert.ok(html.includes('id="siteNav"'), page);
  });
  const css = headerAndSiteCss();
  // On a phone the capsule holds the name and the menu button; «Создать изделие» waits inside the open menu, full width.
  assert.match(css, /\.js \.site-header-cta \{ display: none; \}/);
  assert.match(css, /\.js \.site-header\.menu-open \.site-header-cta \{ order: 4; display: inline-flex;/);
});

test('every page: «Заказать» beside «Создать изделие» -- to the request form on the page where it has one, else to the home page\'s; at the open menu\'s foot on a phone, and the menu closes on it', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const href = html.includes('id="offer"') ? '#offer' : '/sayanmramor-site/index.html#offer';
    assert.ok(html.includes('<div class="site-header-actions"><a class="btn btn-primary site-header-order" href="' + href + '">Заказать</a><a class="btn btn-secondary site-header-cta"'), page);
  });
  const css = headerAndSiteCss();
  assert.match(css, /\.js \.site-header-actions \{ display: none; \}/);
  assert.match(css, /\.js \.site-header\.menu-open \.site-header-actions \{ order: 4; display: flex;/);
  const js = fs.readFileSync(path.join(site, 'js', 'header.js'), 'utf8');
  assert.match(js, /closest\('\.site-nav a, \.site-header-actions a'\)/);
});

test('header.js is loaded deferred on every header page; the «js» flag is set before the stylesheet', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.equal((html.match(/<script src="\/sayanmramor-site\/js\/header\.js(?:\?v=[0-9a-f]{8})?" defer><\/script>/g) || []).length, 1, page);
    const flag = html.indexOf("document.documentElement.classList.add('js')");
    assert.ok(flag > 0 && flag < html.indexOf('<link rel="stylesheet"'), page);
  });
  const css = headerAndSiteCss();
  assert.ok(css.includes('@media (max-width: 1000px)'));
  assert.ok(css.includes('html.menu-lock'));
  assert.equal(SiteHeader.MOBILE_QUERY, '(max-width: 1000px)');
});

// A minimal DOM: just what header.js touches.
function fakeHeaderDom(mobile) {
  const doc = { activeElement: null, listeners: {} };
  function el(name, extra) {
    const classes = new Set();
    const attrs = {};
    return Object.assign({
      name, attrs, listeners: {},
      classList: {
        contains: c => classes.has(c),
        toggle(c, on) { const v = on === undefined ? !classes.has(c) : on; if (v) classes.add(c); else classes.delete(c); return v; },
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      focus() { doc.activeElement = this; },
    }, extra);
  }
  const summary = el('summary');
  const link = el('a', { closest: sel => (sel.split(', ').includes('.site-nav a') ? link : null) });
  const outside = el('outside', { closest: () => null });
  const toggle = el('toggle');
  const products = el('products', { open: false });
  products.contains = x => x === products || x === summary || x === link;
  products.querySelector = sel => (sel === 'summary' ? summary : null);
  const header = el('header', {
    querySelector: sel => ({ '.nav-toggle': toggle, '.nav-group a': link })[sel] || null,
    querySelectorAll: sel => (sel === '.nav-drop' ? [products] : []),
  });
  const rootEl = el('html');
  const mq = { matches: !!mobile, listeners: [], addEventListener(t, fn) { this.listeners.push(fn); } };
  Object.assign(doc, {
    documentElement: rootEl,
    querySelector: sel => (sel === '.site-header' ? header : null),
    addEventListener(type, fn) { (doc.listeners[type] = doc.listeners[type] || []).push(fn); },
  });
  const win = { matchMedia: () => mq };
  // An event goes to its target, then up through the header (if the target is inside it) to the document.
  const inHeader = t => [products, summary, link, toggle].includes(t);
  const fire = (target, type, e) => {
    const ev = Object.assign({ type, target, preventDefault() { this.prevented = true; } }, e);
    (target.listeners[type] || []).forEach(fn => fn(ev));
    if (target === summary) (products.listeners[type] || []).forEach(fn => fn(ev));
    if (inHeader(target)) (header.listeners[type] || []).forEach(fn => fn(ev));
    if (type !== 'focusout') (doc.listeners[type] || []).forEach(fn => fn(ev));
    return ev;
  };
  return { doc, win, header, products, summary, link, outside, toggle, rootEl, mq, fire };
}

test('header.js, wide screen: Esc, a click outside and focus leaving close the «Изделия» panel; Esc returns focus to it', () => {
  const d = fakeHeaderDom(false);
  SiteHeader.init(d.doc, d.win);
  d.products.open = true;
  d.fire(d.doc, 'keydown', { key: 'Escape' });
  assert.equal(d.products.open, false);
  assert.equal(d.doc.activeElement, d.summary);
  d.products.open = true;
  d.fire(d.outside, 'click');
  assert.equal(d.products.open, false);
  d.products.open = true;
  d.fire(d.link, 'click');                         // inside: stays (the browser navigates)
  assert.equal(d.products.open, true);
  d.fire(d.products, 'focusout', { relatedTarget: d.outside });
  assert.equal(d.products.open, false);
  const ev = d.fire(d.summary, 'click');
  assert.ok(!ev.prevented, 'on a wide screen the summary toggles natively');
});

test('header.js, mobile: the button opens the menu with the products listed, locks the page scroll, Esc / a link / a wider window close it', () => {
  const d = fakeHeaderDom(true);
  SiteHeader.init(d.doc, d.win);
  assert.equal(d.summary.attrs.tabindex, '-1');
  assert.ok(d.fire(d.summary, 'click').prevented, 'the heading does not toggle');
  d.fire(d.toggle, 'click');
  assert.ok(d.header.classList.contains('menu-open'));
  assert.ok(d.rootEl.classList.contains('menu-lock'));
  assert.equal(d.toggle.attrs['aria-expanded'], 'true');
  assert.equal(d.toggle.attrs['aria-label'], 'Закрыть меню');
  assert.equal(d.products.open, true);
  d.fire(d.doc, 'keydown', { key: 'Escape' });
  assert.ok(!d.header.classList.contains('menu-open') && !d.rootEl.classList.contains('menu-lock'));
  assert.equal(d.toggle.attrs['aria-expanded'], 'false');
  assert.equal(d.products.open, false);
  assert.equal(d.doc.activeElement, d.toggle);
  d.fire(d.toggle, 'click');
  d.fire(d.link, 'click');
  assert.ok(!d.header.classList.contains('menu-open'), 'following a link closes the menu');
  d.fire(d.toggle, 'click');
  d.mq.matches = false;
  d.mq.listeners.forEach(fn => fn());
  assert.ok(!d.header.classList.contains('menu-open') && !d.rootEl.classList.contains('menu-lock'), 'back to a wide screen: the menu is closed');
  assert.equal(d.summary.attrs.tabindex, undefined);
});

test('header.js, mobile: opened by a tap the menu leaves focus alone (Safari drew a ring round the first row until the next touch, 2026-11-12); opened from the keyboard, focus goes to the first row', () => {
  const tapped = fakeHeaderDom(true);
  SiteHeader.init(tapped.doc, tapped.win);
  tapped.fire(tapped.toggle, 'click', { detail: 1 });
  assert.ok(tapped.header.classList.contains('menu-open'));
  assert.notEqual(tapped.doc.activeElement, tapped.link, 'a tap: no focus moved into the menu');
  const keyed = fakeHeaderDom(true);
  SiteHeader.init(keyed.doc, keyed.win);
  keyed.fire(keyed.toggle, 'click', { detail: 0 });
  assert.equal(keyed.doc.activeElement, keyed.link, 'Enter / Space: the first row has focus');
});

test('header.js, wide screen: a panel folds up before it closes (caught while folding, it stays); opening one folds the other away; no fold under reduced motion', () => {
  const timers = [];
  const listen = o => Object.assign(o, { listeners: {}, addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); } });
  function makeDrop(name) {
    const classes = new Set();
    const panel = listen({});
    const summary = listen({ attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, focus() {} });
    const drop = listen({
      name, open: false, panel, summary,
      classList: { contains: c => classes.has(c), toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } },
      querySelector: sel => (sel === 'summary' ? summary : sel === '.nav-panel' ? panel : null),
      contains: x => x === drop || x === summary || x === panel,
    });
    return drop;
  }
  const products = makeDrop('products'), showroom = makeDrop('showroom');
  const header = listen({ classList: { contains: () => false, toggle() {} }, querySelector: () => null,
    querySelectorAll: sel => (sel === '.nav-drop' ? [products, showroom] : []) });
  const doc = listen({ documentElement: { classList: { toggle() {} } }, querySelector: sel => (sel === '.site-header' ? header : null) });
  let reduce = false;
  const win = {
    matchMedia: q => ({ matches: q === SiteHeader.REDUCED_QUERY ? reduce : false, addEventListener() {} }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = () => {}; },
  };
  SiteHeader.init(doc, win);
  const click = drop => { const ev = { prevented: false, preventDefault() { this.prevented = true; } }; drop.summary.listeners.click.forEach(fn => fn(ev)); return ev; };
  const esc = () => doc.listeners.keydown.forEach(fn => fn({ key: 'Escape' }));

  products.open = true;
  esc();
  assert.ok(products.classList.contains('is-closing') && products.open, 'folding: still open, marked');
  products.panel.listeners.animationend.forEach(fn => fn());
  assert.ok(!products.open && !products.classList.contains('is-closing'), 'the fold ends: closed');

  products.open = true;
  assert.ok(click(products).prevented, 'its own name closes it -- by folding, not natively');
  assert.ok(products.classList.contains('is-closing'));
  assert.ok(click(products).prevented, 'caught while folding');
  assert.ok(products.open && !products.classList.contains('is-closing'), 'it stays open');
  timers[timers.length - 1].fn();
  assert.ok(products.open, 'the cancelled fold does not close it later');

  assert.ok(!click(showroom).prevented, 'a closed panel opens natively');
  assert.ok(products.classList.contains('is-closing'), 'and the other one folds away');
  assert.equal(timers[timers.length - 1].ms, SiteHeader.FOLD_MS);
  timers[timers.length - 1].fn();
  assert.equal(products.open, false);

  reduce = true;
  showroom.open = true;
  esc();
  assert.ok(!showroom.open && !showroom.classList.contains('is-closing'), 'reduced motion: closed at once');
});

test('the header points only at what exists: «Контакты» lands on the home page contacts, «Камень» on its own page (since 2026-11-02, the owner); no «Производство», no #stone / #production sections', () => {
  const home = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.equal((home.match(/id="contacts"/g) || []).length, 1);
  assert.doesNotMatch(home, /id="stone"|id="production"/);
  headerPages.forEach(page => {
    const nav = navOf(fs.readFileSync(path.join(site, page), 'utf8'));
    assert.doesNotMatch(nav, />Производство<|#stone|#production/, page);
    assert.match(nav, /<a (?:class="active" )?href="\/sayanmramor-site\/kamen\.html"(?: aria-current="page")?>Камень<\/a>/, page);
  });
});

test('the header is a floating capsule: sticky, never full width, fully rounded, a little translucent over a soft blur (solid where blur is missing), a hairline edge; it opens downward into the menu on a phone', () => {
  const css = headerAndSiteCss();
  assert.doesNotMatch(css, /nav-fade|nav-edges/);
  const header = headerSection();
  const start = header.indexOf('\n.site-header {');
  const rule = header.slice(start, header.indexOf('}', start));
  // Lower by the iPhone's clock where a page reaches the screen's top (viewport-fit=cover, the home page; the owner, 2026-11-12).
  assert.match(rule, /position: sticky; top: calc\(12px \+ env\(safe-area-inset-top, 0px\)\);/);
  assert.match(rule, /width: min\(1120px, calc\(100% - 2 \* var\(--gutter\)\)\); margin: calc\(12px \+ env\(safe-area-inset-top, 0px\)\) auto 0;/);
  assert.match(rule, /border-radius: 999px;/);
  // Glass since 2026-11-07 (the owner: «как в Telegram»): more see-through, a stronger blur, richer colour.
  assert.match(rule, /--capsule-bg: rgba\(255, 255, 255, 0\.74\);/);
  assert.match(rule, /--glass-blur: blur\(30px\) saturate\(1\.6\);/);
  assert.match(rule, /backdrop-filter: var\(--glass-blur\);/);
  assert.match(header, /\.site-header\.is-on-dark[^{]*\{\s*--capsule-bg: rgba\(22, 20, 18, 0\.7\);[^}]*--ink: #e9e7e1;/, 'over a dark place: dark glass, the header\'s ink turned light');
  // Everything that opens from the capsule is the same glass (the owner, 2026-11-07).
  const panel = header.slice(header.indexOf('\n.nav-panel {'), header.indexOf('}', header.indexOf('\n.nav-panel {')));
  assert.match(panel, /background: var\(--capsule-bg\);[^]*backdrop-filter: var\(--glass-blur\);/, 'the panels: the capsule\'s glass');
  assert.match(header, /@media \(min-width: 1001px\) \{\s*\.site-header \{ background: none; -webkit-backdrop-filter: none; backdrop-filter: none; \}\s*\.site-header::before \{/, 'on wide screens the capsule blurs on a layer of its own, so its panels can blur the page');
  assert.doesNotMatch(header, /\.site-header\.menu-open \{\s*--capsule-bg/, 'the open phone menu keeps the glass');
  assert.match(header, /@supports not \(\(-webkit-backdrop-filter: blur\(1px\)\) or \(backdrop-filter: blur\(1px\)\)\) \{\s*\.site-header \{ --capsule-bg: var\(--capsule-solid\); \}/);
  assert.doesNotMatch(header, /position: fixed/);
  // The places stand on the capsule's middle; the action is a pill set into its curve.
  assert.match(header, /grid-template-columns: minmax\(max-content, 1fr\) auto minmax\(max-content, 1fr\);/);   // each side at least what it holds (2026-11-02)
  assert.match(header, /\.site-header-cta \{\s*grid-column: 3; justify-self: end;[^}]*border-radius: 999px;/);
  // Open on a phone: only the list scrolls; the name, the close button and the action stay in view.
  assert.match(header, /\.js \.site-header\.menu-open \.site-nav \{[^}]*overflow-y: auto;/);
  // The brand's own letters belong to the name in the header alone (a hook; no font is shipped yet).
  assert.match(header, /\.site-header \.site-logo \{[^}]*font-family: var\(--font-brand, var\(--font\)\);/);
  assert.equal((css.match(/var\(--font-brand/g) || []).length, 1, 'used by that one rule only');
});

// ---- Typography: the site's own -------------------------------------------------------

test('typography: Montserrat for text, Unbounded for h1 / h2 and the name -- local files (no CDN), each with its licence; the showroom reads both, as the site', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8'), /--font: 'Montserrat', 'Helvetica Neue', Helvetica, Arial, sans-serif;/, 'the values live in css/tokens.css (2026-10-14)');
  assert.match(fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8'), /--font-display: 'Unbounded', 'Montserrat', Arial, sans-serif;/);
  assert.match(fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8'), /--font-brand: var\(--font-display\);/);
  assert.match(css, /\nh1, h2 \{ font-family: var\(--font-display\); font-weight: 600;/);
  const sr = fs.readFileSync(path.join(site, 'css', 'showroom.css'), 'utf8');
  assert.match(sr, /font-family: 'Montserrat', 'Helvetica Neue', Helvetica, Arial, sans-serif;/);
  assert.equal((sr.match(/@font-face \{ font-family: 'Montserrat';[^}]*url\(\.\.\/assets\/fonts\/montserrat-[a-z-]+-wght-normal\.woff2\)/g) || []).length, 3);
  assert.equal((sr.match(/@font-face \{ font-family: 'Unbounded';[^}]*url\(\.\.\/assets\/fonts\/unbounded-[a-z-]+-wght-normal\.woff2\)/g) || []).length, 2);
  ['.sr-logo', '.sr-caption-title', '.sr-panel-title', '.sr-fallback-title'].forEach(sel =>
    assert.match(sr, new RegExp('\\n\\' + sel + ' \\{[^}]*font-family: var\\(--sr-font-display\\);'), sel + ': the name and the titles in Unbounded (2026-10-10)'));
  const faces = [...css.matchAll(/@font-face \{ font-family: '([^']+)';[^}]*src: url\(\.\.\/assets\/fonts\/([^)]+\.woff2)\) format\('woff2-variations'\); unicode-range: [^;]+; \}/g)];
  assert.equal(faces.length, (css.match(/@font-face/g) || []).length, 'every face a local woff2 with its unicode-range');
  assert.deepEqual([...new Set(faces.map(f => f[1]))], ['Montserrat', 'Unbounded']);
  faces.forEach(([, , file]) => assert.ok(fs.existsSync(path.join(site, 'assets', 'fonts', file)), file));
  ['montserrat', 'unbounded'].forEach(f => assert.ok(fs.existsSync(path.join(site, 'assets', 'fonts', 'LICENSE-' + f + '.txt')), f));
  assert.doesNotMatch(css, /Golos|Source Serif|fonts\.googleapis|fonts\.gstatic/);
  headerPages.concat(['showroom.html', 'index.html']).forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    // Preloaded since 2026-11-03 (the owner: the fonts came late on the first visit), and only our own files.
    assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic/, page);
    [...html.matchAll(/rel="preload" href="([^"]+)" as="font"/g)].forEach(m => assert.match(m[1], /^\/sayanmramor-site\/assets\/fonts\//, page));
  });
});

test('header: the places are soft pills in the capsule -- the current one and the pointed one a faint fill, the keyboard ring the same shape; no line, no springs; the «Изделия» panel unfolds downward', () => {
  const css = headerAndSiteCss();
  const header = headerSection();
  assert.match(header, /\.site-nav > a, \.nav-drop > summary \{[^}]*height: 36px; padding: 0 14px; border-radius: 999px;[^}]*transition: color 0\.15s, background-color 0\.15s;/);
  assert.match(header, /\.site-nav > a\.active, \.nav-drop > summary\.active \{ color: var\(--ink\); background: var\(--glass-fill\); \}/);
  assert.match(header, /@media \(hover: hover\) \{ \.site-nav > a:hover, \.nav-drop > summary:hover \{[^}]*background: var\(--glass-fill\); \} \}/);
  assert.match(header, /\.nav-indicator \{ display: none; \}/, 'header.js may place its line; the capsule does not show it');
  const wide = css.slice(css.indexOf('@media (min-width: 1001px) {'), css.indexOf('@keyframes nav-panel-unfold'));
  assert.ok(wide.includes('.nav-drop[open] > .nav-panel { animation: nav-panel-unfold 0.22s var(--ease); }'));
  assert.ok(wide.includes('.nav-drop.is-closing > .nav-panel { animation: nav-panel-fold 0.18s var(--ease) forwards; pointer-events: none; }'), 'and folds back up when it closes');
  assert.match(css, /@keyframes nav-panel-unfold \{\s*from \{ clip-path: inset\(0 0 100% 0 round 24px\); \}/);
  assert.match(css, /@keyframes nav-panel-fold \{\s*from \{ clip-path: inset\(0 0 0 0 round 24px\);[^}]*\}\s*to \{ clip-path: inset\(0 0 100% 0 round 24px\);/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.nav-drop\[open\] > \.nav-panel, \.nav-drop\.is-closing > \.nav-panel \{ animation: none; \}/);
  assert.doesNotMatch(css, /nav-group:nth-child\(\d\) \{[^}]*animation-delay/);
});

test('header.js: a phone menu turned round mid-way starts from where its clip stands -- the bottom inset of the computed inset()', () => {
  assert.equal(SiteHeader.clipCut('inset(0px 0px 312.5px round 28px)'), 312.5);
  assert.equal(SiteHeader.clipCut('inset(0px round 28px)'), 0);
  assert.equal(SiteHeader.clipCut('inset(1px 2px 3px 4px)'), 3);
  assert.equal(SiteHeader.clipCut('none'), null);
});

test('header.js: the line rests under the current section, follows the pointer and the focus, and comes back', () => {
  const listeners = {};
  const on = owner => (type, fn) => { (listeners[owner + ':' + type] = listeners[owner + ':' + type] || []).push(fn); };
  const rect = (left, width) => ({ left, width, getBoundingClientRect: () => ({ left, width }) });
  const classes = () => { const set = new Set(); return { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c) }; };
  const summary = Object.assign(rect(400, 80), { classList: classes(), addEventListener: on('summary') });
  summary.classList.add('active');
  const contacts = Object.assign(rect(700, 70), { classList: classes(), addEventListener: on('contacts') });
  const bar = { className: '', style: {}, classList: classes(), setAttribute() {} };
  const box = rect(100, 1000);
  const nav = {
    parentNode: box, appended: null,
    querySelectorAll: () => [summary, contacts],
    appendChild(el) { this.appended = el; },
    contains: el => el === summary || el === contacts,
    addEventListener: on('nav'),
  };
  const header = { querySelector: sel => (sel === '.site-nav' ? nav : null) };
  const doc = { createElement: () => bar };
  const win = { addEventListener() {}, requestAnimationFrame: f => f() };
  const ind = SiteHeader.initIndicator(doc, win, header, { matches: false });
  assert.equal(nav.appended, bar);
  assert.equal(bar.className, 'nav-indicator');
  assert.equal(bar.style.transform, 'translateX(300px) scaleX(80)', 'rests under the current section');
  assert.ok(bar.classList.contains('is-on') && bar.classList.contains('is-ready'));
  listeners['contacts:mouseenter'][0]();
  assert.equal(bar.style.transform, 'translateX(600px) scaleX(70)', 'travels to the item under the pointer');
  listeners['nav:mouseleave'][0]();
  assert.equal(bar.style.transform, 'translateX(300px) scaleX(80)', 'comes back when the pointer leaves the row');
  listeners['contacts:focus'][0]();
  assert.equal(bar.style.transform, 'translateX(600px) scaleX(70)', 'and follows the keyboard focus');
  // On the home page (no current section) it is hidden at rest; on a narrow screen it is never shown.
  summary.classList.remove('active');
  const home = SiteHeader.initIndicator(doc, win, header, { matches: false });
  assert.ok(!bar.classList.contains('is-on'));
  ind.show(contacts);
  const narrow = SiteHeader.initIndicator(doc, win, header, { matches: true });
  narrow.show(contacts);
  assert.ok(!bar.classList.contains('is-on'));
  assert.ok(home);
});

// ---- Коммерческое предложение -------------------------------------------------------

test('the offer band on the 13 direction pages: the home page\'s «Получить расчёт» -- the master\'s photo, «Проект», the heading, the phone and Telegram, the questions starting at the name, the <noscript> fallback (2026-10-10)', () => {
  const offerPages = fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f);
  offerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const band = html.slice(html.indexOf('<section class="offer-band'), html.indexOf('</section>', html.indexOf('<section class="offer-band')));
    assert.match(band, /<img class="offer-talk-photo" src="\/sayanmramor-site\/assets\/home\/offer-master-040-480\.webp"/, page);
    assert.doesNotMatch(band, /offer-kicker/, page + ': no «Проект» above the heading (2026-10-15, the owner)');
    assert.match(band, /<h2 class="offer-title" id="offerTitle">Получить расчёт <span class="offer-title-soft">по вашему проекту<\/span><\/h2>/, page);
    // (2026-10-14, the owner: the same words as on the home page in every «Получить расчёт»)
    assert.match(band, /<p class="offer-lead">Оставьте телефон или почту - мастер свяжется и подготовит расчёт\.<\/p>/, page);
    assert.match(band, /<div class="offer-contact">\s*<p class="offer-phone">Или позвоните: <a href="tel:\+74952155145">\+7 \(495\) 215-51-45<\/a><\/p>\s*<p class="offer-phone offer-tg">Или напишите в Telegram: <a href="https:\/\/t\.me\/TeaN_SayanMramor" target="_blank" rel="noopener">@TeaN_SayanMramor<\/a><\/p>\s*<\/div>/, page + ': Telegram under the phone');
    assert.match(band, /<div class="offer-talk-main">\s*<div data-offer-form data-offer-steps data-preselect="[a-z-]+"><\/div>\s*<noscript><p class="offer-noscript">/, page);
    assert.doesNotMatch(band, /offer-reveal|offer-needs|Получите коммерческое предложение/, page + ': no trace of the old form');
  });
});

test('the offer form: fields in the order they are filled in, written lines (label over an underline), no frame or cells; the heading becomes the button; the form unfolds in place (no dialog)', () => {
  const OfferForm = require('../js/offer-form.js');
  assert.deepEqual(OfferForm.FIELDS, ['Направление', 'Имя', 'Телефон', 'Техническое задание']);
  assert.equal(typeof OfferForm.enhanceBand, 'function');
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.ok(src.indexOf("field(doc, id('direction'), FIELDS[0]") < src.indexOf("field(doc, id('name'), FIELDS[1]"));
  assert.ok(src.indexOf("field(doc, id('name'), FIELDS[1]") < src.indexOf("field(doc, id('phone'), FIELDS[2]"));
  assert.match(src, /'aria-expanded': 'false'/);
  assert.match(src, /first\.focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(src, /<dialog|showModal|window\.open/);
  // Since 2026-11-12 the request is e-mailed through server/lead.php: one POST, nothing else leaves the page.
  assert.doesNotMatch(src, /XMLHttpRequest|sendBeacon/);
  assert.equal((src.match(/method: 'POST'/g) || []).length, 1);
  [...src.matchAll(/fetch\(([^)]*)\)/g)].forEach(m => assert.ok(m[1] === 'url' || m[1] === "LEAD_URL, { method: 'POST', body: data }", 'fetch reads the site\'s own JSON (fetchJson) or sends the request: ' + m[1]));
  assert.match(OfferForm.NOT_SENT, /Заявки с сайта пока не отправляются/);
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.offer-band\.is-collapsible \.offer-reveal \{[^}]*grid-template-rows: 0fr; visibility: hidden;/);
  assert.match(css, /\.offer-band\.is-open \.offer-reveal \{[^}]*grid-template-rows: 1fr; visibility: visible;/);
  const band = css.slice(css.indexOf('/* ---- Коммерческое предложение'), css.indexOf('.offer-consent {'));
  assert.doesNotMatch(band, /gradient|backdrop-filter|box-shadow: 0 \d+px \d+px/);
  // Open, the form is a few written lines: two abreast, each an underline, no frame, no cells.
  const rule = sel => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.offer-form'), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(rule('.offer-form'), /border|background/);
  assert.doesNotMatch(rule('.offer-field'), /border|background/);
  assert.match(rule('.offer-input'), /border: 0; border-bottom: 1px solid var\(--line-control\);/);
  assert.match(rule('.offer-file'), /border-bottom: 1px solid var\(--line-control\);/);
  assert.doesNotMatch(css, /\.offer-field::(before|after)|counter\(offer-field/);
  assert.match(rule('.offer-consent'), /grid-column: 1 \/ -1;/);
  assert.match(rule('.offer-submit'), /grid-column: 1 \/ -1; justify-self: start;/);
  const phone = css.slice(css.indexOf('@media (max-width: 600px) {'));
  assert.match(phone, /\.offer-form \{ grid-template-columns: 1fr; \}/, 'one line per field on a phone');
});

test('the request stands open (data-offer-open) on the home page and on every direction page: no toggle, the questions in view', () => {
  const OfferForm = require('../js/offer-form.js');
  const home = homeHtml();
  assert.match(home, /<section class="offer-band offer-talk" id="offer" aria-labelledby="offerTitle" data-offer-open>/);
  fs.readdirSync(path.join(site, 'categories')).forEach(f => {
    const html = fs.readFileSync(path.join(site, 'categories', f), 'utf8');
    assert.match(html, /<section class="offer-band offer-talk" id="offer" aria-labelledby="offerTitle" data-offer-open>/, f);
  });
  const fakeBand = open => {
    const classes = new Set();
    const title = { querySelector: () => null, firstChild: null, appendChild() {} };
    const band = { hasAttribute: a => a === 'data-offer-open' && open, querySelector: s => (s === '.offer-title' ? title : s === '.offer-reveal' ? reveal : null), classList: { add: c => classes.add(c) } };
    const reveal = { id: '' };
    const doc = { createElement: () => ({ setAttribute() {}, appendChild() {}, addEventListener() {} }) };
    const container = { ownerDocument: doc, closest: () => band };
    return { container, classes };
  };
  const opened = fakeBand(true);
  assert.equal(OfferForm.enhanceBand(opened.container, {}, 1), null);
  assert.equal(opened.classes.size, 0, 'the open band is not made collapsible');
  const folded = fakeBand(false);
  assert.ok(OfferForm.enhanceBand(folded.container, {}, 2), 'a band without data-offer-open still gets its toggle');
  assert.ok(folded.classes.has('is-collapsible'));
});

test('«Где мы находимся»: one limestone plane, no cards -- the address column on the left, the map on the right in a plain 1 px frame, the verde pin kept', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const rule = sel => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.home-contacts'), /grid-template-columns: minmax\(0, 4fr\) minmax\(0, 7fr\);/);
  assert.doesNotMatch(rule('.contacts-card'), /background|border|radius|shadow/, 'the address column is not a card');
  assert.match(rule('.contacts-map-frame'), /border: 1px solid var\(--line-strong\);/);
  assert.doesNotMatch(rule('.contacts-map-frame'), /border-radius/, 'the map is a plain rectangle');
  assert.match(rule('.contacts-map canvas, .contacts-map [class*="scheme-layer"]'), /filter: grayscale\(1\) sepia\(0\.3\)/);
  assert.match(rule('.map-pin'), /color: var\(--accent\);/, 'the verde pin');
  // The section's own planes: no rounded corners (the map's popup and hint are the map's, not cards).
  // Its two buttons are round since 2026-12-17 (the owner: the press «как у Apple»), and the light of
  // the press takes their shape.
  const block = css.slice(css.indexOf('\n.home-contacts {'), css.indexOf('\n.map-pin {'))
    .split('\n').filter(l => !/^\.contacts-actions \.btn \{|^\.btn\[data-press\]|^  content: "";/.test(l)).join('\n');
  assert.doesNotMatch(block, /border-radius: (?!0|inherit)/, 'no rounded corners');
  assert.match(rule('.contacts-actions .btn'), /border-radius: 999px;/, 'the buttons round');
});

test('the «Изделия» panel (2026-10-20, the owner: «переноси на сайт»): every direction at once, the row under the pointer a faint fill, the group\'s photograph beside it; verde only for hover / the current page', () => {
  const css = headerAndSiteCss();
  const rule = sel => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.nav-products.is-rich > .nav-panel'), /width: min\(980px,[\s\S]*grid-template-columns: minmax\(0, 1fr\) 270px;/);
  assert.match(rule('.nav-products > .nav-panel'), /width: min\(720px,/, 'without JavaScript: the rows alone');
  assert.doesNotMatch(css, /counter\(nav-group/, 'no numbers before the groups');
  assert.match(rule('.nav-group.is-on'), /background: var\(--glass-fill\)/, 'the capsule\'s own faint fill');
  assert.match(rule('.nav-group a::before'), /background: var\(--accent\)[\s\S]*transform: scaleX\(0\)/);
  assert.match(css, /\.nav-group a:focus-visible::before, \.nav-group a\.active::before \{ transform: scaleX\(1\); \}/);
  assert.match(css, /@media \(hover: hover\) \{ \.nav-group a:hover::before \{ transform: scaleX\(1\); \} \}/);
  assert.match(rule('.nav-shot img.is-on'), /opacity: 1; transform: none;/);
  assert.match(css, /\.nav-group \.nav-group-row, \.nav-group \.nav-group-head \{ display: none; \}/, 'the phone\'s rows only in the phone menu');
});

test('the «Изделия» photographs: header.js builds them on the panel\'s own markup (so the configurator\'s copy gets them too), one crop of each kind per group in assets/nav/', () => {
  const js = fs.readFileSync(path.join(site, 'js', 'header.js'), 'utf8');
  const photos = JSON.parse('{' + js.match(/const NAV_PHOTOS = \{([^}]+)\}/)[1].replace(/'/g, '"') + '}');
  assert.deepEqual(Object.keys(photos), GROUPS.map(([title]) => title), 'a photograph for every group, by its title');
  Object.values(photos).forEach(slug => [['t', 168, 168], ['p', 640, 800], ['w', 800, 500]].forEach(([kind, w, h]) => {
    const file = path.join(site, 'assets', 'nav', kind + '-' + slug + '.webp');
    assert.ok(fs.existsSync(file), file);
    assert.deepEqual(webpSize(file), [w, h], file);
  }));
  assert.ok(fs.existsSync(path.join(site, 'assets', 'nav', 'SOURCES.md')));
  assert.equal(typeof SiteHeader.initProducts, 'function');
});

test('palette «basalt and serpentine»: limestone, warm stone, basalt, deep green-graphite, one verde accent; the showroom\'s copper only on the doorway\'s action; css/showroom.css untouched', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  [['--page', '#efede8'], ['--stone', '#e6e1d8'], ['--surface', '#f8f7f4'], ['--ink', '#1c1d1b'], ['--graphite', '#1e2320'], ['--accent', '#2a5446'], ['--accent-hover', '#1f4036'], ['--link', '#2a5446'], ['--accent-on-dark', '#7fa698']]
    .forEach(([name, value]) => assert.match(fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8'), new RegExp(name + ': ' + value + ';'), name + ' (css/tokens.css, 2026-10-14)'));
  // The old copper lives on only as the showroom's own colour.
  const copper = [...css.matchAll(/#b4562b/gi)].map(m => css.slice(css.lastIndexOf('\n', m.index), m.index));
  copper.forEach(line => assert.match(line, /--sr-copper/));
  // The home page's own palette and the showroom doorway of the redesign went with the dead code (2026-10-14).
  assert.match(css, /\.site-footer \{[^}]*background: var\(--graphite\);/, 'the footer stays dark');
  assert.doesNotMatch(css, /#0068d6|#007bff/, 'no blue');
  const sr = fs.readFileSync(path.join(site, 'css', 'showroom.css'), 'utf8');
  // (2026-10-15, the owner: the showroom's copper -> the site's green; the 3D scene untouched)
  assert.doesNotMatch(sr, /#b4562b|#9b4824|180, 86, 43|--sr-accent/i, 'no copper in the showroom');
  assert.match(sr, /\.sr-cta \{[^}]*background: var\(--accent\);/);
  assert.match(sr, /\.sr-cta:hover \{ background: var\(--accent-hover\); \}/);
  assert.match(sr, /\.sr-marker\.is-selected \.sr-marker-dot \{ background: var\(--accent\); box-shadow: 0 0 0 5px rgba\(42, 84, 70, 0\.45\)/);
  assert.match(sr, /--sr-panel-solid: #1e1a16;/);
});
test('the skip link is invisible until a key reaches it: not just above the top edge, where an iPhone pulled down shows it (the owner, 2026-12-16)', () => {
  const css = fs.readFileSync(path.join(site, 'css/site.css'), 'utf8');
  const rest = css.match(/\.skip-link:not\(:focus\)\s*\{([^}]*)\}/);
  assert.ok(rest, 'a rule for the skip link at rest');
  assert.match(rest[1], /clip-path:\s*inset\(50%\)/);
  assert.match(rest[1], /opacity:\s*0/);
});
test('every page: a skip link to <main id="main">; the active menu item is aria-current', () => {
  pages.filter(p => p !== 'showroom.html').forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.ok(html.includes('<a class="skip-link" href="#main">'), page);
    assert.equal((html.match(/<main[\s>]/g) || []).length, 1, page);
    assert.match(html, /<main [^>]*id="main"/, page);
    const nav = navOf(html);
    const active = nav.match(/<a class="active"[^>]*>/g) || [];
    const current = nav.match(/aria-current="page"/g) || [];
    assert.equal(current.length, active.length, page);
    active.forEach(a => assert.ok(a.includes('aria-current="page"'), page));
  });
});

test('the fireplace page: the category template on the kaminy key', () => {
  const html = fs.readFileSync(path.join(site, 'categories', 'kaminy.html'), 'utf8');
  assert.match(html, /<h1>Камины из камня<\/h1>/);
  assert.match(html, /SiteCommon\.loadPortfolio\('kaminy', document\.getElementById\('portfolioGrid'\)\);/);
  assert.match(html, /CategoryPage\.init\('kaminy'\);/);
  assert.match(html, /href="\/sayanmramor-calculator\/sayanmramor-calculator\.html\?product=kaminy"/);
});

// ---- Спа зоны / Хаммамы / Бассейны, footer, privacy, коммерческое предложение ----

const SITE_ONLY = [
  ['spa-zony', 'Спа зоны'], ['hammamy', 'Хаммамы'], ['basseyny', 'Бассейны'],
];

test('the site-only directions: their own page and photos, the offer form for that direction, no configurator', () => {
  SITE_ONLY.forEach(([slug, label]) => {
    const html = fs.readFileSync(path.join(site, 'categories', slug + '.html'), 'utf8');
    assert.match(html, new RegExp('<h1>' + label + ' из камня</h1>'), slug);
    assert.ok(html.includes('<a class="active" href="/sayanmramor-site/categories/' + slug + '.html" aria-current="page">' + label + '</a>'), slug);
    assert.ok(html.includes('<div data-offer-form data-offer-steps data-preselect="' + slug + '"></div>'), slug);
    assert.doesNotMatch(html, /CategoryPage|configure-bar|product=/, slug + ' is not a configurator product');
    const photos = [...html.matchAll(/image: '([^']+)'/g)].map(m => m[1]);
    assert.ok(photos.length >= 2, slug);
    photos.forEach(src => assert.ok(fs.existsSync(path.join(site, src.replace('/sayanmramor-site/', ''))), src));
  });
});

test('every page but the showroom has the footer: directions, contacts, VK and the privacy link', () => {
  pages.filter(p => p !== 'showroom.html').concat(legal).forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const footer = html.slice(html.indexOf('<footer class="site-footer">'), html.indexOf('</footer>'));
    assert.ok(footer.length > 0, page);
    SITE_ONLY.forEach(([slug, label]) => assert.ok(footer.includes('<a href="/sayanmramor-site/categories/' + slug + '.html">' + label + '</a>'), page + ' ' + label));
    assert.ok(footer.includes('<a href="/sayanmramor-site/privacy.html">Политика конфиденциальности</a>'), page);
    assert.ok(footer.includes('href="https://vk.com/sayanmramorru"'), page);
    assert.ok(footer.includes('ОГРН: 1197746382569'), page);
    assert.doesNotMatch(footer, /privacy-policy\.php/, page);
  });
});

test('the privacy policy page: the old site text, from «Город Москва» to its date, with the cookie section (2026-11-08)', () => {
  const html = fs.readFileSync(path.join(site, 'privacy.html'), 'utf8');
  assert.match(html, /<h1>Политика конфиденциальности<\/h1>/);
  assert.ok(html.includes('<p>Город Москва</p>'));
  assert.ok(html.includes('<h2>8. Файлы cookie и данные в браузере</h2>'));
  assert.ok(html.includes('<h2>9. Заключительные положения</h2>'));
  assert.ok(html.includes('<p>Дата размещения: 17.01.2022</p>'));
  const article = html.slice(html.indexOf('<article'), html.indexOf('</article>'));
  assert.ok(html.includes('<p>Редакция от 26.12.2026</p>'));
  // 8.6 (2026-11-16, the owner): AR uses the camera inside the browser or the system, the site never gets it
  assert.ok(html.includes('<p>8.6. Режим дополненной реальности (AR)'));
  // 3.5 the files and the room photo, 8.7 the room photo (2026-12-07)
  // 8.8 (2026-12-07): Yandex Metrika with its session replay; the request's fields stay out of the recording
  assert.ok(html.includes('<p>8.8. Сайт использует сервис веб-аналитики «Яндекс Метрика»'));
  assert.equal((article.match(/<(p|h2)>/g) || []).length, 62);
});

test('the offer form lists every direction of the site, the three new ones included', () => {
  const OfferForm = require('../js/offer-form.js');
  const labels = OfferForm.DIRECTIONS.map(d => d.label);
  ['Спа зоны', 'Хаммамы', 'Бассейны', 'Ванная', 'Кухня', 'Камины', 'Готовые изделия'].forEach(l => assert.ok(labels.includes(l), l));
  assert.equal(new Set(OfferForm.DIRECTIONS.map(d => d.key)).size, OfferForm.DIRECTIONS.length);
  const home = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.ok(home.includes('<div data-offer-form data-offer-steps></div>'));
  assert.equal((home.match(/data-offer-form/g) || []).length, 1, 'one offer block on the home page');
});

test('the offer band: on the home page and all 13 direction pages, each preselecting its own direction; never on «Готовые изделия»', () => {
  const OfferForm = require('../js/offer-form.js');
  const labelOf = Object.fromEntries(OfferForm.DIRECTIONS.map(d => [d.key, d.label]));
  const directionPages = fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f);
  assert.equal(directionPages.length, 13);
  const band = html => (html.match(/<section class="offer-band[^"]*" id="offer"/g) || []).length;
  directionPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.equal(band(html), 1, page);
    const key = (html.match(/<div data-offer-form data-offer-steps data-preselect="([^"]+)"><\/div>/) || [])[1];
    const active = (html.match(/<a class="active"[^>]*>([^<]+)<\/a>/) || [])[1];
    assert.equal(labelOf[key], active, page + ': the form picks the page\'s own direction');
    assert.ok(unstamp(html).includes('<script src="/sayanmramor-site/js/offer-form.js"></script>'), page);
    assert.match(unstamp(html), /<script src="\/sayanmramor-site\/js\/offer-handoff\.js"><\/script>\s*<script src="\/sayanmramor-site\/js\/phone-field\.js"><\/script>\s*<script src="\/sayanmramor-site\/js\/jpeg-clean\.js"><\/script>\s*<script src="\/sayanmramor-site\/js\/offer-form\.js">/, page + ': the hand-off, the phone field, the JPEG cleaning, then the request');
    assert.ok(html.indexOf('class="offer-band offer-talk"') > 0 && html.indexOf('class="offer-band offer-talk"') < html.indexOf('</main>'), page + ': inside main, before the footer');
  });
  const home = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.equal(band(home), 1);
  assert.ok(home.includes('<div data-offer-form data-offer-steps></div>'), 'the home page lets the visitor choose (no preselect), in three questions');
  const katalog = fs.readFileSync(path.join(site, 'katalog.html'), 'utf8');
  assert.equal(band(katalog), 0);
  assert.doesNotMatch(katalog, /data-offer-form|offer-form\.js/);
  assert.equal(OfferForm.DIRECTIONS.length, 15);   // 13 directions, «Готовые изделия», «Эксклюзивное изделие»
});

test('the privacy policy: e-mails, site addresses and phones are links, as on the old site (phones added)', () => {
  const html = fs.readFileSync(path.join(site, 'privacy.html'), 'utf8');
  const article = html.slice(html.indexOf('<article'), html.indexOf('</article>'));
  const links = [...article.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(m => [m[1], m[2]]);
  const by = prefix => links.filter(([href]) => href.startsWith(prefix));
  // One mailbox since 2026-11-12 (the owner): sayan-mramor@yandex.ru instead of info@ and sales@sayanmramor.ru.
  assert.equal(by('mailto:').length, 6);
  by('mailto:').forEach(([href, text]) => assert.equal(href, 'mailto:sayan-mramor@yandex.ru', text));
  assert.equal(by('https://sayanmramor.ru/').length, 7);
  assert.equal(by('tel:+74952155145').length, 2);
  assert.equal(links.length, 15);
  // No other text became a link.
  links.forEach(([, text]) => assert.match(text, /^sayan-mramor@yandex\.ru$|^https:\/\/sayanmramor\.ru\/?$|^\+ ?7\(495\)215-51-45$/));
  assert.doesNotMatch(html, /(info|sales)@sayanmramor\.ru/, 'the old addresses are gone');
});

test('hover only where there is a pointer: every :hover rule sits in @media (hover: hover); focus keeps its own rules', () => {
  ['site.css', 'showroom.css'].forEach(name => {
    const css = fs.readFileSync(path.join(site, 'css', name), 'utf8');
    const loose = css.split('\n').filter(line => line.includes(':hover')
      && !line.startsWith('@media (hover: hover)') && !/^\s+\S/.test(line) && !line.trim().startsWith('/*'));
    assert.deepEqual(loose, [], name);
  });
});

test('step 0 fixes: the phone\'s contacts line up with their heading; touch targets of 44 px in the menus; the configure bar shortens instead of cutting off', () => {
  const css = headerAndSiteCss();
  assert.doesNotMatch(css, /\.contacts-card \{ padding:/, 'no card padding left over on phones');
  assert.match(css, /\.js \.nav-group a \{ min-height: 44px;/);
  assert.match(css, /@media \(max-width: 540px\) \{\s*\.configure-stone \.configure-tail \{ display: none; \}\s*\}/);
  assert.match(css, /@media \(max-width: 420px\) \{\s*\.configure-cta \.configure-tail \{ display: none; \}\s*\}/);
});

test('the showroom draws its icons: no ✕ / ← / → typed as text; the cross is an SVG line icon, the arrows the site\'s arrow', () => {
  const html = fs.readFileSync(path.join(site, 'showroom.html'), 'utf8');
  const ui = fs.readFileSync(path.join(site, 'js', 'showroom', 'showroom-ui.js'), 'utf8').replace(/\/\/.*$/gm, '');
  const state = fs.readFileSync(path.join(site, 'js', 'showroom', 'showroom-state.js'), 'utf8').replace(/\/\/.*$/gm, '');
  [html.replace(/<!--[\s\S]*?-->/g, ''), ui, state].forEach(src => assert.doesNotMatch(src, /[✕×←→]/));
  assert.equal((html.match(/class="sr-close"[^>]*aria-label="Закрыть"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">/g) || []).length, 3, 'the card, «Все изделия», «Связаться»');
  const sr = fs.readFileSync(path.join(site, 'css', 'showroom.css'), 'utf8');
  assert.match(sr, /--sr-arrow: url\([^)]*stroke-width='2' stroke-linecap='square'/);
});

// ---- Home: the static page (rebuilt on 4ad72f4's structure, in the site's own system) -----

test('the home page is static: header, hero, the works, from stone to object, what can be ordered, exclusive pieces, the showroom, about, who trusts us, the request, where we are, footer -- and no script of the redesign', () => {
  const html = homeHtml();
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const order = [...main.matchAll(/<section class="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['home-hero', 'wrap home-works', 'wrap home-s2o', 'wrap home-products', 'wrap home-exclusive', 'home-showroom', 'wrap home-about', 'wrap home-trust', 'offer-band offer-talk', 'wrap home-contacts']);
  assert.match(html, /<main class="home" id="main">/);
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1].replace('/sayanmramor-site/', '').replace(/\?v=[0-9a-f]{8}$/, ''));
  assert.deepEqual(scripts, ['js/intro.js', 'js/header.js', 'js/consent.js', 'js/contacts-map.js', 'js/picks.js', 'js/offer-handoff.js', 'js/phone-field.js', 'js/jpeg-clean.js', 'js/offer-form.js', 'js/site.js', 'js/press.js']);
  assert.doesNotMatch(html, /data-(hero|wall|portal|mast|dock)\b|class="mast|home-main|night-hero|wall-slab|offer-drawing|portal-veil/);
  // The redesign's modules were removed in the clean-up (2026-10-14): no page loaded them.
  ['masthead.js', 'home-hero.js', 'home-wall.js', 'home-portal.js', 'home-request.js'].forEach(f =>
    assert.ok(!fs.existsSync(path.join(site, 'js', f)), f + ' is gone'));
});

test('about: one grid -- the Donatoni wide, the cutter upright beside it, the words over the cutter; no figures, no motion (the owner, 2026-10-12, 2026-11-07)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const about = sectionOf(homeHtml(), '<section class="wrap home-about"');
  assert.deepEqual([...about.matchAll(/<figure class="home-about-shot home-about-shot-(\w+)">/g)].map(m => m[1]), ['wide', 'tall'],
    'one grid (2026-10-11): the Donatoni wide, the cutter upright beside it');
  assert.match(css, /\.home-about-shot-wide \{ grid-column: 1 \/ 10; \}[\s\S]*\.home-about-shot-tall \{ grid-column: 10 \/ -1; \}/);
  assert.match(css, /\.home-about-lead \{ grid-column: 10 \/ -1;/, 'the words over the cutter: one right-hand edge');
  assert.doesNotMatch(css, /home-about-facts|home-why/, 'no figures and no «Почему выбирают нас» (2026-11-07, the owner: «А. Убрать»)');
  assert.doesNotMatch(css, /about-motion|about-count|about-word|@keyframes about-/, 'no animation left in «О компании»');
  const js = fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8');
  assert.doesNotMatch(js, /mountAboutMotion|counterColumns/);
});

test('who trusts us as passes: the back of each tile says only what the link already holds -- the site without www', () => {
  assert.deepEqual(['https://www.vtb.ru/', 'https://mcx.gov.ru/', 'https://resobank.com/', 'not a url'].map(SiteCommon.trustSite),
    ['vtb.ru', 'mcx.gov.ru', 'resobank.com', '']);
  const js = fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8');
  const mount = js.slice(js.indexOf('function mountTrustMotion'), js.indexOf('mountTrustMotion(document, window)'));
  assert.match(mount, /prefers-reduced-motion: reduce\)'\)\.matches\) return;/, 'reduced motion: the tiles stay as they were');
  assert.match(mount, /back\.setAttribute\('aria-hidden', 'true'\)/, 'the back repeats the link for the eye only');
  assert.match(mount, /e\.pointerType !== 'mouse'/, 'the lean follows a mouse, not a finger');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /@media \(hover: hover\) \{\n  \.trust-motion \.trust-pass:hover \.trust-flip \{ transform: rotateY\(180deg\);/, 'turned over by hover only where there is a pointer');
  assert.match(css, /\.trust-motion \.trust-pass:focus-visible \.trust-flip \{ transform: rotateY\(180deg\); \}/, 'and by keyboard focus');
  assert.doesNotMatch(mount, /IntersectionObserver|is-in/, 'no entrance as the wall comes up the screen (2026-11-12, the owner)');
  assert.doesNotMatch(css, /trust-lay|trust-stamp|\.trust-motion(:not\()?\.is-in/, 'and no rules for one');
});

test('about, why us, who trusts us: the old site\'s three blocks -- its words and figures, the six companies each a link to its site, the logos on disk', () => {
  const html = homeHtml();
  const about = sectionOf(html, '<section class="wrap home-about"');
  // (2026-10-14, the owner after stage 2: no «О компании» above the heading)
  assert.doesNotMatch(about, /home-about-kicker|>О компании</);
  assert.match(about, /<h2 id="aboutTitle">Собственное производство в&nbsp;Московской области<\/h2>/);
  assert.match(about, /современным итальянским оборудованием/);
  // 2026-11-07 (the owner after the «что дешевит» audit, «А. Убрать»): the row of figures and «Почему выбирают нас?» are gone;
  // the founding year stays in the words.
  assert.match(about, /<p class="home-about-lead">«Саянмрамор» с&nbsp;2014 года обрабатывает камень/);
  assert.doesNotMatch(html, /home-about-facts|data-since|home-why|бюджетные/);
  assert.equal((about.match(/<figure class="home-about-shot /g) || []).length, 2, 'two photographs from the workshop');
  assert.doesNotMatch(about, /rutube|home-about-video/, 'no video (the owner, 2026-10-10)');

  const trust = sectionOf(html, '<section class="wrap home-trust"');
  assert.match(trust, /<h2 id="trustTitle">Нам доверяют<\/h2>/);
  assert.match(trust, /<div class="home-trust-panel">[\s\S]*<ul class="home-trust-wall">/, 'the words and the wall of tiles side by side (concept C, 2026-10-10)');
  const trustPanel = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8').match(/\.home-trust-panel \{[^}]*\}/)[0];
  assert.doesNotMatch(trustPanel, /background/, 'no ground of its own: between the two dark cards it stays on the limestone, so light and dark take turns');
  assert.doesNotMatch(trust, /2&#8239;301|home-trust-num/, 'no figure and no numbers on the tiles');
  const links = [...trust.matchAll(/<a class="home-trust-item" href="([^"]+)" target="_blank" rel="noopener">/g)].map(m => m[1]);
  // The three banks' own sites carry certificates of the Russian Trusted CA (the Ministry of Digital Development), which
  // Firefox and Chrome do not trust by default: a click showed a security warning (2026-11-14, the owner: first option).
  // Their tiles are logos only; the others still link out.
  assert.deepEqual(links, ['https://bamboobar.su/', 'https://mcx.gov.ru/', 'https://hlebnasushny.ru/']);
  ['trust-reso', 'trust-rshb', 'trust-vtb'].forEach(c => assert.match(trust, new RegExp('<li><span class="home-trust-item is-static"><img class="home-trust-logo ' + c + '"'), c + ' is a plain tile'));
  assert.doesNotMatch(trust, /resobank|rshb\.ru|vtb\.ru/, 'no address of those banks is left in the block');
  assert.equal((trust.match(/откроется в новой вкладке/g) || []).length, 3, 'each outside link says it opens a new tab');
  const trustCss = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(trustCss, /\.home-trust-item\.is-static::after \{ display: none; \}/, 'a plain tile has no arrow');
  assert.match(trustCss, /a\.home-trust-item:hover \{ box-shadow/, 'only a link answers the pointer');
  assert.doesNotMatch(trustCss, /\n  \.home-trust-item:hover/, 'no hover rule left that a plain tile would also get');
  assert.match(fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8'), /wall\.querySelectorAll\('a\.home-trust-item'\)/, 'only the links turn over to their stub');
  [...html.matchAll(/\/sayanmramor-site\/(assets\/(?:home\/trust\/|home\/about-|portfolio\/035)[^ "]+)/g)].forEach(m => assert.ok(fs.existsSync(path.join(site, m[1])), m[1]));
});

test('the home hero: the headline, one line and two plain actions on a real photo of our work -- the hammam, on the whole screen under a dark veil; no caption; nothing moves', () => {
  const hero = sectionOf(homeHtml(), '<section class="home-hero"');
  assert.match(hero, /<h1 id="heroTitle">Изделия из натурального камня на заказ<\/h1>/);
  assert.match(hero, /<p class="lead">Мрамор, оникс, кварцит и гранит\./);
  const actions = [...hero.matchAll(/<a class="btn (btn-\w+)" href="([^"]+)">([^<]+)<\/a>/g)].map(m => m.slice(1));
  assert.deepEqual(actions, [
    ['btn-primary', '#offer', 'Заказать'],   // to the request, as the header's, the main action (2026-10-19, the owner: in place of «Открыть шоурум», then first and green)
    ['btn-secondary', '/sayanmramor-calculator/sayanmramor-calculator.html', 'Создать изделие'],
  ]);
  const imgs = [...hero.matchAll(/<img [^>]*>/g)].map(m => m[0]);
  assert.equal(imgs.length, 1, 'one picture');
  // 2026-11-07, the owner chose «А. Хаммам»: a real photo of our work in place of the visualised washbasin.
  // Same day the owner made a panorama of it (a neural network widened the frame; the painted dome
  // replaced by the real one) and asked for that one photo on every screen, phones too; later the
  // same day the owner's own new frame of the hall (IMG_6710, 1536×1024) took its place; on
  // 2026-11-07 (later) the owner's hero.png (1448×1086, «давай эту фотку попробуем»).
  assert.match(imgs[0], /src="\/sayanmramor-site\/assets\/hero\/hammam-1448\.webp" alt="Хаммам[^"]+" width="1448" height="1086" fetchpriority="high" decoding="async"/);
  assert.doesNotMatch(imgs[0], /loading="lazy"/, 'the first picture is not held back');
  // the same photo in five widths (2026-12-14, the owner: «старое без перерисовки, но чётче»): a phone or a big
  // screen takes the width it needs; the cover crop on an upright screen needs 4/3 of the height
  assert.match(imgs[0], /srcset="\/sayanmramor-site\/assets\/hero\/hammam-960\.webp 960w, \/sayanmramor-site\/assets\/hero\/hammam-1448\.webp 1448w, \/sayanmramor-site\/assets\/hero\/hammam-2048\.webp 2048w, \/sayanmramor-site\/assets\/hero\/hammam-2880\.webp 2880w, \/sayanmramor-site\/assets\/hero\/hammam-3840\.webp 3840w" sizes="max\(100vw, 134vh\)"/);
  assert.doesNotMatch(hero, /<source /, 'one photo for every screen');
  [...hero.matchAll(/\/sayanmramor-site\/(assets\/hero\/[^ "]+)/g)].forEach(m => assert.ok(fs.existsSync(path.join(site, m[1])), m[1]));
  assert.doesNotMatch(hero, /home-hero-note|визуализация/, 'a real photo needs no caption');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.home-hero \{\s*display: grid;[^}]*margin-top: calc\(-74px - env\(safe-area-inset-top, 0px\)\);/, 'the picture runs under the floating header, and under the iPhone clock');
  assert.match(css, /\.js \.home-hero \{ margin-top: calc\(-66px - env\(safe-area-inset-top, 0px\)\); \}/);
  assert.match(css, /html:not\(\.js\) \.home-hero \{ margin-top: 0; \}/);
  assert.match(css, /\.home-hero \.lead \{[^}]*color: var\(--on-dark\);/, 'the lead in full light on the veil');
  assert.match(css, /\.home-hero-picture::after \{[^}]*linear-gradient\(90deg, rgba\(12, 9, 8, 0\.88\)/, 'a dark veil under the words');
  assert.match(css, /@media \(min-width: 901px\) and \(min-aspect-ratio: 101\/100\) \{\s*\.home-hero-content \{[^}]*bottom: max\(24px, calc\(50% - 3\.75vw \+ 24px\)\);[^}]*text-align: center;/, 'on a desktop the words stand in the middle, above the lounger');
  assert.match(css, /@media \(max-aspect-ratio: 1\/1\), \(max-width: 900px\) \{[\s\S]*?\.home-hero-picture::after \{ background: linear-gradient\(180deg,/, 'on a phone the veil darkens from above, over the words');
});

test('«От камня к изделию»: three real photographs in order -- the stone, its cutting, the finished piece -- each with alt, size, srcset and lazy loading; labels and arrows are decoration', () => {
  const sec = sectionOf(homeHtml(), '<section class="wrap home-s2o"');
  assert.match(sec, /<h2 id="s2oTitle">От камня к&nbsp;изделию<\/h2>/);
  assert.match(sec, /<p>Выбираем камень, проектируем форму и изготавливаем изделие по вашим размерам\.<\/p>/);
  const steps = [...sec.matchAll(/<li class="home-s2o-step">([\s\S]*?)<\/li>/g)].map(m => m[1]);
  assert.equal(steps.length, 3);
  const expected = [
    ['s2o-quartz-white-640.webp', 'Слэб полудрагоценного кварца Quartz White', 'Натуральный камень', 'Кварц Quartz White', '1', 'Камень'],
    ['s2o-making-045-640.webp', 'Обработка каменной плиты на станке с водой', 'Раскрой и обработка', 'Распил плиты и обработка кромки', '2', 'Производство'],
    ['s2o-kitchen-155-640.webp', 'Кухонная столешница и фартук с подсветкой из кварца Quartz White', 'Готовое изделие', 'Столешница и фартук с подсветкой', '3', 'Изделие'],
  ];
  steps.forEach((step, i) => {
    const [file, alt, title, text, n, label] = expected[i];
    const img = step.match(/<img [^>]*>/)[0];
    assert.match(img, new RegExp(`src="/sayanmramor-site/assets/home/${file.replace('.', '\\.')}"`));
    assert.match(img, new RegExp(`alt="${alt}" width="\\d+" height="\\d+" loading="lazy" decoding="async"`));
    assert.match(img, /srcset="[^"]+ \d+w, [^"]+ \d+w" sizes="[^"]+"/);
    [...img.matchAll(/\/sayanmramor-site\/(assets\/home\/[^ "]+)/g)].forEach(m => assert.ok(fs.existsSync(path.join(site, m[1])), m[1]));
    assert.match(step, new RegExp(`<span class="home-s2o-chip" aria-hidden="true"><b><span>${n}</span></b>${label}</span>`));
    assert.match(step, new RegExp(`<p class="home-s2o-cap"><strong>${title}</strong>${text}</p>`));
    assert.equal((step.match(/<span class="home-s2o-arrow" aria-hidden="true">/g) || []).length, i === 0 ? 0 : 1, 'an arrow on the seam before steps 2 and 3');
  });
  assert.doesNotMatch(sec, /<script|data-[a-z]+=/, 'static: no script, no hooks');
});

test('«От камня к изделию» in CSS: equal 4:5 cards laid over each other, the middle one lower, arrows on the seams, captions on one line; one column on phones (600 px), the words above the photographs from 900 px; a light lift under a pointer only', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const block = css.slice(css.indexOf('/* From stone to object'), css.indexOf('/* What can be ordered'));
  assert.ok(block.length > 500);
  assert.match(block, /\.home-s2o-steps \{[^}]*grid-template-columns: minmax\(0, 6fr\) minmax\(0, 1fr\) minmax\(0, 5fr\) minmax\(0, 1fr\) minmax\(0, 6fr\);/);
  assert.match(block, /\.home-s2o-step \{ display: grid; grid-row: 1 \/ 3; grid-template-rows: subgrid; grid-template-columns: subgrid; \}/);
  assert.match(block, /\.home-s2o-shot \{[^}]*aspect-ratio: 4 \/ 5;/);
  assert.match(block, /\.home-s2o-step:nth-child\(2\) \.home-s2o-card \{ margin-top: var\(--s2o-dy\); \}/);
  assert.match(block, /\.home-s2o-cap \{ grid-row: 2;/, 'all captions on the one row under the cards');
  assert.match(block, /@supports not \(grid-template-columns: subgrid\)/, 'a plain three-column fallback');
  const phones = css.slice(css.indexOf('@media (max-width: 600px) {\n  .offer-form'));
  assert.match(phones.slice(0, phones.indexOf('\n}\n')), /\.home-s2o-steps \{ display: block; \}[\s\S]*\.home-s2o-arrow-right \{ display: none; \}\s*\.home-s2o-arrow-down \{ display: block; \}/,
    'on phones the steps stand one under another and the arrow points down');
  // Motion only under a pointer and only when motion is welcome: one block, transform and opacity, no animations.
  const motionAt = block.indexOf('@media (hover: hover) and (prefers-reduced-motion: no-preference) {');
  assert.ok(motionAt > 0, 'the hover lift sits in one pointer + no-preference block');
  const motion = block.slice(motionAt, block.indexOf('\n}\n', motionAt));
  const outside = block.slice(0, motionAt) + block.slice(motionAt + motion.length);
  assert.doesNotMatch(outside, /:hover|transition|transform:/, 'nothing reacts or moves outside that block');
  assert.doesNotMatch(block, /animation|@keyframes/);
  // A layer of its own only for the moving photograph and its frame, so its motion never ends in a jump (2026-10-20, the owner).
  assert.doesNotMatch(block.replace(/\n {2}\.home-s2o-shot(?: img)? \{[^}]*will-change: transform; \}/g, ''), /will-change/);
  [...motion.matchAll(/transition: ([^;]+);/g)].forEach(m => m[1].split(/,\s*(?=[a-z-]+ \d)/).forEach(t => assert.match(t, /^(transform|opacity) 0\.\d+s cubic-bezier\(/, t)));
  assert.match(motion, /\.home-s2o-card:hover \.home-s2o-shot, \.home-s2o-card:hover::before \{ transform: translateY\(-6px\); \}/);
  assert.match(motion, /\.home-s2o-card:hover \.home-s2o-shot img \{ transform: scale\(1\.04\); \}/);
  // The step's digit: its box trimmed to the cap height, so the circle centres the figure.
  assert.match(block, /\.home-s2o-chip b span \{ display: block; line-height: 1; font-variant-numeric: tabular-nums; text-box: trim-both cap alphabetic; \}/);
});

test('«Что можно заказать»: one stone panel with the menu\'s five groups -- each a photograph, its name and its real links -- and the ready-made pieces on their own line, not a configurator direction', () => {
  const sec = sectionOf(homeHtml(), '<section class="wrap home-products"');
  assert.match(sec, /<h2 id="productsTitle">Что можно заказать<\/h2>/);
  // (2026-10-14, the owner: the agreed words under the heading)
  assert.match(sec, /<p class="home-order-lead">Выберите направление: покажем наши работы, подберём камень и посчитаем стоимость\.<\/p>/);
  // The page names the countertops in full; the menu keeps them short.
  const HOME_NAMES = { 'Кухня': 'Столешница на кухню', 'Ванная': 'Столешница в ванную' };
  const homeName = n => HOME_NAMES[n] || n;
  const directionOf = caption => DIRECTIONS[Object.keys(HOME_NAMES).find(n => HOME_NAMES[n] === caption) || caption];
  const groups = [...sec.matchAll(/<h3 class="home-group-title">([^<]+)<\/h3>\s*<ul>([\s\S]*?)<\/ul>/g)]
    .map(m => [m[1], [...m[2].matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(a => [a[2], a[1]])]);
  assert.deepEqual(groups, GROUPS.map(([title, names]) => [title, names.map(n => [homeName(n), '/sayanmramor-site/' + DIRECTIONS[n]])]));
  // Every group has its photograph, a decoration (alt=""): the group's name says what it is.
  const shots = [...sec.matchAll(/<span class="home-group-frame"><img class="home-group-shot" src="([^"]+)" alt="" width="720" height="300" loading="lazy" decoding="async"><\/span>\s*<h3 class="home-group-title">/g)];
  assert.equal(shots.length, 5);
  shots.forEach(([, src]) => assert.ok(fs.existsSync(path.join(site, src.replace('/sayanmramor-site/', ''))), src));
  // The panel's ground: the stone, a local file at three sizes (a tall cut for phones since 2026-11-07).
  const ground = [...sec.matchAll(/(?:srcset|src)="(\/sayanmramor-site\/assets\/home\/order\/bg-[^"]+)"/g)];
  assert.equal(ground.length, 3);
  ground.forEach(([, src]) => assert.ok(fs.existsSync(path.join(site, src.replace('/sayanmramor-site/', ''))), src));
  assert.match(sec, /<a class="home-order-go" href="\/sayanmramor-calculator\/sayanmramor-calculator\.html" aria-label="Создать изделие в конфигураторе"/);
  assert.doesNotMatch(sec, /home-feature/, 'the four works are gone: the panel has the photographs');
  assert.match(sec, /<a class="home-instock" href="\/sayanmramor-site\/katalog\.html">[\s\S]*?<span class="home-instock-title">Готовые изделия из камня<\/span>/);
  // Its two promises, each an icon (hidden from screen readers) and two lines.
  assert.deepEqual([...sec.matchAll(/<span class="home-instock-point"><svg [^>]*aria-hidden="true">[\s\S]*?<\/svg><span><b>([^<]+)<\/b>([^<]+)<\/span><\/span>/g)].map(m => [m[1], m[2]]),
    [['Фиксированная цена', 'Стоимость известна заранее'], ['Без ожидания расчёта', 'Сразу к выбору изделия']]);
  const groupLinks = sec.slice(sec.indexOf('home-groups'), sec.indexOf('home-instock'));
  assert.doesNotMatch(groupLinks, /katalog\.html/, 'the ready-made pieces are not one of the groups');
});

test('works in frames: the direction pages\' photos -- rounded, a soft shadow, a hairline edge; a light lift under a pointer only, never over each other', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const block = css.slice(css.indexOf('/* ---- Works in frames'), css.indexOf('/* ---- Готовые изделия'));
  assert.ok(block.length > 300, 'one block for both');
  assert.match(block, /\.portfolio-shot \{\s*position: relative; display: block; overflow: hidden; border-radius: 20px;[^}]*box-shadow: 0 0 0 1px rgba\(28, 29, 27, 0\.06\),/);
  assert.match(block, /\.portfolio-shot::after \{[^}]*inset 0 0 0 1px rgba\(255, 255, 255, 0\.22\)/);
  const motionAt = block.indexOf('@media (hover: hover) and (prefers-reduced-motion: no-preference) {');
  assert.ok(motionAt > 0);
  const motion = block.slice(motionAt, block.indexOf('\n}\n', motionAt));
  const outside = block.slice(0, motionAt) + block.slice(motionAt + motion.length);
  assert.doesNotMatch(outside, /:hover|transition|transform:/, 'nothing reacts or moves outside the pointer block');
  assert.doesNotMatch(block, /margin-(left|top): -|animation|@keyframes/, 'side by side: no overlap, no animations');
  assert.match(motion, /\.portfolio-item:hover \.portfolio-shot \{\s*transform: translateY\(-6px\);/);
  assert.match(motion, /transform: scale\(1\.04\);/);
  [...motion.matchAll(/transition: ([^;]+);/g)].forEach(m => m[1].split(/,\s*(?=[a-z-]+ \d)/).forEach(t => assert.match(t, /^(transform|box-shadow) 0\.\d+s cubic-bezier\(/, t)));
  // The photos sit in the frame: the frame rounds them, the photos themselves keep their shape.
  assert.match(css, /\.portfolio-item img \{ display: block; width: 100%; height: auto; aspect-ratio: auto 2 \/ 3; \}/);
  assert.doesNotMatch(css, /\.portfolio-item img \{[^}]*border-radius/);
});

test('the home showroom band: words, a plain link into the showroom and its house -- no veil, no doorway script', () => {
  const sec = sectionOf(homeHtml(), '<section class="home-showroom"');
  assert.match(sec, /<h2 id="showroomTitle">Дом из натурального камня<\/h2>/);
  assert.match(sec, /<a class="btn btn-on-dark" href="\/sayanmramor-site\/showroom\.html">Открыть шоурум<\/a>/);
  assert.match(sec, /<img src="\/sayanmramor-site\/assets\/home\/showroom-house-1600\.webp" alt="" width="1600" height="1000" loading="lazy"/);
  assert.doesNotMatch(sec, /data-portal/);
});

test('the home request is three questions to a master: a workshop photo, the heading and contacts on the left, the talk on the right; the noscript line stays', () => {
  const sec = sectionOf(homeHtml(), '<section class="offer-band offer-talk"');
  assert.match(sec, /data-offer-open/);
  assert.doesNotMatch(sec, /offer-kicker/, 'no «Проект» above the heading (2026-10-15, the owner)');
  assert.match(sec, /<h2 class="offer-title" id="offerTitle">Получить расчёт <span class="offer-title-soft">по вашему проекту<\/span><\/h2>/);
  // (2026-10-14, the owner after stage 2: the agreed words under the heading)
  assert.match(sec, /<p class="offer-lead">Оставьте телефон или почту - мастер свяжется и подготовит расчёт\.<\/p>/);
  // The photo: a real one from the workshop (assets/home/SOURCES.md), two sizes, lazy, described.
  const img = (sec.match(/<img class="offer-talk-photo"[^>]*>/) || [''])[0];
  assert.match(img, /srcset="\/sayanmramor-site\/assets\/home\/offer-master-040-480\.webp 480w, \/sayanmramor-site\/assets\/home\/offer-master-040-960\.webp 960w"/);
  assert.match(img, /alt="Мастер обрабатывает каменную плиту на станке"/);
  assert.match(img, /loading="lazy"/);
  ['offer-master-040-480.webp', 'offer-master-040-960.webp'].forEach(f => assert.ok(fs.existsSync(path.join(site, 'assets', 'home', f)), f));
  assert.match(sec, /<div class="offer-contact">\s*<p class="offer-phone">Или позвоните: [\s\S]*?<\/p>\s*<p class="offer-phone offer-tg">Или напишите в Telegram: <a href="https:\/\/t\.me\/TeaN_SayanMramor"/);
  assert.match(sec, /<div data-offer-form data-offer-steps><\/div>\s*<noscript><p class="offer-noscript">/);
  assert.doesNotMatch(sec, /offer-drawing|offer-notes|<svg/);
});

test('three questions (offer-form.js): what, how to address you, where to call; a phone has ten digits; the end says honestly that nothing is sent yet', () => {
  const OfferForm = require('../js/offer-form.js');
  assert.deepEqual(OfferForm.STEPS.map(s => s.chip), ['Изделие', 'Имя', 'Контакт']);
  assert.deepEqual(OfferForm.STEPS.map(s => s.q.join('')), ['Что будем делать из камня?', 'Как к вам обращаться?', 'Куда ответить с расчётом?']);
  ['+7 999 123-45-67', '89991234567', '+7 (495) 215-51-45'].forEach(v => assert.ok(OfferForm.phoneOk(v), v));
  ['', '123', '+7 999', 'abc'].forEach(v => assert.ok(!OfferForm.phoneOk(v), v));
  // The phone field (js/phone-field.js, 2026-11-13): a number of another country counts, a short one says how short.
  assert.ok(OfferForm.phoneOk('+375 29 123 45 67'));
  assert.match(OfferForm.contactProblem('+7 999', '').message, /не хватает 7 цифр/);
  assert.equal(OfferForm.contactProblem('+7 999', '').field, 'phone');
  assert.match(fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8'), /let viaKeys = false;/, 'the keyboard flag the focus rule reads is declared (a ReferenceError after every step, 2026-11-13)');
  // A phone or an e-mail, at least one; what is filled in must be right (2026-11-12, the owner).
  ['name@mail.ru', ' anna.k@yandex.ru ', 'a@b.co'].forEach(v => assert.ok(OfferForm.emailOk(v), v));
  ['', 'name', 'name@mail', '@mail.ru', 'na me@mail.ru'].forEach(v => assert.ok(!OfferForm.emailOk(v), v));
  assert.equal(OfferForm.contactProblem('+7 999 123-45-67', ''), null, 'a phone alone will do');
  assert.equal(OfferForm.contactProblem('', 'name@mail.ru'), null, 'an e-mail alone will do');
  assert.equal(OfferForm.contactProblem('+7 999 123-45-67', 'name@mail.ru'), null, 'both');
  assert.equal(OfferForm.contactProblem('', '').field, 'phone', 'neither: asked for one');
  assert.match(OfferForm.contactProblem('', '').message, /телефон или почту/);
  assert.equal(OfferForm.contactProblem('+7 999', 'name@mail.ru').field, 'phone', 'a broken phone is pointed out even beside a good e-mail');
  assert.equal(OfferForm.contactProblem('', 'name@mail').field, 'email');
  // Sent by e-mail since 2026-11-12 (the owner): the last screen says it was received.
  assert.match(OfferForm.DONE_NOTE, /Мы получили вашу заявку/);
  assert.doesNotMatch(OfferForm.DONE_NOTE + OfferForm.BOOKING.done, /настраивается/);
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  // Every direction of the site is an answer, and «Пока не знаю»; the name may be skipped; the phone and the consent are required.
  assert.match(src, /DIRECTIONS\.map\(d => d\.label\)\.concat\(\[UNSURE\]\)/);
  assert.match(src, /linkButton\('Можно без имени'/);
  assert.match(src, /const problem = contactProblem\(phoneField\.value\(\), email\.value\);/);
  assert.match(src, /const phoneField = PhoneField\.mount\(doc, \{ id: id\('phone'\) \}\);/);
  assert.match(src, /type: 'email', id: id\('email'\), name: 'email'/);
  assert.doesNotMatch(src, /type: 'tel', id: id\('phone'\), name: 'phone', className: 'talk-input'[^}]*required/, 'the phone alone is no longer required');
  assert.match(src, /if \(!consent\.checked\)/);
  assert.match(src, /c\.hasAttribute\('data-offer-steps'\) \? mountSteps\(c\) : mount\(c\)/);
  // The one thing that leaves the page: the request, to the handler on the old site's hosting.
  assert.equal(OfferForm.LEAD_URL, 'https://sayanmramor.ru/lead.php');
  assert.equal((src.match(/method: 'POST'/g) || []).length, 1, 'one POST: the request');
  assert.doesNotMatch(src, /XMLHttpRequest|sendBeacon/);
  assert.match(src, /if \(!ok\) \{ status\.textContent = SEND_FAILED; return; \}/, 'a failed send says so and stays on the question');
});

test('the request as the letter gets it (server/lead.php): the direction, the name, phone and e-mail, the piece with its link, the picks, the page; the trap for bots empty', async () => {
  const OfferForm = require('../js/offer-form.js');
  const calc = { kind: 'calc', query: 'product=stoleshnitsa_kuhnya&stone=s1&pv=1', product: 'Столешницы на кухню', stone: 'Taj Mahal', sizes: '2400 × 600 мм', price: '≈ 186 400 ₽', priced: true };
  const fields = OfferForm.leadFields({ direction: 'kuhnya', name: 'Анна', phone: '', email: 'anna@mail.ru', piece: calc },
    { origin: 'https://sanuax.github.io', page: 'https://sanuax.github.io/sayanmramor-site/', picks: 'https://sanuax.github.io/sayanmramor-site/podborka.html?s=a' });
  assert.equal(fields.direction, 'Кухня');
  assert.equal(fields.email, 'anna@mail.ru');
  assert.equal(fields.consent, '1');
  assert.equal(fields.website, '');
  assert.match(fields.piece, /^Столешницы на кухню · Taj Mahal\n2400 × 600 мм\n≈ 186 400 ₽\* \(ориентировочно\)\nОткрыть в калькуляторе: https:\/\/sanuax\.github\.io\/sayanmramor-calculator\/[^?]+\?product=stoleshnitsa_kuhnya/);
  assert.equal(OfferForm.pieceText(null), '');
  // Sending: a FormData POST to the handler; true only when it answers {ok: true}.
  const calls = [];
  class FormData { constructor() { this.parts = []; } append(...a) { this.parts.push(a); } }
  const win = ok => ({ FormData, fetch: (url, init) => { calls.push([url, init]); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok }) }); } });
  const plan = new Blob(['plan'], { type: 'application/pdf' });
  assert.equal(await OfferForm.sendLead(win(true), fields, [{ key: 'attachment', blob: plan, name: 'plan.pdf' }, { key: 'passport', blob: null }]), true);
  assert.equal(calls[0][0], 'https://sayanmramor.ru/lead.php');
  assert.equal(calls[0][1].method, 'POST');
  const sent = calls[0][1].body.parts.find(p => p[0] === 'attachment');
  assert.equal(sent[2], 'plan.pdf');
  assert.equal(await sent[1].text(), 'plan', 'the same bytes');
  assert.equal(sent[1].type, 'application/pdf');
  assert.ok(!calls[0][1].body.parts.some(p => p[0] === 'passport'), 'no passport, no part');
  assert.equal(await OfferForm.sendLead(win(false), fields, []), false);
  assert.equal(await OfferForm.sendLead({ FormData, fetch: () => Promise.reject(new Error('offline')) }, fields, []), false, 'offline: false, never a throw');
  assert.equal(await OfferForm.sendLead({}, fields, []), false, 'no fetch: false');
});

// 2026-11-22: on iPhones a request with the calculator's passport never arrived. The hosting's log: every
// such request from Safari, the Google app or Yandex Browser on iOS reached lead.php without its fields
// (422: no phone), and a small one -- the 195 KB passport was not in it; from Windows the same request went.
// The passport waits in IndexedDB from the calculator's page to the site's, and WebKit may no longer read
// such a stored Blob in another page: the whole body is then lost. Now every file is read into memory
// first; one that cannot be read stays out, and the request goes -- with a word in the letter.
test('a stored file that cannot be read (an iPhone) is left out: the request still goes, with its fields and a word that the file is missing', async () => {
  const OfferForm = require('../js/offer-form.js');
  const fields = OfferForm.leadFields({ direction: 'kuhnya', name: 'Анна', phone: '+7 999 123 45 67', email: '',
    piece: { kind: 'calc', query: 'product=stoleshnitsa_kuhnya&pv=1', product: 'Столешницы на кухню', stone: 'Taj Mahal', sizes: '2400 × 600 мм', price: '≈ 186 400 ₽', priced: true } }, { origin: 'https://sayanmramor.ru' });
  const calls = [];
  class FormData { constructor() { this.parts = []; } append(...a) { this.parts.push(a); } }
  const win = { FormData, Blob, fetch: (url, init) => { calls.push([url, init]); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }); } };
  const unreadable = { size: 195244, type: 'application/pdf', arrayBuffer: () => Promise.reject(new Error('WebKitBlobResource error 1')) };
  assert.equal(await OfferForm.sendLead(win, fields, [{ key: 'attachment', blob: null }, { key: 'passport', blob: unreadable, name: 'Паспорт.pdf' }]), true);
  const parts = calls[0][1].body.parts;
  assert.ok(!parts.some(p => p[0] === 'passport'), 'the unreadable file stays out');
  assert.equal(parts.find(p => p[0] === 'phone')[1], '+7 999 123 45 67', 'the fields go');
  assert.match(parts.find(p => p[0] === 'piece')[1], /^Столешницы на кухню · Taj Mahal\n[^]*\nПаспорт изделия не приложен/, 'the letter says the passport is missing (its link is above)');
  // A readable passport goes as a new Blob read into memory, never the stored object itself.
  calls.length = 0;
  const pdf = new Blob(['%PDF-1.7 passport'], { type: 'application/pdf' });
  assert.equal(await OfferForm.sendLead(win, fields, [{ key: 'passport', blob: pdf, name: 'Паспорт.pdf' }]), true);
  const passport = calls[0][1].body.parts.find(p => p[0] === 'passport');
  assert.notEqual(passport[1], pdf);
  assert.equal(await passport[1].text(), '%PDF-1.7 passport');
  assert.equal(passport[2], 'Паспорт.pdf');
  assert.doesNotMatch(calls[0][1].body.parts.find(p => p[0] === 'piece')[1], /не приложен/);
});

test('server/lead.php: mails sayan-mramor@yandex.ru from the hosting domain, only for the site\'s own pages, with a trap and a limit for bots', () => {
  const php = fs.readFileSync(path.join(site, 'server', 'lead.php'), 'utf8');
  assert.match(php, /const TO = 'sayan-mramor@yandex\.ru';/);
  assert.match(php, /const FROM = 'noreply@sayanmramor\.ru';/);
  assert.match(php, /const ALLOWED_ORIGINS = \['https:\/\/sanuax\.github\.io', 'https:\/\/sayanmramor\.ru', 'https:\/\/www\.sayanmramor\.ru'\];/);
  assert.match(php, /if \(field\('website'\) !== ''\)/, 'the trap');
  assert.match(php, /if \(!\$phoneOk && !\$emailOk\) answer\(422/, 'a phone or an e-mail, at least one');
  assert.match(php, /if \(field\('consent'\) !== '1'\) answer\(422/);
  assert.match(php, /RATE_LIMIT/);
  assert.match(php, /if \(\$emailOk\) \$headers\[\] = 'Reply-To: ' \. \$email;/);
  assert.doesNotMatch(php, /—/, 'no long dash');
});

// 2026-11-22 (the owner): back from the calculator the page showed the chips and the piece's card with its
// picture, and the question the client left off at (the name, the phone) hung under the screen's edge.
test('back from the calculator or the catalogue a phone is taken to the question, under the header; a wider screen keeps its place', () => {
  const OfferForm = require('../js/offer-form.js');
  const calls = [];
  const step = { hidden: false, scrollIntoView: o => calls.push(o) };
  const win = matches => ({ matchMedia: q => ({ matches: matches && q === '(max-width: 760px)' }) });
  assert.equal(OfferForm.scrollToQuestion(win(true), step), true);
  assert.deepEqual(calls, [{ block: 'start', behavior: 'instant' }], 'the question to the top, at once (the header is the page\'s scroll-padding)');
  assert.equal(OfferForm.scrollToQuestion(win(false), step), false, 'a wider screen shows the whole block');
  assert.equal(OfferForm.scrollToQuestion(win(true), { hidden: true, scrollIntoView() { throw new Error('a hidden step is not scrolled to'); } }), false);
  assert.equal(OfferForm.scrollToQuestion(win(true), null), false);
  assert.equal(OfferForm.scrollToQuestion({}, step), false, 'no matchMedia: left alone');
  assert.equal(calls.length, 1);
  // The form does it only for a client who came back with a piece (the address brings it), once the form stands on the
  // page and again as the page above settles, never over the client's own scrolling.
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.match(src, /if \(arrival && state\.piece\) bringToQuestion\(\);/);
  assert.match(src, /else if \(arrival\) arrivalScroll = bringToQuestion;/, 'a piece still to be fetched: its placing brings the question');
  assert.match(src, /\['touchstart', 'wheel', 'keydown', 'mousedown'\]\.forEach/);
  assert.match(src, /doc\.fonts\.ready\.then\(again\)/);
  assert.match(src, /win\.addEventListener\('load', again/);
  assert.match(src, /scrollToQuestion\(win, steps\[state\.current\]\)/);
});

// 2026-11-22 (the owner: «много лишнего текста»): on a catalogue page the stone advice is folded under its heading.
test('the stone advice is folded on the catalogue pages and open where it is the page\'s content; the texts around it are short', () => {
  const dir = path.join(site, 'categories');
  fs.readdirSync(dir).forEach(f => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const catalogue = html.includes('id="stoneGrid"');
    assert.equal(html.includes('<details class="stone-advice-fold">'), catalogue, f + ': folded exactly where there is a catalogue');
    assert.doesNotMatch(html, /<details class="stone-advice-fold" open/, f + ': closed at first');
    if (catalogue) {
      assert.match(html, /<summary><h3 class="stone-advice-title">Какой камень выбрать для [^<]+<\/h3><span class="stone-advice-more"><span>Советы<\/span><span>Свернуть<\/span><\/span><\/summary>/, f);
      assert.ok(html.indexOf('<details class="stone-advice-fold">') < html.indexOf('class="stone-ways"'), f + ': the ways into the catalogue stay in view, outside the fold');
      assert.match(html, /<p>Выберите камень, а размеры и стоимость изделия посчитает конфигуратор\.<\/p>/, f);
      assert.doesNotMatch(html, /Размеры, форму, кромку и стоимость вы зададите там/, f);
    }
  });
  const home = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.match(home, /<p class="lead">Мрамор, оникс, кварцит и гранит\. Выберите камень и посчитайте изделие онлайн\.<\/p>/);
  assert.doesNotMatch(home, /Маршрут и карта откроются в Яндекс Картах/);
  assert.match(fs.readFileSync(path.join(site, 'kamen.html'), 'utf8'), /<p class="subtitle">Выберите камень и рассчитайте изделие\.<\/p>/);
  const form = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.doesNotMatch(form, /его можно будет поменять/, 'the chips already say the answer can be changed');
  assert.doesNotMatch(form, /FORK\.hint/, 'the fork\'s two answers say what each does; no line over them repeats it');
  assert.match(form, /\{ hidden: '' \}/, 'a question without a hint shows no empty line');
});

test('the fork (2026-10-26, the owner): a piece the calculator builds asks «сами или мастер?», ready pieces open the catalogue, the rest go on to the name', () => {
  const OfferForm = require('../js/offer-form.js');
  assert.equal(OfferForm.afterDirection('kuhnya'), 'fork');
  assert.equal(OfferForm.afterDirection('gotovye-izdeliya'), 'katalog');
  assert.equal(OfferForm.afterDirection('basseyny'), 1);
  assert.equal(OfferForm.afterDirection(''), 1, '«Пока не знаю»');
  assert.equal(OfferForm.countLabel(0, ''), 'Вопрос 1 из 3');
  assert.equal(OfferForm.countLabel('fork', 'kuhnya'), 'Вопрос 2 из 4');
  assert.equal(OfferForm.countLabel('katalog', 'gotovye-izdeliya'), 'Вопрос 2 из 4');
  assert.equal(OfferForm.countLabel(1, 'kuhnya'), 'Вопрос 3 из 4');
  assert.equal(OfferForm.countLabel(2, 'kuhnya'), 'Вопрос 4 из 4');
  assert.equal(OfferForm.countLabel(1, 'hammamy'), 'Вопрос 2 из 3');
  assert.equal(OfferForm.countLabel(3, 'kuhnya'), 'Готово');
  // A direction page names its direction: the calculator's ten start at the fork, the rest at the name.
  assert.equal(OfferForm.startStep('kuhnya'), 'fork');
  assert.equal(OfferForm.startStep('spa-zony'), 1);
  assert.equal(OfferForm.startStep(''), 0);
  // A piece stays only with its own direction.
  const kitchen = { kind: 'calc', query: 'product=stoleshnitsa_kuhnya&pv=1' };
  const state = { direction: 'kuhnya', current: 1, piece: kitchen };
  assert.equal(OfferForm.chooseDirection(state, 'vannaya').piece, null);
  assert.equal(OfferForm.chooseDirection(state, 'vannaya').current, 'fork');
  assert.deepEqual(OfferForm.chooseDirection(state, 'kuhnya').piece, kitchen);
  const shell = { kind: 'katalog', id: 'rakushka-01' };
  assert.deepEqual(OfferForm.chooseDirection({ direction: 'gotovye-izdeliya', piece: shell }, 'gotovye-izdeliya').piece, shell);
  assert.equal(OfferForm.chooseDirection({ direction: 'gotovye-izdeliya', piece: shell }, 'kuhnya').piece, null);
  // The words, as the owner accepted them.
  assert.deepEqual(OfferForm.FORK.q, ['Посчитаете ', 'сами', ' или доверите мастеру?']);
  assert.deepEqual(OfferForm.FORK.go, ['Собрать в калькуляторе', 'Камень из каталога, размеры, 3D. Цена сразу.']);
  assert.deepEqual(OfferForm.FORK.master, ['Пусть посчитает мастер', 'Оставите имя и телефон или почту, мастер свяжется и всё уточнит.']);
  assert.deepEqual(OfferForm.KATALOG_STEP.q, ['Выберите ', 'готовое', ' изделие']);
  assert.equal(OfferForm.KATALOG_STEP.hint, 'Готовые ванны из оникса, раковины, вазы и столы. Выберите, и мы вернём вас сюда.');
  assert.equal(OfferForm.KATALOG_STEP.go, 'Посмотреть каталог');
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.doesNotMatch(src, /—/, 'no long dash in the words');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.talk-fork \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
});

test('three questions in CSS: scoped to the home page\'s band, hover only where there is a pointer, motion off when asked, a phone stacks each answer', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const block = css.slice(css.indexOf('/* ---- «Получить расчёт» на главной: три вопроса мастеру'), css.indexOf('/* ---- Footer'));
  assert.ok(block.length > 2000);
  // Every selector belongs to the home page's band (or its keyframes).
  const noComments = block.replace(/\/\*[\s\S]*?\*\//g, '');
  [...noComments.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim()).filter(sel => !sel.startsWith('@')).forEach(sel => {
    sel.replace(/\([^)]*\)/g, '()').split(',').forEach(s => assert.match(s.trim(), /^(main \.offer-talk|\.offer-talk|\.talk-|\.phf|\.pk|\.offer-file-input:focus-visible \+ \.talk-file|from|to)\b/, s.trim()));
  });
  assert.match(block, /@media \(prefers-reduced-motion: reduce\) \{ \.talk-step \{ animation: none; \} \}/);
  assert.match(block, /@media \(max-width: 560px\) \{[\s\S]*\.talk-answer \{ flex-direction: column; \}/);
});

test('the static home in CSS: colour on hover and focus only -- no sticky, no transforms, no animations, transitions of 150 ms; hover only where there is a pointer', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const whole = css.slice(css.indexOf('/* ---- Home (static)'), css.indexOf('/* ---- Home ---'));
  // Three exceptions: «От камня к изделию», whose cards lift under a pointer (tested on its own below);
  // «Нам доверяют», whose tiles are passes that turn over (2026-10-11, after the 21st.dev boarding pass);
  // and «Что можно заказать», whose groups are tilt cards (2026-10-12, after the 21st.dev tilt card).
  // «О компании» is static again (2026-10-12, the owner): its motion was taken out.
  // Each one's motion lives in its own block, only behind the class its script sets.
  let block = whole.slice(0, whole.indexOf('/* From stone to object')) + whole.slice(whole.indexOf('/* What can be ordered'));
  [['/* What can be ordered in motion', '/* end of what can be ordered in motion */'], ['/* Who trusts us in motion', '/* end of who trusts us in motion */']].forEach(([from, to]) => {
    const cut = [block.indexOf(from), block.indexOf(to)];
    assert.ok(cut[0] > 0 && cut[1] > cut[0], from);
    block = block.slice(0, cut[0]) + block.slice(cut[1]);
  });
  assert.ok(block.length > 500);
  assert.doesNotMatch(block, /sticky|position: fixed|(?<!text-)transform|animation|@keyframes|will-change|perspective|clip-path/);
  [...block.matchAll(/transition: ([^;]+);/g)].forEach(m => assert.match(m[1], /^(color|opacity) (0\.15s|var\(--dur-fast\))$/, m[1]));   // --dur-fast: 150 ms (css/tokens.css)
  assert.match(block, /\.home-hero \{\s*display: grid;/);
  assert.match(block, /\.home-groups \{ display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/);
});

test('«Что можно заказать» tilt cards: the 3D transform only while tilted (.is-tilting) -- at rest no transform, no will-change, so the glass panes keep no layers (light seams on scaled screens)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const motion = css.slice(css.indexOf('/* What can be ordered in motion'), css.indexOf('/* end of what can be ordered in motion */'));
  assert.ok(motion.length > 200);
  assert.doesNotMatch(motion, /will-change/);
  const rules = [...motion.matchAll(/([^{}]+)\{([^}]*)\}/g)];
  rules.filter(([, , body]) => /(^|[\s;])transform:/.test(body)).forEach(([, sel]) => assert.match(sel, /\.is-tilting/, sel.trim()));
  assert.match(motion, /\.home-group\.tilt-card\.is-tilting \{\s*transform: perspective\(1200px\)/);
  const js = fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8');
  assert.match(js, /classList\.add\('is-tilting'\)/);
  assert.match(js, /classList\.remove\('is-tilting'\)/);
});

// ---- Liquid glass (2026-10-10, the owner's choice: all five places from .claude/concepts/liquid-glass.html) ----
const glassRule = (css, sel) => { const i = css.indexOf('\n' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };

test('liquid glass in site.css: the configure bar a floating capsule, the groups of «Что можно заказать», the chips and arrows on the photos, the viewer -- frosted, a rim of light; refraction only under .glass-bend; solid where less transparency is asked', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const root = fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8');   // the values live in css/tokens.css (2026-10-14)
  assert.match(root, /--glass-frost: blur\(\d+px\) saturate\(1\.\d\);/);
  assert.match(root, /--glass-bend: url\(#lg-bend\) var\(--glass-frost\);/);
  ['.configure-bar', '.home-group', '.home-s2o-chip', '.home-s2o-arrow', '.home-about-chip', '.viewer-btn'].forEach(sel => {
    const rule = glassRule(css, sel);
    assert.match(rule, /-webkit-backdrop-filter: var\(--glass-frost\); backdrop-filter: var\(--glass-frost\);/, sel);
    assert.match(rule, /box-shadow: var\(--glass-rim/, sel + ': the rim of light');
    const bent = [...css.matchAll(/([^{}]+)\{[^}]*backdrop-filter: var\(--glass-bend\)/g)].map(m => m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map(x => x.trim()));
    assert.ok(bent.some(list => list.includes('.glass-bend ' + sel)), sel + ': refraction only under .glass-bend');
  });
  const bar = glassRule(css, '.configure-bar');
  assert.match(bar, /border-radius: 999px;/, 'a capsule, as the header');
  assert.match(bar, /bottom: 12px;/);
  assert.doesNotMatch(bar, /left: 0; right: 0;/, 'not the full width any more');
  assert.match(glassRule(css, '.viewer-veil'), /backdrop-filter: blur\(\d+px\)/, 'the page shows, blurred, behind the photo');
  const calm = css.slice(css.indexOf('@media (prefers-reduced-transparency: reduce) {\n  .configure-bar'));
  assert.ok(calm.length > 0, 'one block for less transparency');
  assert.match(calm.slice(0, calm.indexOf('\n}\n')), /backdrop-filter: none;/);
});

test('liquid glass in showroom.css (the caption stands on the picture itself since 2026-12-21): the zones, the hint, the card, the panel, «На улицу» and the ghost buttons over the scene; solid where less transparency is asked; showroom.html loads header.js for the refraction', () => {
  const sr = fs.readFileSync(path.join(site, 'css', 'showroom.css'), 'utf8');
  assert.match(sr, /--sr-glass: rgba\(30, 26, 22, 0\.\d+\);/);
  const glass = sr.slice(sr.indexOf('/* ---- liquid glass'));
  assert.ok(glass.length > 100);
  ['.sr-zones', '.sr-hint', '.sr-card', '.sr-panel', '.sr-back', '.sr-btn-ghost'].forEach(sel =>
    assert.ok(glass.slice(glass.indexOf('*/') + 2, glass.indexOf('{')).split(',').map(x => x.trim()).includes(sel), sel));
  assert.match(glass, /backdrop-filter: var\(--sr-glass-frost\);/);
  assert.match(glass, /\.glass-bend [^{]*\{[^}]*backdrop-filter: var\(--sr-glass-bend\);/);
  assert.match(glass, /@media \(prefers-reduced-transparency: reduce\) \{[^]*?backdrop-filter: none;/);
  const html = fs.readFileSync(path.join(site, 'showroom.html'), 'utf8');
  assert.ok(unstamp(html).includes('<script src="/sayanmramor-site/js/header.js"></script>'));
});

test('mountGlass: in Chromium the refraction filter goes into the page once and <html> gets .glass-bend; not in Safari / Firefox, not when less transparency is asked', () => {
  const fakeDoc = () => {
    const classes = new Set(); const added = [];
    return {
      classes, added,
      documentElement: { classList: { add: c => classes.add(c) } },
      getElementById: id => added.some(n => n.id === id) ? added[0] : null,
      createElement: () => { const holder = { set innerHTML(v) { holder.firstChild = { id: (v.match(/id="([^"]+)"/) || [])[1], html: v }; } }; return holder; },
      body: { appendChild: n => added.push(n) },
    };
  };
  const chromium = { userAgentData: {} };
  const quiet = q => ({ matches: false });
  let doc = fakeDoc();
  assert.equal(SiteHeader.mountGlass(doc, chromium, quiet), true);
  assert.equal(SiteHeader.mountGlass(doc, chromium, quiet), true);
  assert.equal(doc.added.length, 1, 'the filter once');
  assert.equal(doc.added[0].id, 'lg-bend-defs');
  assert.match(doc.added[0].html, /<filter id="lg-bend"[^>]*>[\s\S]*<feDisplacementMap /);
  assert.ok(doc.classes.has('glass-bend'));
  doc = fakeDoc();
  assert.equal(SiteHeader.mountGlass(doc, {}, quiet), false, 'Safari and Firefox: frost only');
  assert.equal(doc.added.length, 0); assert.ok(!doc.classes.has('glass-bend'));
  doc = fakeDoc();
  assert.equal(SiteHeader.mountGlass(doc, chromium, q => ({ matches: /reduced-transparency/.test(q) })), false);
  assert.ok(!doc.classes.has('glass-bend'));
});

test('reserveFixedUi: the floating configure bar keeps its height and its gap to the bottom clear', () => {
  const props = {};
  const bar = { getBoundingClientRect: () => ({ height: 64 }) };
  const doc = {
    documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } },
    querySelector: s => s === '.configure-bar' ? bar : null,
    defaultView: { getComputedStyle: el => ({ bottom: el === bar ? '12px' : 'auto' }) },
  };
  SiteCommon.reserveFixedUi(doc);
  assert.equal(props['--fixed-bottom'], '92px', '64 + 12 + the focus gap of 16');
});

test('reserveFixedUi: the open phone menu does not count as the sticky header -- «Заказать» in it lands on the form, not a screen short of it', () => {
  const props = {};
  let height = 58;
  const classes = new Set();
  const header = { getBoundingClientRect: () => ({ height }), classList: { contains: c => classes.has(c) } };
  let observed;
  global.ResizeObserver = class { constructor(cb) { observed = cb; } observe() {} };
  try {
    const doc = {
      documentElement: { style: { setProperty: (k, v) => { props[k] = v; } } },
      querySelector: s => s === '.site-header' ? header : null,
      defaultView: { getComputedStyle: () => ({ bottom: 'auto' }) },
    };
    SiteCommon.reserveFixedUi(doc);
    assert.equal(props['--sticky-top'], '74px');
    classes.add('menu-open'); height = 796; observed();
    assert.equal(props['--sticky-top'], '74px', 'the menu grown open keeps the capsule\'s own height');
    classes.delete('menu-open'); height = 58; observed();
    assert.equal(props['--sticky-top'], '74px');
  } finally { delete global.ResizeObserver; }
});

test('the open phone menu: its list starts at the top, so the first places can be scrolled to', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  const rule = h.match(/\.js \.site-header\.menu-open \.site-nav \{[^}]*\}/)[0];
  assert.match(rule, /overflow-y: auto/);
  assert.match(rule, /justify-content: flex-start/, 'centred, a list taller than its box would lose its top past the scroll');
});

test('the showroom on a phone: all six rooms in the bar at once, no swipe needed (a mouse cannot swipe)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'showroom.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
  const zone = phone.match(/\n {2}\.sr-zone \{[^}]*\}/)[0];
  assert.match(zone, /flex: 1 1 auto/, 'the rooms share the width');
  assert.match(phone.match(/\n {2}\.sr-zones \{[^}]*\}/)[0], /overflow-x: auto/, 'still scrolls on the narrowest screens');
});

// ---- The header shared with the configurator (2026-10-10, the owner's request) ----
test('css/header.css: the header and its buttons in one file; its tokens are css/site.css :root values, at zero specificity so the site always wins', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.ok(h.includes('/* ---- Buttons') && h.includes('/* ---- Header: the capsule'));
  assert.ok(!css.includes('/* ---- Buttons') && !css.includes('/* ---- Header: the capsule'), 'not twice');
  assert.doesNotMatch(css, /\n\.site-header \{|\n\.btn \{|\n\.nav-panel \{/);
  const block = h.slice(h.indexOf(':where(:root) {'), h.indexOf('\n}', h.indexOf(':where(:root) {')));
  const tokens = [...block.matchAll(/\n\s*(--[a-z0-9-]+): ([^;]+);/g)];
  assert.ok(tokens.length >= 20);
  const tokensCss = fs.readFileSync(path.join(site, 'css', 'tokens.css'), 'utf8');   // the values live in css/tokens.css (2026-10-14); the last old ones still in site.css
  const siteValue = name => { const re = new RegExp('(?:^|\\s)' + name + ':\\s*([^;]+);'); const m = tokensCss.match(re) || css.match(re); return m && m[1].trim(); };
  tokens.forEach(([, name, value]) => assert.equal(value.trim(), siteValue(name), name + ' as in site.css'));
  assert.doesNotMatch(h, /\n:root \{/, 'no :root of its own: it would beat site.css on order');
});

test('every page asks for its own CSS / JS by content: ?v= the file\'s hash, so a browser holding an old copy (Telegram\'s, 2026-10-19) fetches the new one; run scripts/stamp_assets.js after editing css/ or js/', () => {
  const Stamp = require('../scripts/stamp_assets.js');
  assert.equal(Stamp.pages().length, 21);   // 21 with «Наши работы» (raboty.html, 2026-12-26), 19 since «Камень» (kamen.html, 2026-11-02), 20 with the consent (soglasie.html, 2026-12-07)
  Stamp.pages().forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const links = [...html.matchAll(Stamp.ASSET)];
    assert.ok(links.length > 0, page);
    links.forEach(m => assert.match(m[0], /\?v=[0-9a-f]{8}"$/, page + ': ' + m[2] + ' has no stamp'));
    assert.equal(Stamp.stamped(html), html, page + ': a stamp is stale -- node scripts/stamp_assets.js');
  });
  // The showroom's modules import each other by plain URLs: an import map sends each of them to its
  // stamped URL, before anything loads a module (2026-11-08: a phone kept the old modules otherwise).
  const sr = fs.readFileSync(path.join(site, 'showroom.html'), 'utf8');
  const map = /<script type="importmap">([^<]+)<\/script>/.exec(sr);
  assert.ok(map && map.index < sr.indexOf('rel="modulepreload"') && map.index < sr.indexOf('type="module"'), 'the import map comes first');
  const imports = JSON.parse(map[1]).imports;
  assert.deepEqual(Object.keys(imports), Stamp.modules().map(f => '/sayanmramor-site/' + f));
  assert.ok(Stamp.modules().includes('js/showroom/showroom-scene.js') && !Stamp.modules().includes('js/showroom/house-model.js'), 'the ES modules, not the classic scripts');
  Object.entries(imports).forEach(([plain, stamped]) => assert.equal(stamped, plain + '?v=' + Stamp.stampOf(plain.replace('/sayanmramor-site/', ''))));
  [...sr.matchAll(/<link rel="modulepreload" href="(\/sayanmramor-site\/js\/showroom\/[^"]+)">/g)].forEach(m => assert.ok(Object.values(imports).includes(m[1]), m[1] + ' preloads what the map loads'));
});

test('every header page loads css/header.css right before css/site.css', () => {
  headerPages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    assert.ok(unstamp(html).includes('<link rel="stylesheet" href="/sayanmramor-site/css/header.css">\n<link rel="stylesheet" href="/sayanmramor-site/css/site.css">'), page);
  });
});

// The configurator lives in its own repository; checked here when its checkout is on this machine.
const calcRoot = process.env.SAYAN_CALCULATOR_ROOT || path.join('D:\\', 'calculator', '.worktrees', 'rate-catalog-subcategories');
const calcPage = path.join(calcRoot, 'sayanmramor-calculator.html');
test('the configurator wears the site\'s header: the same menu, no «Заказать» / «Создать изделие», nothing marked current; css/header.css and js/header.js from the site', { skip: !fs.existsSync(calcPage) && 'no configurator checkout' }, () => {
  const calc = fs.readFileSync(calcPage, 'utf8');
  const nav = html => { const i = html.indexOf('<nav class="site-nav"'); return html.slice(i, html.indexOf('</nav>', i) + 6); };
  const plain = s => s.replace(/ class="active"| aria-current="page"/g, '').replace(/<summary class="active">/g, '<summary>').replace(/\r\n/g, '\n');
  const siteNav = plain(nav(fs.readFileSync(path.join(site, 'katalog.html'), 'utf8')));
  assert.ok(siteNav.length > 1000);
  assert.equal(plain(nav(calc)), siteNav, 'the same menu as on the site');
  assert.doesNotMatch(nav(calc), /class="active"|aria-current/, 'the configurator is not in the menu: nothing current');
  const header = calc.slice(calc.indexOf('<header class="site-header">'), calc.indexOf('</header>') + 9);
  assert.match(header, /<a class="site-logo" href="\/sayanmramor-site\/index\.html">Саянмрамор studio<\/a>/);   // the configurator is «Саянмрамор studio» (the owner, 2026-10-20)
  assert.doesNotMatch(header, /site-header-actions|Заказать|Создать изделие/);
  assert.match(header, /<button class="nav-toggle" type="button" aria-controls="siteNav" aria-expanded="false" aria-label="Меню">/);
  assert.ok(calc.includes('<link rel="stylesheet" href="/sayanmramor-site/css/header.css">'));
  assert.ok(calc.includes('<script src="/sayanmramor-site/js/header.js" defer></script>'));
  const flag = calc.indexOf("document.documentElement.classList.add('js')");
  assert.ok(flag > 0 && flag < calc.indexOf('/sayanmramor-site/css/header.css'), 'the «js» flag before the header stylesheet');
});

test('the tab icon: the old site\'s own favicon (2026-10-14, the owner: «возьми лого со старого сайта»), on every page right after the title', () => {
  const icon = path.join(site, 'assets', 'brand', 'favicon.ico');
  assert.ok(fs.existsSync(icon));
  assert.deepEqual([...fs.readFileSync(icon).subarray(0, 6)], [0, 0, 1, 0, 3, 0], 'an .ico holding three sizes');
  const pages = ['index.html', 'katalog.html', 'privacy.html', 'soglasie.html', 'showroom.html', ...fs.readdirSync(path.join(site, 'categories')).filter(f => f.endsWith('.html')).map(f => 'categories/' + f)];
  assert.equal(pages.length, 18);
  pages.forEach(p => assert.match(fs.readFileSync(path.join(site, p), 'utf8'), /<\/title>\r?\n<link rel="icon" href="\/sayanmramor-site\/assets\/brand\/favicon\.ico">/, p));
  assert.match(fs.readFileSync(path.join(site, 'assets', 'brand', 'SOURCES.md'), 'utf8'), /https:\/\/sayanmramor\.ru\/favicon\.ico/);
});

test('one design system: every page loads css/tokens.css first, before any other stylesheet', () => {
  const pages = ['index.html', 'katalog.html', 'privacy.html', 'soglasie.html', 'showroom.html', ...fs.readdirSync(path.join(site, 'categories')).filter(f => f.endsWith('.html')).map(f => 'categories/' + f)];
  pages.forEach(p => {
    const sheets = [...fs.readFileSync(path.join(site, p), 'utf8').matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
    assert.equal(sheets[0].replace(/\?v=[0-9a-f]{8}$/, ''), '/sayanmramor-site/css/tokens.css', p);
  });
  assert.doesNotMatch(fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8'), /^\s*--accent: #2a5446;/m, 'the values live in tokens.css only');
});

test('buttons in the page are rectangles with slightly rounded corners, as before; the header only as the owner approved it: its two actions pills', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  // The header changes only on the owner's word (2026-10-14: as in master; 2026-10-15: the group titles
  // of «Изделия» as large as their links; the phone menu's «Готовые изделия» and «Контакты» with the
  // arrow; 2026-10-19: no zoom on a double tap, the phone menu opening smoothly; «Заказать» the green main button; 2026-10-20: «Изделия» with the groups' photographs, «переноси на сайт»; its photograph without the tremble; «Фасады» with the rows' chevron; no tremble in Firefox, filmed in a real window; «Изделия» compact, the directions at an even step, «Интерьер» on one line; on a phone the capsule and its menu hold still -- no pinch, no sideways pan; 2026-10-24: the phone menu uncovered by a clip, no height animated; the «Изделия» underline in 0.2 s; 2026-11-02: «Камень» in the header, the places closer-set at 1001..1080 px so the five fit; «Создать изделие» kept inside the capsule -- each side at least what it holds, the closer set on every desktop; 2026-11-03: the phone menu's «Камень» and «Готовые изделия» as two tiles, «Контакты» with the green strip, the showroom on the tiles' columns; 2026-11-07: the capsule as glass, as in Telegram, dark glass over dark places of the page, «переноси»; the panels and the phone menu the same glass; 2026-11-12: lower by the iPhone clock where a page reaches the top of the screen, «да, делай»; 2026-12-07: liquid glass -- the rim bends the page like a lens, the light on the rim, a denser one-colour glass, «делай Б», «не таким прозрачным ... однофонная шапка»; the tone turns calmly, no flicker, «нижняя строка от эпл так не мерцает»; 2026-12-10: on the home page dark from the first frame, before the script reads the tone, «на мгновения шапка становится светлой, хотя должна быть темной»; the phone menu opening as an iOS sheet with the glass at rest while it moves, the three bars meeting before they turn into the cross, «шапка корява расскрывается, не плавно, также анимация из 3 полосок в крестик не красивая»; the liquid glass on from the first frame of the opening, «эффект ликвид гласс не сразу накладывается»; the menu button «пружина», «Иконка меню: вариант А (пружина)»). Any other edit fails here -- update the fingerprint only
  // together with such a word. 2026-12-26: «Работы» in the menu, from the owner's list of problems.
  const print = require('crypto').createHash('sha256').update(h.replace(/\r\n/g, '\n')).digest('hex');
  assert.equal(print, '85444a9bbe91e1a63aa31effa6ef61f079461491d49359f7ee675afc9fed9b2b', 'css/header.css as the owner approved it');
  const btn = h.slice(h.indexOf('\n.btn {'), h.indexOf('}', h.indexOf('\n.btn {')));
  assert.match(btn, /border-radius: var\(--radius-s\);/);
  assert.match(fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8'), /--radius-s: 6px;/);
  ['.site-header-cta', '.site-header-order'].forEach(sel => {
    const i = h.indexOf('\n' + sel + ' {'); assert.match(h.slice(i, h.indexOf('}', i)), /border-radius: 999px;/, sel);
  });
});


test('no decorative lines (2026-10-14, the owner): no dash after a label above a heading, no rule above the «Нам доверяют» line', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.doesNotMatch(css, /kicker::after/, 'the 56 px dash after «Каталог», «Заказчики», «Проект», «В наличии»');
  const lead = css.match(/\.home-trust-lead \{[^}]*\}/)[0];
  assert.doesNotMatch(lead, /border/, 'no line above the words under «Нам доверяют»');
});

test('home: no labels above the headings (2026-10-15, the owner: «Каталог», «Почему мы», «Заказчики», «Проект» go)', () => {
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /class="[^"]*-kicker"/);
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.doesNotMatch(css, /\.home-(order|why|trust)-kicker/, 'their rules go with them');
});

test('the «Изделия» panel: a group title is never smaller than its links -- 16 px beside them, 17 px on the phone (2026-10-15, the owner)', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  const rule = sel => { const i = h.indexOf('\n' + sel + ' {'); assert.ok(i >= 0, sel); return h.slice(i, h.indexOf('}', i)); };
  assert.match(rule('.nav-group-title'), /font-size: 16px;/);
  assert.match(rule('.nav-group a'), /font-size: 16px;/);
  assert.match(h, /\.js \.nav-group-title \{ font-size: 17px; \}/);
  assert.match(h, /\.js \.nav-group a \{[^}]*font-size: 17px;/);
  assert.match(rule('.nav-group'), /grid-template-columns: 196px minmax\(0, 1fr\);/, 'room for «Лестницы и ступени 2» (192 px) on one line at 16 px');
});

test('the phone menu: «Готовые изделия» and «Контакты» look like what they are -- a row with the site\'s arrow at its end (2026-10-15, the owner)', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  const phone = h.slice(h.indexOf('@media (max-width: 1000px)'));
  assert.match(phone, /\.js \.site-nav > a \{[^}]*display: flex;[^}]*justify-content: space-between;/);
  assert.match(phone, /\.js \.site-nav > a::after \{[^}]*content: '';[^}]*background: currentColor;[^}]*mask: var\(--arrow\) center \/ contain no-repeat;/);
});

// ---- The page holds still on a phone (2026-10-20, the owner: «чтобы нельзя было приближать
// отдалять, вправо влево»): no pinch or double-tap zoom, no sideways drift of the page.
test('every page: the viewport is fixed at the phone\'s width -- no zoom', () => {
  pages.concat(legal).forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const meta = html.match(/<meta name="viewport" content="([^"]*)">/);
    assert.ok(meta, page);
    assert.match(meta[1], /^width=device-width, initial-scale=1\.0, maximum-scale=1\.0, user-scalable=no(, viewport-fit=cover)?$/, page);
  });
  // The home page reaches the iPhone's screen edges: its dark photo under the clock and the bottom bar, no light strips (the owner, 2026-11-12).
  assert.match(fs.readFileSync(path.join(site, 'index.html'), 'utf8'), /<meta name="viewport" content="[^"]*, viewport-fit=cover">/);
});

test('the page itself only scrolls up and down: no pinch, no double-tap zoom, no sideways pan (iOS ignores user-scalable)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const rule = css.match(/\nhtml \{[^}]*\}/)[0];
  assert.match(rule, /touch-action: pan-y;/);
  assert.match(css, /\nbody \{[^}]*overflow-x: clip;/, 'nothing wider than the screen can drag the page sideways');
});

test('the header holds still on a phone too: its menu is a scroll box of its own, so it says pan-y itself, and nothing in it sticks out sideways', () => {
  const h = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  assert.match(h, /\.site-header, \.site-header \* \{ touch-action: pan-y; \}/, 'no pinch, no double-tap zoom, no sideways pan in the capsule or the open menu');
  const phone = h.slice(h.indexOf('@media (max-width: 1000px)'));
  assert.match(phone.match(/\.js \.site-header\.menu-open \.site-nav \{[^}]*\}/)[0], /overflow-x: hidden;/);
  assert.match(phone, /\.js \.nav-group a::after \{ position: static; margin-left: 6px; \}/, 'the arrow in the row, not past the menu\'s edge');
});

// ---- The home hero on a phone (2026-10-21, the owner: «визуализация раковины не на весь экран») ----
test('home hero on a phone: the photo fills the whole screen (since 2026-11-07 the hammam, no caption)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-aspect-ratio: 1/1), (max-width: 900px) {'));
  const hero = phone.match(/\n {2}\.home-hero \{[^}]*\}/)[0];
  assert.match(hero, /min-height: calc\(100vh \+ 2px\); min-height: calc\(100lvh \+ 2px\);/, 'the full screen, the bars hidden or not, 2 px past it (no hairline under it when zoomed)');
});

// ---- The home hero holds still while a phone's bars come and go (2026-10-21, the owner:
// Chrome on an iPhone «слишком резко подстраивается»): there the page itself is resized with
// the bars, so 100lvh jumped with them; the height is taken once instead.
function heroWorld({ coarse = true, width = 390, height = 700 } = {}) {
  const props = {};
  const listeners = {};
  const hero = { style: { setProperty: (k, v) => { props[k] = v; } } };
  const doc = { querySelector: sel => (sel === '.home-hero' ? hero : null) };
  const win = {
    innerWidth: width, innerHeight: height,
    matchMedia: q => ({ matches: q === '(pointer: coarse)' ? coarse : false }),
    addEventListener: (type, fn) => { listeners[type] = fn; },
  };
  return { props, listeners, doc, win };
}

test('home hero: where 100lvh stays put (Safari, Android Chrome) the CSS alone holds it', () => {
  const w = heroWorld();
  SiteCommon.holdHeroHeight(w.doc, w.win, () => true);
  assert.deepEqual(w.props, {});
});

test('home hero: where the bars resize the page (Chrome on an iPhone) its height is taken once and kept while the bars come and go', () => {
  const w = heroWorld();
  SiteCommon.holdHeroHeight(w.doc, w.win, () => false);
  assert.equal(w.props['--hero-h'], '700px');
  w.win.innerHeight = 760; w.listeners.resize();          // the bars hide: same width
  assert.equal(w.props['--hero-h'], '700px');
  w.win.innerWidth = 700; w.win.innerHeight = 360; w.listeners.resize();   // the phone turned
  assert.equal(w.props['--hero-h'], '360px');
});

test('home hero on an iPhone (Safari, Telegram): at least the whole screen, since the page goes on under the bottom bar (2026-11-12, the owner)', () => {
  const w = heroWorld({ width: 393, height: 740 });
  w.win.CSS = { supports: (p, v) => p === '-webkit-touch-callout' && v === 'none' };
  w.win.screen = { width: 393, height: 852 };
  SiteCommon.holdHeroHeight(w.doc, w.win, () => true);
  assert.deepEqual(w.props, { '--screen-h': '852px' }, '100lvh is steady there, so only the screen is added');
  w.win.innerWidth = 852; w.win.innerHeight = 340; w.listeners.resize();   // on its side: screen.* does not turn on iOS
  assert.equal(w.props['--screen-h'], '393px');
  const chrome = heroWorld({ width: 393, height: 700 });              // Chrome on an iPhone: held height and the screen
  chrome.win.CSS = w.win.CSS; chrome.win.screen = w.win.screen;
  SiteCommon.holdHeroHeight(chrome.doc, chrome.win, () => false);
  assert.deepEqual(chrome.props, { '--hero-h': '700px', '--screen-h': '852px' });
});

test('home page: the page is dark under the iPhone clock while the hammam is there, light past it (Safari tints that strip from a fixed element on the top edge; 2026-11-12, the owner)', () => {
  let bottom = 900, onScroll = null;
  const classes = new Set(['hero-top']);
  const doc = {
    querySelector: sel => (sel === '.home-hero' ? { getBoundingClientRect: () => ({ bottom }) } : null),
    documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), remove: c => classes.delete(c) } },
  };
  const win = { addEventListener: (type, fn) => { if (type === 'scroll') onScroll = fn; }, requestAnimationFrame: fn => fn() };
  SiteCommon.darkTopOverHero(doc, win, 59);
  assert.ok(classes.has('hero-top'));
  bottom = 40; onScroll();
  assert.ok(!classes.has('hero-top'), 'the hero has gone up past the clock: the light page');
  bottom = 300; onScroll();
  assert.ok(classes.has('hero-top'), 'and back');
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  assert.match(html, /<html lang="ru" class="hero-top">/, 'dark from the first frame');
  assert.match(html, /<body>\n<div class="top-cap" aria-hidden="true"><\/div>/, 'Safari tints the strip from a fixed element on the top edge, not from the page colour');
  assert.match(fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8'), /html\.hero-top \.top-cap \{\s*display: block; position: fixed; z-index: 19; top: 0; left: 0; right: 0;\s*height: env\(safe-area-inset-top, 0px\); background: #0c0908;/);
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\nhtml\.hero-top, html\.hero-top body \{ background: #0c0908; \}/, 'Safari takes the body\'s background, not <html>\'s alone');
  assert.match(css, /\nmain\.home \{ background: var\(--page\); \}/, 'the page itself stays light over the dark body');
  assert.match(css, /@supports \(-webkit-touch-callout: none\) \{ html\.hero-top \.top-cap \{ height: max\(6px, env\(safe-area-inset-top, 0px\)\); \} \}/, 'on an iPhone the cap is never shorter than 6 px');
});

test('home hero: Android and a desktop never get the screen height', () => {
  const w = heroWorld();
  w.win.CSS = { supports: () => false };
  w.win.screen = { width: 412, height: 915 };
  SiteCommon.holdHeroHeight(w.doc, w.win, () => true);
  assert.deepEqual(w.props, {});
});

test('home hero: a mouse and a desktop window are left to the CSS', () => {
  const w = heroWorld({ coarse: false });
  SiteCommon.holdHeroHeight(w.doc, w.win, () => false);
  assert.deepEqual(w.props, {});
});

test('home hero CSS: the held height first, the large viewport where nothing holds it', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-aspect-ratio: 1/1), (max-width: 900px) {'));
  assert.match(phone, /@supports \(height: 100lvh\) \{ \.home-hero \{ min-height: calc\(var\(--hero-h, 100lvh\) \+ 2px\); \} \}/);
  assert.match(phone, /\.home-hero \{ min-height: max\(calc\(var\(--hero-h, 100lvh\) \+ 2px \+ env\(safe-area-inset-bottom, 0px\)\), calc\(var\(--screen-h, 0px\) \+ 2px\)\); \}/, 'on an iPhone the photo goes on under the bottom edge, at least the whole screen (2026-11-12)');
});

test('the piece in the request (2026-10-26, the owner): a card over the questions, the request summed up with it', () => {
  const OfferForm = require('../js/offer-form.js');
  const calc = { kind: 'calc', query: 'product=stoleshnitsa_kuhnya&stone=s1&pv=1', product: 'Столешницы на кухню', stone: 'Taj Mahal', stoneImage: '/sayanmramor-calculator/data/images/s1.webp', sizes: '2400 × 600 мм', price: '≈ 186 400 ₽', priced: true };
  // The calculator's price carries an asterisk and the calculator's own Moscow note (the owner, 2026-11-11).
  assert.deepEqual(OfferForm.pieceCard(calc), {
    kicker: 'Из калькулятора', title: 'Столешницы на кухню · Taj Mahal', meta: '2400 × 600 мм', price: '≈ 186 400 ₽*', note: 'ориентировочно',
    footnote: '* Расчёт указан для объектов, находящихся в Москве и Московской области',
    image: '/sayanmramor-calculator/data/images/s1.webp', actions: [{ label: 'Изменить в калькуляторе', kind: 'edit' }, { label: 'Убрать изделие', kind: 'drop' }],
  });
  // A price that already ends in an asterisk never gets a second one.
  assert.equal(OfferForm.pieceCard(Object.assign({}, calc, { price: '≈ 186 400 ₽*' })).price, '≈ 186 400 ₽*');
  // Unpriced (every fireplace, a stone short of slabs): the calculator's «Стоимость уточнит менеджер» never
  // takes the price's place -- a long sentence in the price's type broke the card (final review, 2026-10-26).
  const unpriced = OfferForm.pieceCard(Object.assign({}, calc, { price: 'Стоимость уточнит менеджер', priced: false }));
  assert.equal(unpriced.price, '');
  assert.equal(unpriced.note, 'цену уточнит мастер');
  assert.equal(unpriced.footnote, '');
  const shell = { kind: 'katalog', id: 'rakushka-01', name: 'Ракушка', price: 37000, photo: '/sayanmramor-site/assets/products/rakushka-01/1.webp' };
  const card = OfferForm.pieceCard(shell);
  assert.equal(card.kicker, 'Из каталога');
  assert.equal(card.title, 'Ракушка');
  assert.equal(card.price, '37 000 ₽');
  assert.equal(card.note, '');
  assert.equal(card.footnote, '');   // the catalogue's price is exact, not a calculation
  assert.equal(card.image, shell.photo);
  assert.deepEqual(card.actions, [{ label: 'Выбрать другое', kind: 'other' }, { label: 'Убрать изделие', kind: 'drop' }]);
  assert.equal(OfferForm.pieceCard(Object.assign({}, shell, { price: null })).price, 'Цена по запросу');
  assert.equal(OfferForm.summaryLine({ direction: 'kuhnya', name: 'Анна', phone: '+7 999 123-45-67', piece: calc }), 'Столешницы на кухню · Taj Mahal · Анна · +7 999 123-45-67');
  assert.equal(OfferForm.summaryLine({ direction: 'gotovye-izdeliya', name: '', phone: '+7 999 123-45-67', piece: shell }), 'Ракушка · +7 999 123-45-67');
  assert.equal(OfferForm.summaryLine({ direction: 'hammamy', name: 'Анна', phone: '+7 999', piece: null }), 'Хаммамы · Анна · +7 999');
  assert.deepEqual(OfferForm.PIECE_HINTS, {
    name: 'Изделие уже в заявке. Осталось имя и телефон или почта.',
    phoneCalc: 'Мастер проверит размеры и подтвердит цену.',
    phoneKatalog: 'Мастер подтвердит, что изделие ждёт вас, и расскажет о доставке.',
  });
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.match(src, /readArrival\((win\.)?location\.search\)/, 'the address brings the piece');
  assert.match(src, /history\.replaceState\(/, 'and is cleaned after it');
  assert.match(src, /takeCalcPiece\(/);
  assert.match(src, /blobs\.put\('attachment'/, 'an attached file survives the trip');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const block = css.slice(css.indexOf('/* ---- «Получить расчёт» на главной: три вопроса мастеру'), css.indexOf('/* ---- Footer'));
  assert.match(block, /\.talk-piece \{/);
});

test('the end of the request (2026-10-26, the owner): the piece without its buttons, and for a calculator piece its passport to download', () => {
  const OfferForm = require('../js/offer-form.js');
  assert.deepEqual(OfferForm.PASSPORT, { title: 'Паспорт изделия', button: 'Скачать паспорт' });
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.match(src, /blobs\.get\('passport'\)/, 'the PDF the calculator left');
  assert.match(src, /blobs\.get\('passport-preview'\)/, 'and its preview');
  assert.match(src, /Handoff\.saveFile\(/, 'saved inside the tap (an iPhone drops a download outside it)');
  const passport = src.slice(src.indexOf('function renderPassport'), src.indexOf('function renderPassport') + 600);
  assert.match(passport, /piece\.kind !== 'calc'/, 'only a calculator piece has a passport');
  assert.match(passport, /talk-passport/);
  assert.match(src, /\.query === piece\.query/, 'the passport of this very piece, not an older one');
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const block = css.slice(css.indexOf('/* ---- «Получить расчёт» на главной: три вопроса мастеру'), css.indexOf('/* ---- Footer'));
  assert.match(block, /\.talk-passport \{/);
});

test('«Скачать паспорт» is a button drawn as the talk\'s outline buttons, not the browser\'s white one', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const rule = (css.match(/\n\.talk-passport-get \{([^}]*)\}/) || [])[1] || '';
  assert.match(rule, /border: 0;/);
  assert.match(rule, /background: transparent;/);
  assert.match(rule, /font-family: inherit;/);
  assert.match(rule, /cursor: pointer;/);
});

test('the passport preview is the piece\'s photograph edge to edge, not a small shot on a white sheet (the owner, 2026-10-26)', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  const sheet = (css.match(/\n\.talk-passport-sheet \{([^}]*)\}/) || [])[1] || '';
  assert.match(sheet, /width: 112px;/);
  assert.match(sheet, /aspect-ratio: 4 \/ 3;/);
  assert.doesNotMatch(sheet, /padding|var\(--surface\)/, 'no white margins');
  const img = (css.match(/\n\.talk-passport-sheet img \{([^}]*)\}/) || [])[1] || '';
  assert.match(img, /width: 100%; height: 100%; object-fit: cover;/);
  assert.match(css, /\.talk-passport \{\s*display: grid; grid-template-columns: 112px minmax\(0, 1fr\) auto;/);
});

// ---- 2026-11-07: a stray «}» left after the hero rewrite swallowed the next rule (.home-s2o) and
// broke «От камня к изделию» on the live site; every stylesheet keeps its braces balanced.
test('every stylesheet keeps its braces balanced (a stray «}» silently drops the rule after it)', () => {
  for (const f of fs.readdirSync(path.join(site, 'css')).filter(n => n.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(site, 'css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"|'[^']*'/g, '');
    let depth = 0;
    for (const ch of css) {
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; assert.ok(depth >= 0, `${f}: a «}» with nothing open`); }
    }
    assert.equal(depth, 0, `${f}: every «{» closed`);
  }
});

// ---- 2026-11-07: the header's glass takes the tone of the page under it (the owner: «как в Telegram»).
test('the capsule turns dark glass over a dark place of the page and light over a light one', () => {
  const H = require(path.join(site, 'js', 'header.js'));
  assert.ok(H.luminance('rgb(12, 9, 8)') < 0.18, 'the hammam\'s darkness is dark');
  assert.ok(H.luminance('rgb(239, 237, 232)') > 0.18, 'the page\'s limestone is light');
  assert.equal(H.luminance('rgba(0, 0, 0, 0)'), null, 'a see-through box says nothing');
  let under = 'rgb(12, 9, 8)', frame = null;
  const classes = new Set();
  const header = { contains: el => el === header, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), add: c => classes.add(c) },
    getBoundingClientRect: () => ({ left: 160, top: 12, width: 1120, height: 62 }) };
  const box = { tagName: 'SECTION', getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }) };
  const doc = { elementsFromPoint: () => [header, box], createElement: () => ({}) };
  const listeners = {};
  const win = { getComputedStyle: () => ({ backgroundColor: under, backgroundImage: 'none' }), requestAnimationFrame: f => { frame = f; return 1; },
    addEventListener: (t, f) => { listeners[t] = f; }, Image: function () {} };
  const tone = H.initTone(doc, win, header);
  assert.ok(classes.has('is-on-dark'), 'over the dark hero, at once on load');
  assert.ok(!classes.has('tone-ready'), 'no fade into the first tone');
  frame(); assert.ok(classes.has('tone-ready'), 'the fade only from the next frame');
  under = 'rgb(239, 237, 232)'; listeners.scroll(); frame();
  assert.ok(!classes.has('is-on-dark'), 'over the light page');
  assert.ok(tone && tone.check);
});

// ---- 2026-11-07 (the owner after the «что дешевит» audit: «сделай»): the phone's soft background,
// the bar under every first screen, the empty first screen of the direction pages.
test('the request band\'s background is sharp on a phone: a tall cut for phones, a mid one up to 900 px', () => {
  const html = homeHtml();
  assert.match(html, /<source media="\(max-width: 560px\)" srcset="\/sayanmramor-site\/assets\/home\/order\/bg-majestic-tall-800\.webp">\n\s*<source media="\(max-width: 900px\)" srcset="\/sayanmramor-site\/assets\/home\/order\/bg-majestic-1300\.webp">/);
  ['bg-majestic-tall-800.webp', 'bg-majestic-1300.webp', 'bg-majestic-1600.webp'].forEach(f => assert.ok(fs.existsSync(path.join(site, 'assets', 'home', 'order', f)), f));
  assert.ok(!fs.existsSync(path.join(site, 'assets', 'home', 'order', 'bg-majestic-900.webp')), 'the stretched square is gone');
});

test('the configure bar waits: up only after a scroll or a chosen stone, no «Не выбран» in it until then', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.js \.configure-bar:not\(\.is-shown\):not\(:focus-within\) \{ translate: -50% calc\(100% \+ 24px\); opacity: 0; pointer-events: none; \}/);
  assert.match(css, /\.js \.configure-bar:not\(\.has-stone\) \.configure-choice \{ display: none; \}/);
  const js = fs.readFileSync(path.join(site, 'js', 'category-page.js'), 'utf8');
  assert.match(js, /bar\.classList\.toggle\('is-shown', far \|\| !!selected\);/);
  assert.match(js, /bar\.classList\.toggle\('has-stone', !!selected\);/);
});

// (experiment, round 1: the customer on an iPhone -- the bar lay over the form's fields and buttons and the footer's contacts)
test('the configure bar steps aside over the request form and the footer, and hugs its two ways until a stone is chosen', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.js \.configure-bar\.is-aside:not\(:focus-within\) \{ translate: -50% calc\(100% \+ 24px\); opacity: 0; pointer-events: none; \}/);
  assert.match(css, /\.js \.configure-bar:not\(\.has-stone\) \{ padding-left: 8px; width: max-content; \}/);
  const js = fs.readFileSync(path.join(site, 'js', 'category-page.js'), 'utf8');
  assert.match(js, /bar\.classList\.toggle\('is-aside', aside\.size > 0\);/);
  assert.match(js, /\[document\.getElementById\('offer'\), document\.querySelector\('\.site-footer'\)\]\.forEach\(t => \{ if \(t\) io\.observe\(t\); \}\);/);
});

// (experiment, round 1: «Вопрос 2 из 4» stood over three chips; the consent line began with a small letter)
test('the receipt has a chip for the fork or the catalogue, so the chips match «Вопрос N из 4»; the consent begins with a capital', () => {
  const OfferForm = require('../js/offer-form.js');
  assert.equal(OfferForm.betweenChip({ direction: 'basseyny', current: 1 }), null);
  assert.equal(OfferForm.betweenChip({ direction: '', current: 0 }), null);
  assert.deepEqual(OfferForm.betweenChip({ direction: 'kuhnya', current: 'fork' }), { step: 'fork', label: 'Расчёт', value: '' });
  assert.equal(OfferForm.betweenChip({ direction: 'kuhnya', current: 1, piece: null }).value, 'Мастер');
  assert.equal(OfferForm.betweenChip({ direction: 'kuhnya', current: 2, piece: { kind: 'calc' } }).value, 'Калькулятор');
  assert.equal(OfferForm.betweenChip({ direction: 'gotovye-izdeliya', current: 'katalog' }).label, 'Каталог');
  assert.equal(OfferForm.betweenChip({ direction: 'gotovye-izdeliya', current: 1, piece: { kind: 'katalog' } }).value, 'Из каталога');
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.equal(src.split("'Даю своё согласие на '").length - 1, 2);
  assert.doesNotMatch(src, /'даю свое согласие/);
});

// (experiment, round 1: «от 7 591 ₽/м²» -- the price of a slab or of a finished countertop?)
test('every stone gallery says what «от … ₽/м²» is: the stone itself, without making and work', () => {
  const pages = ['kamen.html'].concat(fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f));
  pages.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const n = html.split('<p class="stone-price-note">Цена «от … ₽/м²» - цена самого камня, без изготовления и работ.</p>').length - 1;
    assert.equal(n, html.includes('id="stoneGrid"') ? 1 : 0, page);
  });
  const kitchen = fs.readFileSync(path.join(site, 'categories', 'stoleshnitsy-kuhnya.html'), 'utf8');
  assert.match(kitchen, /<h3 class="stone-advice-title">Какой камень выбрать для кухни<\/h3>/);
  ['Гранит', 'Кварцит', 'Кварцевый агломерат', 'Мрамор|Оникс'].forEach(t => assert.ok(kitchen.includes('data-stone-types="' + t + '"'), t));
  assert.doesNotMatch(kitchen.slice(kitchen.indexOf('stone-advice'), kitchen.indexOf('stone-controls')), /—|!/);
});

test('a direction page fetches its first four photos at once, the first one first', () => {
  const js = fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8');
  assert.match(js, /const EAGER_PHOTOS = 4;/);
  assert.match(js, /if \(i < EAGER_PHOTOS\) \{ img\.loading = 'eager'; if \(i === 0\) img\.fetchPriority = 'high'; \}\n\s*else img\.loading = 'lazy';/);
});


// (experiment, round 2: the photos of works had no captions -- what stone, what was made)
test('the galleries\' photos carry captions from the owner\'s archive; the viewer shows them with the stones in the catalogue', () => {
  const portfolio = JSON.parse(fs.readFileSync(path.join(site, 'data', 'portfolio.json'), 'utf8'));
  ['pol', 'stena', 'stoleshnitsa_vannaya'].forEach(key => {
    const captioned = portfolio[key].filter(i => i.caption).length;
    assert.ok(captioned >= portfolio[key].length - 1, key + ': captions');
  });
  Object.values(portfolio).flat().forEach(i => {
    assert.doesNotMatch(i.caption, /—|!/, i.image);
    if (i.stones) assert.ok(Array.isArray(i.stones) && i.stones.every(s => typeof s === 'string' && s), i.image);
  });
  const pol = portfolio.pol.map(i => i.image.split('/').pop());
  assert.ok(!pol.includes('ya-06.webp'), '«Полы» does not repeat the bathroom of «Стены»');
  const js = fs.readFileSync(path.join(site, 'js', 'site.js'), 'utf8');
  assert.match(js, /const STONE_PAGE = '\/sayanmramor-site\/kamen\.html';/);
  assert.match(js, /a\.href = STONE_PAGE \+ '\?q=' \+ encodeURIComponent\(name\);/);
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.portfolio-grid \.portfolio-item figcaption \{[^}]*min-height: 2\.8em;/, 'every caption keeps its two lines: a row stays one height');
});

test('«Ванная» and «Полы» say which stone suits them, with ways into the catalogue by type', () => {
  [['stoleshnitsy-vannaya', 'Какой камень выбрать для ванной'], ['poly', 'Какой камень выбрать для пола']].forEach(([slug, title]) => {
    const html = fs.readFileSync(path.join(site, 'categories', slug + '.html'), 'utf8');
    assert.ok(html.includes('<h3 class="stone-advice-title">' + title + '</h3>'), slug);
    assert.ok(html.indexOf('stone-advice') < html.indexOf('stone-controls'), slug);
    assert.doesNotMatch(html.slice(html.indexOf('stone-advice'), html.indexOf('stone-controls')), /—|!/, slug);
  });
});

// (experiment, round 3: a country house -- a staircase and a facade; «перекупщики?»)
test('«Лестницы» and «Фасады» say which stone suits them; the staircase opens a worked example in the configurator, no price on the page', () => {
  [['lestnitsy', 'Какой камень выбрать для лестницы'], ['fasady', 'Какой камень выбрать для фасада']].forEach(([slug, title]) => {
    const html = fs.readFileSync(path.join(site, 'categories', slug + '.html'), 'utf8');
    assert.ok(html.includes('<h3 class="stone-advice-title">' + title + '</h3>'), slug);
    assert.ok(html.indexOf('stone-advice') < html.indexOf('stone-controls'), slug);
    assert.doesNotMatch(html.slice(html.indexOf('stone-advice'), html.indexOf('stone-controls')), /—|!/, slug);
  });
  const stairs = fs.readFileSync(path.join(site, 'categories', 'lestnitsy.html'), 'utf8');
  const block = stairs.slice(stairs.indexOf('<section class="price-path"'), stairs.indexOf('</section>', stairs.indexOf('<section class="price-path"')));
  assert.ok(block.includes('href="/sayanmramor-calculator/sayanmramor-calculator.html?product=lestnitsa&amp;stone=volakas&amp;pv=1&amp;'), 'the example is the configurator\'s own passport link');
  assert.ok(block.includes('href="/sayanmramor-calculator/sayanmramor-calculator.html?product=lestnitsa"'));
  assert.doesNotMatch(block, /—|!/);
  assert.ok(!block.includes('₽ ') && !/\d\s?000\s?₽/.test(block), 'the page writes no price of its own');
  ['kamen.html'].concat(fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f)).forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    if (!html.includes('id="stoneGrid"')) return;
    assert.ok(html.includes('<p class="stone-supplier">Камень закупаем у Venezia Stone, обрабатываем на своём производстве <a href="/sayanmramor-site/index.html#contacts">в Ивантеевке</a> с 2014 года. <a href="https://veneziastone.com/" target="_blank" rel="noopener">Подробнее о коллекции - на сайте Venezia Stone</a></p>'), page);
  });
});

// (2026-11-12, the owner: «вставки про какой камень подходит ко всем изделиям»; spa, hammams and pools:
// some stones as natural antiseptics; the stone window without the price sentence; the staircase's buttons swapped)
test('every direction page says which stone suits it; the spa, hammams and pools also name the natural antiseptics', () => {
  const dir = path.join(site, 'categories');
  const pages = fs.readdirSync(dir);
  assert.equal(pages.length, 13);
  pages.forEach(f => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.equal((html.match(/class="stone-advice"/g) || []).length, 1, f);
    assert.match(html, /<h[23] class="stone-advice-title"[^>]*>Какой камень выбрать для [^<]+<\/h[23]>/, f);
    const block = html.slice(html.indexOf('class="stone-advice"'), html.indexOf('</div>', html.indexOf('class="stone-advice"')));
    assert.doesNotMatch(block, /—|!/, f + ': no long dash, no exclamation mark');
    assert.ok((block.match(/<li>/g) || []).length >= 3, f + ': at least three plain lines');
  });
  ['hammamy', 'spa-zony', 'basseyny'].forEach(slug => {
    const html = fs.readFileSync(path.join(dir, slug + '.html'), 'utf8');
    assert.match(html, /<li><b>Природные антисептики<\/b><span class="stone-advice-dash"> - <\/span><span class="stone-advice-text">Часть камней принято считать природными антисептиками\. Талькохлорит/, slug);
    assert.match(html, /<section class="advice-section" aria-labelledby="adviceTitle">/, slug + ': no stone catalogue here, the block has a section of its own');
    assert.doesNotMatch(html, /class="stone-section/, slug + ': and is not taken for a gallery');
    assert.match(html, /kamen\.html\?q=Талькохлорит/, slug + ': a way to the stone');
  });
  ['stupeni', 'podokonniki', 'steny', 'panno', 'kaminy'].forEach(slug => {
    const html = fs.readFileSync(path.join(dir, slug + '.html'), 'utf8');
    assert.ok(html.indexOf('stone-advice') < html.indexOf('stone-controls'), slug);
    assert.match(html, /<button type="button" class="stone-way" data-stone-types="[^"]+" hidden><span class="stone-way-photo"><img src="\/sayanmramor-site\/assets\/stones\//, slug + ': ways into the catalogue by type');
  });
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.advice-section \{ max-width: var\(--measure\); margin: 0 auto; padding: 0 var\(--gutter\) var\(--section\); \}/);
});

test('the stone window does not repeat the price sentence (it has the price row); the staircase block leads with «Рассчитать свою лестницу»', () => {
  const src = fs.readFileSync(path.join(site, 'js', 'stone-view.js'), 'utf8');   // the window itself, since 2026-11-15
  assert.doesNotMatch(src, /Цена - за квадратный метр самого камня/);
  assert.match(src, /'Толщину и фактуру поверхности подберём под изделие - '/);   // the slabs and their sizes are shown since 2026-11-15
  const stairs = fs.readFileSync(path.join(site, 'categories', 'lestnitsy.html'), 'utf8');
  const ways = stairs.slice(stairs.indexOf('<div class="price-path-ways">'), stairs.indexOf('</div>', stairs.indexOf('<div class="price-path-ways">')));
  const links = [...ways.matchAll(/<a class="btn (btn-primary|btn-secondary)" href="([^"]+)">([^<]+)<\/a>/g)].map(m => [m[1], m[3], m[2].includes('&amp;stone=volakas')]);
  assert.deepEqual(links, [['btn-primary', 'Рассчитать свою лестницу', false]]);
});

// 2026-12-10, the owner: «вставки под фотками изделий выглядят оч плохо… в премиум класс переведи… восхитись
// калькулятором»; «светлая плита только не забывай про длинное тире». The staircase's price block: a light slab
// in the configurator's language -- a small capitals kicker, the way in, and the worked example as a card of
// its parameters (the line «Пример: …» became its rows) with the way to open it.
// 2026-12-10 (the owner: «в премиум класс… светлая плита»): the stone advice is a light slab too -- each line a
// card, its name over its words; the « - » between them stays in the page (read without the styles it is the
// same line) and only the card hides it. The catalogue's heading carries a small capitals kicker.
test('the stone advice on all 13 directions: each line a card of name and words, the dash kept for plain reading; every way into the catalogue shows its stone', () => {
  const dir = path.join(site, 'categories');
  fs.readdirSync(dir).forEach(f => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const items = [...html.matchAll(/<li><b>[^<]+<\/b>[^]*?<\/li>/g)].map(m => m[0]);
    assert.ok(items.length >= 3, f);
    items.forEach(li => assert.match(li, /^<li><b>[^<]+<\/b><span class="stone-advice-dash"> - <\/span><span class="stone-advice-text">[^]+<\/span><\/li>$/, f + ': ' + li.slice(0, 60)));
    if (html.includes('id="stoneGrid"')) assert.match(html, /<div class="stone-head">\s*<h2 id="stoneTitle">Камень<\/h2>/, f);
  });
  // 2026-12-21 (the owner: «улучши у всех изделий вот эти блоки»): the ways are plates of stone, on all 13 pages.
  fs.readdirSync(dir).forEach(f => {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const ways = [...html.matchAll(/<(?:button|a)[^>]*class="stone-way"[^]*?<\/(?:button|a)>/g)].map(m => m[0]);
    assert.ok(ways.length >= 2, f);
    ways.forEach(w => {
      const photos = [...w.matchAll(/<img src="\/sayanmramor-site\/([^"]+)" alt="" width="560" height="330" loading="lazy"/g)].map(m => m[1]);
      assert.equal(photos.length, ((w.match(/data-stone-types="([^"]+)"/) || ['', ''])[1].split('|')).length, f + ': a photo for each kind');
      photos.forEach(p => assert.ok(fs.existsSync(path.join(site, p)), p));
    });
  });
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.stone-advice-dash \{ display: none; \}/);
  assert.match(css, /\.stone-advice-list \{[^}]*grid-template-columns: repeat\(auto-fit, minmax\(200px, 1fr\)\);/);
  assert.match(css, /\.stone-advice-text::first-letter \{ text-transform: uppercase; \}/);
});

test('the staircase price block is a light slab: the way in on the left, the worked example drawn with its dimensions and parameters on the right', () => {
  const stairs = fs.readFileSync(path.join(site, 'categories', 'lestnitsy.html'), 'utf8');
  const at = stairs.indexOf('<section class="price-path"');
  const block = stairs.slice(at, stairs.indexOf('</section>', at));
  assert.match(block, /<div class="price-path-main">\s*<h2 class="price-path-title" id="pricePathTitle">Сколько стоит лестница<\/h2>/);
  const card = block.slice(block.indexOf('<div class="price-path-example">'));
  assert.match(card, /<svg class="stair-drawing"[^>]*role="img" aria-label="Чертёж прямой лестницы: 16 ступеней, длина 4000 мм, ширина 1000 мм">/);
  assert.equal((card.match(/class="stair-tread"/g) || []).length, 16, 'the drawing has the example\'s steps');
  const rows = [...card.matchAll(/<div><dt>([^<]+)<\/dt><dd>([^<]+)<\/dd><\/div>/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(rows, [['Лестница', 'Прямая'], ['Размер', '4000 × 1000 мм'], ['Ступени', '16'], ['Камень', 'Мрамор Volakas']]);
  assert.match(card, /<a class="btn btn-secondary price-path-open" href="\/sayanmramor-calculator\/sayanmramor-calculator\.html\?product=lestnitsa&amp;stone=volakas&amp;pv=1&amp;productSubcategory=STAIR-01&amp;length=4000&amp;width=1000&amp;stair-marches=1&amp;stepCountInput=16">Открыть пример расчёта<\/a>/);
  assert.ok(!block.includes('price-path-note'), 'the example line is the card now');
  assert.doesNotMatch(block, /—|!/);
  const css = fs.readFileSync(path.join(site, 'css', 'site.css'), 'utf8');
  assert.match(css, /\.price-path-inner \{ display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1\.25fr\);/);
  assert.doesNotMatch(css.slice(css.indexOf('.price-path-inner, .stone-advice'), css.indexOf('.stone-price-note')), /—/, 'no long dash in what the CSS writes either');
});

test('the GitHub Pages copy sends visitors to sayanmramor.ru (2026-11-16, the owner): every page, first thing after the charset; the domain build strips it', () => {
  const all = fs.readdirSync(site).filter(f => f.endsWith('.html'))
    .concat(fs.readdirSync(path.join(site, 'categories')).filter(f => f.endsWith('.html')).map(f => 'categories/' + f));
  assert.equal(all.length, 21);   // with «Наши работы» (2026-12-26)
  all.forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const head = html.slice(0, html.indexOf('<style>'));
    assert.match(head, /<script data-pages-redirect>if \(location\.hostname === 'sanuax\.github\.io'\)/, page);
    assert.match(head, /location\.replace\('https:\/\/sayanmramor\.ru\/' \+ p \+ location\.search \+ location\.hash\)/, page);
  });
  const build = fs.readFileSync(path.join(site, 'scripts', 'build_domain.js'), 'utf8');
  assert.match(build, /data-pages-redirect/, 'scripts/build_domain.js strips the line');
});

test('the capsule\'s lens (2026-12-07): depth and outward direction in a rounded box; the rim bends most and shows fully at the edge, nothing past the band; the map pulls inward', () => {
  const [d, nx, ny] = SiteHeader.edgeAt(200, 56, 28, 100, 2);
  assert.ok(Math.abs(d - 2) < 1e-9 && nx === 0 && ny === -1, 'top edge: 2 px deep, facing up');
  const [dc, cx, cy] = SiteHeader.edgeAt(200, 56, 28, 2, 28);
  assert.ok(Math.abs(dc - 2) < 1e-9 && Math.abs(cx + 1) < 1e-9 && Math.abs(cy) < 1e-9, 'round end: facing left');
  assert.deepEqual(SiteHeader.lensAt(0, 20), [1, 1]);
  assert.deepEqual(SiteHeader.lensAt(20, 20), [0, 0]);
  const map = SiteHeader.lensMap(200, 56, 28, 20);
  const at = (x, y) => [...map.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)];
  assert.ok(at(100, 0)[1] > 200 && at(100, 0)[2] > 250, 'at the top edge the glass shows what lies below it, fully');
  assert.deepEqual(at(100, 28), [128, 128, 0, 255], 'the middle: no bend, all frost');
  assert.deepEqual(SiteHeader.splitTop('linear-gradient(red 0%, blue 100%), url("a.png")'), ['linear-gradient(red 0%, blue 100%)', 'url("a.png")']);
  assert.equal(SiteHeader.compareKeys([0, -Infinity], [0, -2]), -1, 'a stacking context\'s own background under its negative layers');
  const css = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  assert.match(css, /\.site-header\.lens-svg \{ -webkit-backdrop-filter: url\(#lg-lens\)/);
  assert.match(css, /\.glass-lens \{ position: absolute; inset: 0; z-index: -1;/);
});

test('the capsule\'s tone does not flicker (2026-12-07): a mixed place keeps it, a clear change turns it only after TONE_HOLD ms, a change that goes back is dropped', () => {
  const H = require(path.join(site, 'js', 'header.js'));
  let tones = ['rgb(239, 237, 232)'], frame = null, timer = null;
  const classes = new Set();
  const header = { contains: el => el === header, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), add: c => classes.add(c) },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 60 }) };
  // each of the five points gets its own box; the tone under point i is tones[i] (or the last one)
  const boxes = [0, 1, 2, 3, 4].map(i => ({ i, tagName: 'SECTION', getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 900 }) }));
  const at = x => boxes[[120, 500, 880, 300, 700].indexOf(Math.round(x))];
  const doc = { elementsFromPoint: (x) => [header, at(x)], createElement: () => ({}) };
  const listeners = {};
  const win = { getComputedStyle: el => ({ backgroundColor: tones[Math.min(el.i, tones.length - 1)], backgroundImage: 'none' }), requestAnimationFrame: f => { frame = f; return 1; },
    addEventListener: (t, f) => { listeners[t] = f; }, Image: function () {}, setTimeout: (f, ms) => { timer = { f, ms }; return 7; }, clearTimeout: () => { timer = null; } };
  H.initTone(doc, win, header);
  frame();
  assert.ok(!classes.has('is-on-dark'), 'light at first');
  const D = 'rgb(12, 9, 8)', L = 'rgb(239, 237, 232)';
  tones = [D, D, L, D, L]; listeners.scroll(); frame();
  assert.ok(!classes.has('is-on-dark') && !timer, 'three dark of five: a photo\'s edge, the glass stays light');
  tones = [D]; listeners.scroll(); frame();
  assert.ok(!classes.has('is-on-dark') && timer && timer.ms === H.TONE_HOLD, 'all dark: not at once, after the hold');
  tones = [L]; listeners.scroll(); frame();
  assert.ok(!timer, 'light again before the hold ran out: nothing changes');
  tones = [D]; listeners.scroll(); frame(); timer.f();
  assert.ok(classes.has('is-on-dark'), 'dark for the whole hold: dark glass');
});

// «Примерить на фото» (2026-12-07, the owner: the photo of a client's room must not tell where it was taken,
// and must not stay behind): a JPEG goes without its hidden records, and once the request is sent the files
// it carried are gone from the browser.
test('a JPEG the client attaches goes without its GPS and other hidden records; other files as they are', async () => {
  const OfferForm = require('../js/offer-form.js');
  const calls = [];
  class FormData { constructor() { this.parts = []; } append(...a) { this.parts.push(a); } }
  const win = { FormData, Blob, fetch: (url, init) => { calls.push(init); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }); } };
  const seg = (m, s) => { const p = Buffer.from(s, 'latin1'); return Buffer.concat([Buffer.from([0xff, m, (p.length + 2) >> 8, (p.length + 2) & 255]), p]); };
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, 'Exif\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0 GPS 55.75N 37.61E'),
    seg(0xda, '\x01\x01\0\0?\0'), Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
  const fields = OfferForm.leadFields({ direction: 'kuhnya', phone: '+7 999 123 45 67' }, {});
  assert.equal(await OfferForm.sendLead(win, fields, [
    { key: 'attachment', blob: new Blob([jpeg], { type: 'image/jpeg' }), name: 'kuhnya.jpg' },
    { key: 'passport', blob: new Blob(['%PDF-1.7 GPS'], { type: 'application/pdf' }), name: 'p.pdf' },
  ]), true);
  const part = key => calls[0].body.parts.find(p => p[0] === key);
  const photo = Buffer.from(await part('attachment')[1].arrayBuffer()).toString('latin1');
  assert.equal(photo.indexOf('GPS'), -1, 'no GPS in the photo');
  assert.ok(photo.endsWith('\x12\x34\xff\xd9'), 'the picture itself as it was');
  assert.equal(part('attachment')[1].type, 'image/jpeg');
  assert.equal(await part('passport')[1].text(), '%PDF-1.7 GPS', 'a PDF goes as it is');
});

test('after a sent request the files it carried leave the browser; a failed one keeps them for the next try', async () => {
  const OfferForm = require('../js/offer-form.js');
  const removed = [];
  const handoff = { blobs: { remove: name => { removed.push(name); return Promise.resolve(); } } };
  await OfferForm.forgetFiles(handoff);
  assert.deepEqual(removed.sort(), ['attachment', 'passport', 'passport-preview']);
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.match(src, /if \(!ok\) \{ status\.textContent = SEND_FAILED; return; \}\s*\n\s*forgetFiles\(Handoff\);/, 'only after the handler took it');
  // every page with the request loads the cleaning before the form
  ['index.html', 'kamen.html', 'podborka.html', 'categories/stoleshnitsy-kuhnya.html'].forEach(p => {
    const html = fs.readFileSync(path.join(site, p), 'utf8');
    const clean = html.indexOf('/js/jpeg-clean.js'), form = html.indexOf('/js/offer-form.js');
    assert.ok(clean > 0 && clean < form, p);
  });
});

test('lead.php takes the room photos only as checked JPEGs and never keeps them', () => {
  const php = fs.readFileSync(path.join(site, 'server', 'lead.php'), 'utf8');
  assert.match(php, /'photo'\s*=>\s*'Фото с камнем'/);
  assert.match(php, /'room'\s*=>\s*'Фото помещения'/);
  assert.match(php, /const MAX_PHOTO = 5 \* 1024 \* 1024;/);
  assert.match(php, /const MAX_PHOTO_SIDE = 4096;/);
  assert.match(php, /getimagesize\(/);
  assert.match(php, /IMAGETYPE_JPEG/);
  assert.match(php, /'foto-s-kamnem\.jpg'/);
  assert.match(php, /'foto-pomeshcheniya\.jpg'/);
  assert.match(php, /не приложено \(не прошло проверку\)/);
  assert.match(php, /Фото помещения: во вложении \(клиент сам приложил к заявке\)/);
  // nothing of a request is ever written anywhere: no copy, no log
  assert.doesNotMatch(php, /move_uploaded_file|copy\(|error_log\(|file_put_contents\(/);
});

// ---- «Примерить на фото» (2026-12-07): the room photo in the policy, and the consent as a page of its own
// (152-ФЗ art. 9 since 1.09.2025: the consent is a document apart from the policy).
const read = p => fs.readFileSync(path.join(site, p), 'utf8');
test('the consent is a page of its own, and every consent box links it', () => {
  const s = read('soglasie.html');
  ['ООО «Саянмрамор»', '9715349460', '1197746382569', 'фотография помещения', 'не дольше 1 года', 'sayan-mramor@yandex.ru', 'privacy.html']
    .forEach(w => assert.ok(s.includes(w), w));
  assert.equal((read('js/offer-form.js').match(/soglasie\.html/g) || []).length, 2);
  assert.match(s, /<h1>Согласие на обработку персональных данных<\/h1>/);
  assert.match(read('scripts/build_domain.js'), /const PAGES = \[[^\]]*'soglasie\.html'/, 'in the sitemap');
});
test('the policy tells about the room photo', () => {
  const p = read('privacy.html');
  ['фотография помещения', 'без геоданных', 'только сотрудники', 'отдельного письменного разрешения', 'не дольше 1 года с даты заявки']
    .forEach(w => assert.ok(p.includes(w), w));
  assert.match(p, /Редакция от \d\d\.\d\d\.2026/);
  assert.doesNotMatch(read('soglasie.html'), /—/);   // the old clauses of the policy stay as they were
});

test('home page: the capsule is dark glass from the first frame over the dark hero, before js/header.js has read the tone (2026-12-10, the owner: back on the home page it flashed light)', () => {
  const header = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  assert.match(fs.readFileSync(path.join(site, 'index.html'), 'utf8'), /<html lang="ru" class="hero-top">/, 'the home page starts with .hero-top');
  assert.match(header, /\.site-header\.is-on-dark,\s*html\.hero-top \.site-header:not\(\.tone-ready\) \{\s*--capsule-bg: rgba\(22, 20, 18, 0\.7\);/);
  assert.match(header, /\.site-header\.is-on-dark::after, html\.hero-top \.site-header:not\(\.tone-ready\)::after \{ opacity: 0\.5; \}/);
});

// 2026-12-10, the owner: on a phone the capsule «коряво раскрывается, не плавно», and the three
// bars turning into a cross were not pretty.
test('phone menu: the liquid glass is on from the first frame of the opening, and a new size costs no new map (2026-12-10, the owner: «эффект ликвид гласс не сразу накладывается»)', () => {
  // The map is laid from nine pieces built once per corner radius: four corners, four edges
  // stretched along their side, the flat middle. Put together at any size they are the whole map.
  const H = require(path.join(site, 'js', 'header.js'));
  [[200, 56, 28, 20], [343, 796, 28, 20], [120, 60, 30, 20], [80, 57, 28, 20]].forEach(([w, h, r, bezel]) => {
    const tiles = H.lensTiles(r, bezel), whole = H.lensMap(w, h, r, bezel), laid = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < laid.length; i += 4) laid.set([128, 128, 0, 255], i);
    H.lensPlaces(w, h, r).forEach(({ key, x, y, width, height }) => {
      const t = tiles[key];
      for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        const si = ((t.h === 1 ? 0 : j) * t.w + (t.w === 1 ? 0 : i)) * 4, di = ((y + j) * w + x + i) * 4;
        laid.set(t.data.subarray(si, si + 4), di);
      }
    });
    assert.deepEqual(Buffer.from(laid), Buffer.from(whole), w + 'x' + h);
  });
  const js = fs.readFileSync(path.join(site, 'js', 'header.js'), 'utf8');
  const css = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  const svg = js.slice(js.indexOf('function lensSvg('), js.indexOf('function lensCanvas('));
  assert.doesNotMatch(svg, /menu-anim/, 'the lens is not put aside while the menu moves');
  assert.doesNotMatch(css, /\.menu-anim[^{]*\{[^}]*(backdrop-filter|opacity: 0)/, 'no plain frost and no hidden rim mid-animation');
  const canvas = js.slice(js.indexOf('function lensCanvas('), js.indexOf('// Liquid glass (2026-10-10'));
  assert.match(canvas, /new win\.ResizeObserver\(\(\) => \{ if \(header\.classList\.contains\('menu-anim'\)\) draw\(true\); else kick\(0\); \}\)/, 'Safari: drawn once at the menu\'s size before its first frame');
  assert.match(canvas, /if \(lost \|\| \(!force && header\.classList\.contains\('menu-anim'\)\)\) return;/, 'and not again each frame while it moves');
});

test('phone menu: the capsule opens like an iOS sheet -- the drawer curve, 420 ms down and 280 ms up', () => {
  const js = fs.readFileSync(path.join(site, 'js', 'header.js'), 'utf8');
  assert.match(js, /const MENU_OPEN_MS = 420;/);
  assert.match(js, /const MENU_CLOSE_MS = 280;/);
  assert.match(js, /const MENU_EASE = 'cubic-bezier\(0\.32, 0\.72, 0, 1\)';/);
});

test('the menu button: «пружина» (the owner\'s pick, 2026-12-10) -- the outer bars turn into the cross in one springy motion, the middle one shrinks to its centre', () => {
  const css = fs.readFileSync(path.join(site, 'css', 'header.css'), 'utf8');
  // the cross follows the intent: folding (.menu-closing, the capsule still drawn open) it turns back at once
  const X = '\\.menu-open:not\\(\\.menu-closing\\) \\.nav-toggle-icon';
  assert.match(css, new RegExp(X + '::before \\{ transform: translateY\\(6px\\) rotate\\(45deg\\); \\}'));
  assert.match(css, new RegExp(X + '::after \\{ transform: translateY\\(-6px\\) rotate\\(-45deg\\); \\}'));
  assert.match(css, new RegExp(X + ' \\{ width: 0; padding: 0 10px; \\}'), 'the middle bar shrinks to its centre');
  assert.match(css, /\.nav-toggle-icon::before, \.nav-toggle-icon::after \{[^}]*transition: transform 0\.42s cubic-bezier\(0\.34, 1\.32, 0\.64, 1\);/, 'one motion, a slight spring');
  assert.match(css, /\.nav-toggle-icon \{[^}]*box-sizing: content-box; padding: 0; background: currentColor; background-clip: content-box;[^}]*transition: width 0\.18s cubic-bezier\([^)]*\), padding 0\.18s/, 'a plain colour, so it fades with the glass\'s tone');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^]*\.nav-toggle-icon, \.nav-toggle-icon::before, \.nav-toggle-icon::after \{ transition: none; \}/);

});

// ---- «Наши работы» (2026-12-26, the owner's audit): the works in the menu, the old /portfolio at them ----
test('«Наши работы»: every photo of the directions in turns, the chips with their true counts, a link that opens one direction', () => {
  const Works = require('../js/works-page.js');
  const data = JSON.parse(fs.readFileSync(path.join(site, 'data', 'portfolio.json'), 'utf8'));
  assert.deepEqual(Works.SECTIONS.map(x => x.key).sort(), Object.keys(data).sort(), 'no direction is left out');
  const all = Works.works(data, '');
  const total = Object.values(data).reduce((n, list) => n + list.length, 0);
  assert.equal(all.length, total);
  assert.equal(new Set(all.map(x => x.image)).size, total);
  assert.equal(new Set(all.slice(0, 10).map(x => Works.SECTIONS.find(q => data[q.key].some(y => y.image === x.image)).key)).size, 10, 'the first ten: one of each');
  assert.ok(all.every(x => x.caption), 'every photo says at least what it is');
  assert.deepEqual(Works.works(data, 'fasad').map(x => x.image), data.fasad.map(x => x.image));
  assert.equal(Works.sectionFrom('?razdel=kaminy'), 'kaminy');
  assert.equal(Works.sectionFrom('?razdel=net'), '');
  assert.equal(Works.addressFor('https://a.example/raboty.html?x=1#offer', 'pol'), '/raboty.html?x=1&razdel=pol#offer');
  assert.equal(Works.addressFor('https://a.example/raboty.html?razdel=pol', ''), '/raboty.html');
  const html = fs.readFileSync(path.join(site, 'raboty.html'), 'utf8');
  assert.match(html, /<h1>Наши работы<\/h1>/);
  assert.ok(html.includes('<b>' + total + ' фото</b>'));
  Works.SECTIONS.forEach(x => {
    assert.ok(html.includes('data-section="' + x.key + '" aria-pressed="false">' + x.label + ' <span>' + data[x.key].length + '</span>'), x.key);
    assert.match(html, new RegExp('js/portfolio/' + x.key + '\\.js\\?v='), x.key);
    assert.ok(fs.existsSync(path.join(site, 'categories', x.page + '.html')), x.page);
  });
  assert.equal((html.match(/data-offer-form/g) || []).length, 1, 'a request at the end');
});

test('the home page shows five works right after the hero: photos and captions of data/portfolio.json, each leading to its direction on «Наши работы» (2026-12-26, the owner\'s design audit)', () => {
  const data = JSON.parse(fs.readFileSync(path.join(site, 'data', 'portfolio.json'), 'utf8'));
  const html = homeHtml();
  const sec = html.slice(html.indexOf('<section class="wrap home-works"'), html.indexOf('<section class="wrap home-s2o"'));
  const items = [...sec.matchAll(/<a class="home-work" href="\/sayanmramor-site\/raboty\.html\?razdel=([a-z_]+)">[\s\S]*?<img src="([^"]+)"[\s\S]*?<span class="home-work-name">([^<]+)<\/span>/g)];
  assert.equal(items.length, 5);
  assert.equal(new Set(items.map(m => m[1])).size, 5, 'five directions');
  items.forEach(([, key, src, name]) => {
    const photo = data[key].find(x => x.thumb === src);
    assert.ok(photo, src);
    assert.equal(name, photo.caption);
    assert.ok(sec.includes(photo.image + ' ' + photo.width + 'w'), photo.image);
    assert.ok(fs.existsSync(path.join(site, src.replace('/sayanmramor-site/', ''))), src);
  });
  assert.match(sec, /<a class="btn btn-secondary home-works-all" href="\/sayanmramor-site\/raboty\.html">Все работы<\/a>/);
});

test('the showroom\'s hint speaks of a finger where there is one (2026-12-26)', () => {
  assert.match(fs.readFileSync(path.join(site, 'js', 'showroom', 'showroom-ui.js'), 'utf8'), /if \(window\.matchMedia\('\(pointer: coarse\)'\)\.matches\) el\.hint\.textContent = 'Ведите пальцем/);
});

test('the old «/portfolio» leads to the works, not to the home page; the works are in the sitemap', () => {
  const rules = fs.readFileSync(path.join(site, 'deploy', 'htaccess'), 'utf8');
  assert.match(rules, /RewriteRule \^portfolio\(\/\.\*\)\?\$ \/raboty\.html \[R=301,L,NC\]/);
  assert.doesNotMatch(rules, /\((?:[a-z]+\|)*portfolio\|/);
  assert.match(fs.readFileSync(path.join(site, 'scripts', 'build_domain.js'), 'utf8'), /const PAGES = \[[^\]]*'raboty\.html'/);
});

test('Yandex Metrika (2026-12-07): the domain build gives every page the number of the counter, js/consent.js loads it after a yes (2026-12-26); a sent request is the goal «lead»; typed fields stay out of the session replay', () => {
  const OfferForm = require('../js/offer-form.js');
  const calls = [];
  OfferForm.countLead({ ym: (...a) => calls.push(a), SAYAN_METRIKA: 12345678 });
  assert.deepEqual(calls, [[12345678, 'reachGoal', 'lead']]);
  // locally and on GitHub Pages there is no counter: nothing happens, nothing breaks
  assert.doesNotThrow(() => OfferForm.countLead({}));
  assert.doesNotThrow(() => OfferForm.countLead({ ym: () => { throw new Error('blocked'); }, SAYAN_METRIKA: 1 }));
  const marked = [];
  const fake = { querySelectorAll: sel => { assert.match(sel, /input:not\(\[type=file\]\):not\(\[type=checkbox\]\), textarea/); return [{ classList: { add: c => marked.push(c) } }]; } };
  OfferForm.keepTypingPrivate(fake);
  assert.deepEqual(marked, ['ym-disable-keys']);
  const src = fs.readFileSync(path.join(site, 'js', 'offer-form.js'), 'utf8');
  assert.equal((src.match(/keepTypingPrivate\(form\);\n\s+container\.replaceChildren\(form\);/g) || []).length, 2, 'both forms');
  assert.match(src, /if \(!ok\) \{ status\.textContent = SEND_FAILED; return; \}\s+forgetFiles\(Handoff\);\s+countLead\(win\);/, 'only a request that really left');
  const build = fs.readFileSync(path.join(site, 'scripts', 'build_domain.js'), 'utf8');
  assert.match(build, /^const METRIKA_ID = '\d*';$/m);
  assert.match(build, /window\.SAYAN_METRIKA=/);
  assert.doesNotMatch(build, /tag\.js/, 'the page itself never loads the counter');
});

test('home page: «Эксклюзивные изделия» (2026-12-24, the owner) -- any piece to the client\'s wishes, the price approximate and by the difficulty; its button answers the request\'s first question', () => {
  const sec = sectionOf(homeHtml(), '<section class="wrap home-exclusive"');
  assert.match(sec, /<h2 id="exclusiveTitle">Эксклюзивные изделия<\/h2>/);
  assert.match(sec, /По вашим пожеланиям выточим из натурального камня любое изделие: игрушку, модель, фигурку, скульптуру/);
  assert.doesNotMatch(sec, /assets\/products|Ванна|Стол/, 'not the ready pieces of the catalogue (the owner)');
  assert.match(sec, /<strong>Цена ориентировочная<\/strong>Она зависит от сложности изготовления/);
  assert.match(sec, /<figcaption>3D-эскиз для примера<\/figcaption>/, 'a sketch, and it says so');
  const key = (sec.match(/href="#offer" data-offer-direction="([^"]+)"/) || [])[1];
  const OfferForm = require('../js/offer-form.js');
  assert.equal((OfferForm.DIRECTIONS.find(d => d.key === key) || {}).label, 'Эксклюзивное изделие');
  assert.equal(require('../js/offer-handoff.js').branchOf(key), 'plain', 'no calculator for it: straight to the name');
});
