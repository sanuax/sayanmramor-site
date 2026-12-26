// tests/consent.test.js -- the cookie notice (js/consent.js): asked once per browser, on every page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Consent = require('../js/consent.js');
const { pages } = require('../scripts/stamp_assets.js');

const site = path.join(__dirname, '..');
function store(throws) {
  const data = {};
  return {
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { if (throws) throw new Error('full'); data[k] = String(v); },
    data,
  };
}

test('a new browser has not answered; «Принять» and «Отказаться» are both remembered in localStorage', () => {
  const win = { localStorage: store(), sessionStorage: store() };
  assert.equal(Consent.answer(win), null);
  assert.equal(Consent.accepted(win), false);
  assert.equal(Consent.remember(win, true, Date.UTC(2026, 10, 8)), true);
  assert.equal(Consent.accepted(win), true);
  assert.deepEqual(JSON.parse(win.localStorage.data[Consent.KEY]), { v: Consent.VERSION, metrika: true, at: '2026-11-08T00:00:00.000Z' });
  Consent.remember(win, false);
  assert.ok(Consent.answer(win), 'a no is an answer: not asked again');
  assert.equal(Consent.accepted(win), false);
});

// (2026-12-26, the owner's audit: the counter used to load before any answer)
function page(id) {
  const added = [];
  const win = { localStorage: store(), sessionStorage: store(), location: { hostname: 'sayanmramor.ru' } };
  if (id) win.SAYAN_METRIKA = id;
  const doc = { head: { appendChild: n => added.push(n) }, createElement: () => ({}), cookie: '_ym_uid=1; other=2; _ym_d=3' };
  return { win, doc, added };
}
test('Yandex Metrika loads once, only where the build gave its number, with the session replay on', () => {
  const none = page();
  assert.equal(Consent.startCounter(none.doc, none.win), false);
  assert.equal(none.added.length, 0);
  const { win, doc, added } = page(12345678);
  assert.equal(Consent.startCounter(doc, win), true);
  assert.equal(Consent.startCounter(doc, win), false, 'once per page');
  assert.deepEqual(added.map(s => s.src), ['https://mc.yandex.ru/metrika/tag.js']);
  assert.deepEqual([...win.ym.a[0]], [12345678, 'init', { ssr: true, webvisor: true, clickmap: true, accurateTrackBounce: true, trackLinks: true }]);
});

test('a no clears what the counter left: its cookies and its keys, nothing of the site\'s own', () => {
  const { win } = page(1);
  const written = [];
  const doc = { get cookie() { return '_ym_uid=1; other=2'; }, set cookie(v) { written.push(v); } };
  win.localStorage = { _ym_retryReqs: '{}', 'sayan-picks': '[]', removeItem(k) { delete this[k]; } };
  Consent.forgetCounter(doc, win);
  assert.ok(written.length >= 2 && written.every(v => /^_ym_uid=; path=\/; max-age=0/.test(v)));
  assert.ok(written.some(v => v.endsWith('domain=.sayanmramor.ru')));
  assert.ok(!('_ym_retryReqs' in win.localStorage) && 'sayan-picks' in win.localStorage);
});

test('the counter starts from an answer, never from the page: only js/consent.js names its address', () => {
  const src = fs.readFileSync(path.join(site, 'js/consent.js'), 'utf8');
  assert.match(src, /if \(accepted\(win\)\) startCounter\(doc, win\);/);
  assert.match(src, /if \(agreed\) startCounter\(doc, win\);/);
  assert.equal(src.split('startCounter(doc, win)').length - 1, 3, 'the function and its two calls');
  assert.doesNotMatch(src, /Оставаясь на сайте/);
  assert.doesNotMatch(fs.readFileSync(path.join(site, 'scripts/build_domain.js'), 'utf8'), /mc\.yandex\.ru/);
  const policy = fs.readFileSync(path.join(site, 'privacy.html'), 'utf8');
  assert.match(policy, /<button type="button" class="legal-choice" data-cookie-settings>изменить выбор<\/button>/);
  assert.doesNotMatch(policy, /продолжая пользоваться Сайтом/);
});

test('on the configurator\'s phone layout the notice hangs under the top bar, not on «Далее»', () => {
  const css = fs.readFileSync(path.join(site, 'css/consent.css'), 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width: 900px)'));
  assert.match(phone, /body\.scene \.cookie-note \{\s*top: calc\(var\(--scene-top, 64px\) \+ 2px\); bottom: auto;[^}]*z-index: 9;/);
});

test('an older version of the answer asks again', () => {
  const win = { localStorage: store(), sessionStorage: store() };
  win.localStorage.setItem(Consent.KEY, JSON.stringify({ v: '0' }));
  assert.equal(Consent.accepted(win), false);
});

test('no localStorage: the answer holds in this tab', () => {
  const win = { localStorage: store(true), sessionStorage: store() };
  assert.equal(Consent.remember(win, true), true);
  assert.equal(Consent.accepted(win), true);
});

test('every page loads the notice once, after the header', () => {
  pages().forEach(page => {
    const html = fs.readFileSync(path.join(site, page), 'utf8');
    const at = html.indexOf('/js/consent.js');
    assert.ok(at > 0 && at === html.lastIndexOf('/js/consent.js'), page);
    assert.ok(html.indexOf('/js/header.js') < at, page);
  });
});

test('the notice links the policy and uses no long dash', () => {
  const src = fs.readFileSync(path.join(site, 'js/consent.js'), 'utf8');
  assert.equal(Consent.POLICY, '/sayanmramor-site/privacy.html');
  assert.ok(fs.existsSync(path.join(site, 'privacy.html')));
  assert.doesNotMatch(src.split('\n').filter(l => !l.trim().startsWith('//')).join('\n'), /—/);
});
