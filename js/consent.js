// js/consent.js
//
// The cookie notice, asked once per browser: a small card says that the site keeps the visitor's own
// choices in cookies and that Yandex Metrika is switched on only with a yes, and links the privacy
// policy. «Принять» switches the counter on at once; «Отказаться» leaves it off, and the site works
// the same (2026-12-26, the owner's audit: the counter used to load before any answer).
// It waits for the first-visit intro (js/intro.js, <html class="si-on">) to leave, so the two never
// stand together. A button marked data-cookie-settings (the policy page) brings the card back.
// The answer lives in localStorage (one address for the site, the showroom and the configurator, so
// one answer covers them all). VERSION goes up when the question changes enough to ask again. No
// storage (a private window, Telegram's browser): the answer holds for this tab only.
// The counter's number is window.SAYAN_METRIKA, set only by the domain build (scripts/build_domain.js):
// locally and on GitHub Pages there is nothing to switch on.
// Styles: css/consent.css (linked by every page, the showroom and the configurator). The card
// is glass like the header and takes its tone from the page under it with the header's own
// check (SiteHeader.initTone), where js/header.js is there.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.Consent = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  const KEY = 'sayan-consent';
  const VERSION = '2';   // 2: Yandex Metrika is asked about, not announced
  const POLICY = '/sayanmramor-site/privacy.html';
  const TEXT = 'Сайт помнит ваш выбор с помощью cookie. Яндекс Метрику включим, только если вы согласны. ';
  const LINK_TEXT = 'Подробнее в политике';
  const YES = 'Принять';
  const NO = 'Отказаться';
  const METRIKA = 'https://mc.yandex.ru/metrika/tag.js';

  function stores(win) {
    const out = [];
    ['localStorage', 'sessionStorage'].forEach(name => {
      try { if (win[name]) out.push(win[name]); } catch (e) { /* blocked */ }
    });
    return out;
  }

  // The answer given in this browser to this version of the question, or null.
  function answer(win) {
    for (const store of stores(win)) {
      try {
        const saved = JSON.parse(store.getItem(KEY) || 'null');
        if (saved && saved.v === VERSION) return saved;
      } catch (e) { /* not ours, or blocked: the next */ }
    }
    return null;
  }
  // A yes to the counter. No answer yet is not a yes.
  function accepted(win) {
    const given = answer(win);
    return !!given && given.metrika === true;
  }

  function remember(win, yes, now) {
    const value = JSON.stringify({ v: VERSION, metrika: yes === true, at: new Date(now || Date.now()).toISOString() });
    for (const store of stores(win)) {
      try { store.setItem(KEY, value); return true; } catch (e) { /* full or blocked: try the next */ }
    }
    return false;
  }

  // Yandex Metrika, only after a yes (the counter's own code, spelled out). Once per page.
  function startCounter(doc, win) {
    const id = win.SAYAN_METRIKA;
    if (!id || win.ym) return false;
    win.ym = function () { (win.ym.a = win.ym.a || []).push(arguments); };
    win.ym.l = Date.now();
    const tag = doc.createElement('script');
    tag.async = true;
    tag.src = METRIKA;
    doc.head.appendChild(tag);
    win.ym(id, 'init', { ssr: true, webvisor: true, clickmap: true, accurateTrackBounce: true, trackLinks: true });
    return true;
  }

  // After a no: what the counter left here before the question was asked goes.
  function forgetCounter(doc, win) {
    const host = (win.location && win.location.hostname) || '';
    try {
      doc.cookie.split(';').map(c => c.split('=')[0].trim()).filter(name => /^_ym/.test(name)).forEach(name => {
        ['', '; domain=' + host, '; domain=.' + host].forEach(where => { doc.cookie = name + '=; path=/; max-age=0' + where; });
      });
    } catch (e) { /* cookies are blocked: there is nothing to clear */ }
    stores(win).forEach(store => {
      try { Object.keys(store).filter(k => /^_ym/.test(k)).forEach(k => store.removeItem(k)); } catch (e) { /* blocked */ }
    });
  }

  function build(doc) {
    const box = doc.createElement('section');
    box.className = 'cookie-note';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Файлы cookie');
    const text = doc.createElement('p');
    text.className = 'cookie-note-text';
    const link = doc.createElement('a');
    link.href = POLICY;
    link.textContent = LINK_TEXT;
    text.append(doc.createTextNode(TEXT), link);
    const button = (cls, word) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'cookie-note-btn ' + cls;
      b.textContent = word;
      return b;
    };
    const no = button('is-no', NO), yes = button('is-yes', YES);
    const row = doc.createElement('div');
    row.className = 'cookie-note-row';
    row.append(no, yes);
    box.append(text, row);
    return { box, yes, no };
  }

  function show(doc, win) {
    if (doc.querySelector('.cookie-note')) return;
    const { box, yes, no } = build(doc);
    doc.body.appendChild(box);
    // Light or dark glass after what lies under it, as the header (js/header.js, loaded first).
    const header = win.SiteHeader;
    if (header && header.initTone) { try { header.initTone(doc, win, box); } catch (e) { /* stays light */ } }
    // one frame in the page first, so the entrance runs from its start
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => box.classList.add('is-shown')));
    const put = agreed => {
      const running = !!win.ym;
      remember(win, agreed);
      if (agreed) startCounter(doc, win);
      else {
        forgetCounter(doc, win);
        if (running) { win.location.reload(); return; }   // a counter at work stops only with its page
      }
      box.classList.remove('is-shown');
      box.classList.add('is-leaving');
      let gone = false;
      const remove = () => { if (!gone) { gone = true; box.remove(); } };
      box.addEventListener('transitionend', e => { if (e.target === box) remove(); });
      win.setTimeout(remove, 600);
    };
    yes.addEventListener('click', () => put(true));
    no.addEventListener('click', () => put(false));
  }

  // Show once the intro has left (or at once when there is none).
  function whenIntroGone(doc, win, then) {
    const html = doc.documentElement;
    if (!html.classList.contains('si-on')) { then(); return; }
    const watch = new win.MutationObserver(() => {
      if (html.classList.contains('si-on')) return;
      watch.disconnect();
      win.setTimeout(then, 400);
    });
    watch.observe(html, { attributes: true, attributeFilter: ['class'] });
  }

  function start(doc, win) {
    doc.addEventListener('click', e => {
      if (e.target && e.target.closest && e.target.closest('[data-cookie-settings]')) show(doc, win);
    });
    if (accepted(win)) startCounter(doc, win);
    if (answer(win)) return;
    const go = () => whenIntroGone(doc, win, () => show(doc, win));
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go, { once: true });
    else go();
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') start(document, window);

  return { KEY, VERSION, POLICY, answer, accepted, remember, startCounter, forgetCounter, build, start };
});
