// tests/seo.test.js
// What a search result shows for each page, and what a search engine reads about the company
// (2026-12-20, checked with the claude-seo and web-quality-skills sets). Facts only, all of them
// already on the site: the address, the map point, «с 2014 года», Москва и Московская область.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const site = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(site, p), 'utf8');
const categories = fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f);
const pages = ['index.html', 'kamen.html', 'katalog.html', 'raboty.html', 'showroom.html', 'privacy.html', 'soglasie.html'].concat(categories);
const meta = (html, re) => (html.match(re) || [])[1];
const title = h => meta(h, /<title>([^<]*)<\/title>/);
const desc = h => meta(h, /<meta name="description" content="([^"]*)"/);
const jsonld = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('every page: its own title, long enough to say what is there, short enough to be shown whole, the name at the end', () => {
  const seen = new Set();
  pages.filter(p => p !== 'privacy.html' && p !== 'soglasie.html').forEach(p => {
    const t = title(read(p));
    assert.ok(t.length >= 35 && t.length <= 65, p + ': ' + t.length + ' ' + t);
    assert.match(t, / - Саянмрамор$/, p);
    assert.doesNotMatch(t, /—/, p);
    assert.ok(!seen.has(t), p + ': repeated ' + t);
    seen.add(t);
  });
});

test('the shared link says the same as the search result: og:title and og:description follow the title and the description', () => {
  pages.filter(p => p !== 'showroom.html').forEach(p => {
    const h = read(p);
    const og = meta(h, /<meta property="og:title" content="([^"]*)"/);
    if (og === undefined) return;
    assert.equal(og, title(h), p);
    assert.equal(meta(h, /<meta property="og:description" content="([^"]*)"/), desc(h), p);
  });
});

test('every description: between 100 and 170 characters; a category says where we work', () => {
  pages.forEach(p => {
    const d = desc(read(p));
    if (p !== 'privacy.html') assert.ok(d.length >= 100 && d.length <= 170, p + ': ' + d.length);
  });
  categories.forEach(p => assert.match(desc(read(p)), /Москв/, p));
});

test('the company for search engines: where it is on the map, since when, where it works', () => {
  const [org] = jsonld(read('index.html'));
  assert.equal(org['@type'], 'LocalBusiness');
  assert.deepEqual(org.geo, { '@type': 'GeoCoordinates', latitude: 55.959646, longitude: 37.92594 });
  assert.equal(org.foundingDate, '2014');
  assert.deepEqual(org.areaServed, ['Москва', 'Московская область']);
  assert.match(org.hasMap, /^https:\/\/yandex\.ru\/maps\/org\/sayanmramor\/195958427090\/$/);
});

test('every category says where it sits on the site: Главная, then the direction by its heading', () => {
  categories.forEach(p => {
    const h = read(p);
    const crumbs = jsonld(h).find(o => o['@type'] === 'BreadcrumbList');
    assert.ok(crumbs, p);
    const h1 = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    assert.deepEqual(crumbs.itemListElement.map(c => c.name), ['Главная', h1], p);
    assert.equal(crumbs.itemListElement[1].item, 'https://sayanmramor.ru/' + p, p);
  });
});

test('a section page asks for its first gallery photo in the head, the very one the gallery will show (2026-12-20: it waited for the scripts)', () => {
  const Site = require('../js/site.js');
  categories.forEach(p => {
    const h = read(p);
    const lines = h.match(/<link rel="preload" as="image"[^>]*data-first-photo>/g) || [];
    const key = (h.match(/loadPortfolio\('(\w+)'/) || [])[1];
    if (!key) return assert.equal(lines.length, 0, p);
    const item = JSON.parse(read('data/portfolio.json'))[key][0];
    const data = read('js/portfolio/' + key + '.js');
    const first = JSON.parse(data.slice(data.indexOf('] = ') + 4, data.lastIndexOf(';')))[0];
    assert.equal(first.image, item.image, p + ': the data file is stale');
    const s = Site.photoSources(first);
    assert.deepEqual(lines, ['<link rel="preload" as="image" href="' + first.thumb + '" imagesrcset="' + s.srcset + '" imagesizes="' + s.sizes + '" fetchpriority="high" data-first-photo>'], p);
  });
});

test('every section page has its own text: what matters, what to give for the price, how the order goes, questions (2026-12-21)', () => {
  categories.forEach(p => {
    const h = read(p);
    const m = h.match(/<section class="section-text"[^>]*>([\s\S]*?)<\/section>/);
    assert.ok(m, p + ': no text block');
    const block = m[1];
    const words = block.replace(/<[^>]+>/g, ' ').match(/[\p{L}\p{N}]+/gu).length;
    assert.ok(words >= 200 && words <= 520, p + ': ' + words + ' words');
    assert.equal((block.match(/<h2[ >]/g) || []).length, 4, p);
    assert.match(block, /<h2[^>]*>Как проходит заказ<\/h2>[\s\S]*<ol>/, p);
    assert.match(block, /<h2[^>]*>Частые вопросы<\/h2>[\s\S]*<h3>/, p);
    // 2026-12-26 (the owner's design audit): each question is a line that opens; its answer stays in the page for search.
    assert.equal((block.match(/<details class="section-text-q">\s*<summary><h3>[^<]+<\/h3><\/summary>\s*<p>[^<]+<\/p>\s*<\/details>/g) || []).length, (block.match(/<h3>/g) || []).length, p);
    assert.doesNotMatch(block, /—|проверьте/i, p);
    const next = ['price-path', 'stone-section', 'offer-band'].map(c => h.indexOf('<section class="' + c)).filter(i => i >= 0);
    assert.ok(h.indexOf('<section class="section-text"') < Math.min(...next), p + ': the text stands above the stone catalogue (and its price block), before the request form (2026-12-21, the owner)');
    assert.ok(h.indexOf('<section class="section-text"') > h.indexOf('<h1'), p);
  });
});

test('the section text stays above the stone catalogue and is drawn at once: below it, every card that filled in made the browser lay the text out again (2026-12-21: blocked time 560 -> 2000 ms)', () => {
  assert.doesNotMatch(read('css/site.css'), /\.section-text[^{]*\{[^}]*content-visibility/);
});
