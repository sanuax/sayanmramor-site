// js/works-page.js
//
// «Наши работы» (raboty.html, 2026-12-26, the owner's audit: the works had no place in the menu and
// the old site's /portfolio led to the home page). Every photo of data/portfolio.json in one gallery,
// the directions taking turns so that the first screens show different work; the chips choose one
// direction, and the line under them leads to its page. The photos come from js/portfolio/*.js, the
// gallery itself is the direction pages' own (js/site.js renderPortfolio).
// ?razdel=<direction> opens the page on one direction: a link can be sent to a client.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.WorksPage = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  // The key of data/portfolio.json, the chip, what one photo shows when it has no caption of its own,
  // the direction's page and the words that lead there.
  const SECTIONS = [
    { key: 'lestnitsa', label: 'Лестницы', one: 'Лестница', page: 'lestnitsy', go: 'Лестницы: камень и цены' },
    { key: 'stupeni', label: 'Ступени', one: 'Ступени', page: 'stupeni', go: 'Ступени: камень и цены' },
    { key: 'kaminy', label: 'Камины', one: 'Камин', page: 'kaminy', go: 'Камины: камень и цены' },
    { key: 'stoleshnitsa_kuhnya', label: 'Кухня', one: 'Кухня', page: 'stoleshnitsy-kuhnya', go: 'Столешницы на кухню: камень и цены' },
    { key: 'stoleshnitsa_vannaya', label: 'Ванная', one: 'Ванная', page: 'stoleshnitsy-vannaya', go: 'Столешницы в ванную: камень и цены' },
    { key: 'pol', label: 'Полы', one: 'Пол', page: 'poly', go: 'Полы: камень и цены' },
    { key: 'stena', label: 'Стены', one: 'Стена', page: 'steny', go: 'Стены: камень и цены' },
    { key: 'panno', label: 'Панно', one: 'Панно', page: 'panno', go: 'Панно: камень и цены' },
    { key: 'fasad', label: 'Фасады', one: 'Фасад', page: 'fasady', go: 'Фасады: камень и цены' },
    { key: 'podokonnik', label: 'Подоконники', one: 'Подоконник', page: 'podokonniki', go: 'Подоконники: камень и цены' },
  ];
  const sectionOf = key => SECTIONS.find(s => s.key === key) || null;
  const pageUrl = section => '/sayanmramor-site/categories/' + section.page + '.html';

  // One direction's photos, or all of them in turns: one of each, then the second of each.
  function works(data, key) {
    const named = s => (data[s.key] || []).map(item => Object.assign({}, item, { caption: item.caption || s.one }));
    const chosen = sectionOf(key);
    if (chosen) return named(chosen);
    const lists = SECTIONS.map(named);
    const out = [];
    for (let i = 0; lists.some(list => i < list.length); i++) lists.forEach(list => { if (i < list.length) out.push(list[i]); });
    return out;
  }

  function sectionFrom(search) {
    const key = new URLSearchParams(search || '').get('razdel');
    return sectionOf(key) ? key : '';
  }
  // The page's own address with the direction in it; what else stands there stays.
  function addressFor(href, key) {
    const url = new URL(href);
    if (key) url.searchParams.set('razdel', key); else url.searchParams.delete('razdel');
    return url.pathname + url.search + url.hash;
  }

  function init(doc) {
    const win = doc.defaultView;
    const host = doc.getElementById('worksGallery');
    const chips = Array.from(doc.querySelectorAll('#worksFilter [data-section]'));
    const lead = doc.getElementById('worksLead');
    const data = win.SitePortfolio || {};
    function show(key) {
      chips.forEach(chip => {
        const on = chip.dataset.section === key;
        chip.classList.toggle('is-on', on);
        chip.setAttribute('aria-pressed', String(on));
      });
      const section = sectionOf(key);
      lead.hidden = !section;
      if (section) { lead.href = pageUrl(section); lead.firstChild.data = section.go; }
      // A gallery of its own each time: its rows, its viewer and its watchers go with it.
      const grid = doc.createElement('div');
      grid.className = 'portfolio-grid';
      host.replaceChildren(grid);
      win.SiteCommon.renderPortfolio(grid, works(data, key));
    }
    chips.forEach(chip => chip.addEventListener('click', () => {
      const key = chip.dataset.section;
      win.history.replaceState(win.history.state, '', addressFor(win.location.href, key));
      show(key);
    }));
    show(sectionFrom(win.location.search));
  }

  return { SECTIONS, works, sectionFrom, addressFor, pageUrl, init };
});
