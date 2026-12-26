// tests/intro.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Intro = require('../js/intro.js');

const site = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(site, p), 'utf8');
const pages = ['index.html', 'katalog.html', 'privacy.html', 'soglasie.html', 'podborka.html', 'kamen.html', 'raboty.html']
  .concat(fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f));

test('it plays once, on the way in: not again, not back, not on reload, not to an anchor, not with reduced motion', () => {
  const first = { reduced: false, canAnimate: true, hash: '', navigationType: 'navigate', seen: false, fromThisAddress: false };
  assert.equal(Intro.shouldPlay(first), true);
  [{ seen: true }, { reduced: true }, { canAnimate: false }, { hash: '#offer' }, { navigationType: 'back_forward' }, { navigationType: 'reload' }, { fromThisAddress: true }]
    .forEach(change => assert.equal(Intro.shouldPlay(Object.assign({}, first, change)), false, JSON.stringify(change)));
});

test('the name is large, clearly larger than the line of light under it, and fits the screen (the owner, 2026-12-15)', () => {
  [320, 375, 768, 1024, 1440, 2560].forEach(w => {
    const s = Intro.sizes(w);
    assert.ok(s.nameW <= w * 0.86, w + ': fits');
    assert.ok(s.lineW < s.nameW * 0.6, w + ': the line shorter than the name');
    assert.ok(s.fontSize >= 24 && s.fontSize >= Intro.sizes(w).nameW / 12, w + ': a large name, not a small wordmark');
  });
  const lay = Intro.layout();
  assert.equal(lay.letters.map(l => l.ch).join(''), Intro.NAME);
  lay.letters.slice(1).forEach((l, i) => assert.ok(l.x > lay.letters[i].x));
});

test('one thing after another: the name, the line of light, the quiet line; all of it over in time', () => {
  const T = Intro.TIMELINE;
  assert.ok(T.name < T.line && T.line < T.quiet && T.quiet < T.quietLate && T.quietLate < T.hold);
  assert.ok(T.name + T.nameMs <= T.hold && T.quiet + T.quietMs <= T.hold, 'all settled before the words go');
  assert.ok(T.hold <= T.cap && T.cap + T.out + T.fade < Intro.MAX_MS);
  assert.ok(T.cap + T.out + T.fade <= 5000, 'a first look, not a film');
});

test('every letter of the name has its outline, so no font has to load; one contour per letter, holes aside', () => {
  Intro.NAME.split('').forEach(ch => {
    assert.ok(Intro.GLYPHS[ch], ch);
    assert.match(Intro.GLYPHS[ch][0], /^M/);
  });
  // the font's overlapping parts merged: one clean edge per letter
  ['М', 'Н', 'С'].forEach(ch => assert.equal(Intro.GLYPHS[ch][0].split('M').length - 1, 1, ch));
  ['А', 'О', 'Р', 'Я'].forEach(ch => assert.equal(Intro.GLYPHS[ch][0].split('M').length - 1, 2, ch));
  assert.equal(Intro.NAME, 'САЯНМРАМОР');
});

test('pages: the intro loads in <head> without defer, before the stylesheets; the fonts of the first screen are preloaded', () => {
  pages.forEach(p => {
    const html = read(p);
    const head = html.slice(0, html.indexOf('</head>'));
    const script = head.match(/<script src="\/sayanmramor-site\/js\/intro\.js[^"]*"><\/script>/);
    assert.ok(script, p + ': intro');
    assert.ok(head.indexOf(script[0]) < head.indexOf('css/tokens.css'), p + ': before the styles');
    ['unbounded-cyrillic', 'montserrat-cyrillic'].forEach(font => {
      assert.ok(head.includes('<link rel="preload" href="/sayanmramor-site/assets/fonts/' + font + '-wght-normal.woff2" as="font" type="font/woff2" crossorigin>'), p + ': ' + font);
    });
  });
  assert.doesNotMatch(read('showroom.html'), /js\/intro\.js/, 'the showroom has its own loading screen');
  assert.match(read('index.html'), /<img src="[^"]*hammam-1448\.webp"[^>]*fetchpriority="high"/, 'the first photo first');
});
