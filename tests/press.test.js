// tests/press.test.js
// The «Apple» press on the buttons of the first screen and of the map (the owner, 2026-12-17, from a
// video: round, tighter letters, a light line, grows under the finger on a spring, light under the
// finger, stretches after the hand, springs back).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Press = require('../js/press.js');

const site = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(site, p), 'utf8');

test('pressed, a button grows by about 8 px on each side, never past 1.1, so it shows round the finger (calmer after the owner\'s try, 2026-12-17)', () => {
  assert.ok(Math.abs(Press.growFor(200) - 216 / 200) < 1e-9);
  assert.equal(Press.growFor(100), 1.1);
  assert.ok(Math.abs(Press.growFor(343) * 343 - 343 - 16) < 0.5, 'a phone-wide button: 8 px a side, not a tenth');
  assert.equal(Press.growFor(0), 1);
});

test('the spring is soft: it takes a good part of a second, overshoots a little and settles, never a quick wobble', () => {
  let s = { x: 1, v: 0 };
  let peak = 1;
  for (let t = 0; t < 1500; t += 16) {
    s = Press.springStep(s, 1.1, 16);
    peak = Math.max(peak, s.x);
  }
  assert.ok(Math.abs(s.x - 1.1) < 0.001, 'settled');
  assert.ok(peak > 1.103 && peak < 1.115, 'a small overshoot: ' + peak);
  // it is not there at once: after 60 ms it has gone less than half of the way (the first try was a
  // spring 16 times too fast, read per millisecond from a video that meant per frame)
  let q = { x: 0, v: 0 };
  for (let t = 0; t < 60; t += 16) q = Press.springStep(q, 1, 16);
  assert.ok(q.x < 0.5, 'gentle start: ' + q.x);
  // one swing over and back, not a trembling: it crosses its target at most twice
  let r = { x: 0, v: 0 }, crossings = 0, side = -1;
  for (let t = 0; t < 2000; t += 16) { r = Press.springStep(r, 1, 16); const now = Math.abs(r.x - 1) > 0.005 ? Math.sign(r.x - 1) : 0; if (now && now !== side) { crossings++; side = now; } }
  assert.ok(crossings <= 2, 'swings past half a percent: ' + crossings);
  // the frame rate does not change where it goes
  let a = { x: 0, v: 0 }, b = { x: 0, v: 0 };
  for (let t = 0; t < 400; t += 8) a = Press.springStep(a, 1, 8);
  for (let t = 0; t < 400; t += 16) b = Press.springStep(b, 1, 16);
  assert.ok(Math.abs(a.x - b.x) < 0.01);
});

test('dragged, the button leans after the hand: at most 8 px, softly, longer along the pull and a little lower', () => {
  const none = Press.pull(0, 0);
  assert.deepEqual([none.x, none.y, none.long], [0, 0, 1]);
  const near = Press.pull(30, 0), far = Press.pull(400, 0);
  assert.ok(near.x > 0 && near.x < far.x && far.x <= 8);
  assert.ok(far.long > 1 && far.long < 1.08);
  assert.ok(Press.pull(-400, 0).x >= -8 && Press.pull(-400, 0).x < 0);
  assert.ok(Math.abs(Press.pull(0, 400).y) <= 8);
});

test('a link held and pulled is not taken by the browser: no native drag, no iPhone link preview, sideways pulls stay with the button', () => {
  const js = read('js/press.js');
  assert.match(js, /setAttribute\('draggable', 'false'\)/);
  assert.match(js, /addEventListener\('dragstart', e => e\.preventDefault\(\)\)/);
  assert.match(js, /setPointerCapture/);
  const css = read('css/site.css');
  const rule = css.match(/\.btn\[data-press\] \{([^}]*)\}/)[1];
  ['-webkit-user-drag: none', 'user-select: none', '-webkit-touch-callout: none', 'touch-action: pan-y'].forEach(r => assert.ok(rule.includes(r), r));
});

test('the four buttons wear it: the first screen and the map; the page loads js/press.js; the light line and the round shape are in the styles', () => {
  const html = read('index.html');
  assert.match(html, /<script src="\/sayanmramor-site\/js\/press\.js\?v=[0-9a-f]+" defer><\/script>/);
  assert.match(read('js/press.js'), /\.home-hero \.home-actions \.btn, \.contacts-actions \.btn, \.site-header-actions \.btn/);
  // the header's «Заказать» / «Создать изделие» too (the owner, 2026-12-17: «вот эти тоже сделай»), so every page with the header loads it
  const pages = fs.readdirSync(site).filter(f => f.endsWith('.html')).concat(fs.readdirSync(path.join(site, 'categories')).map(f => 'categories/' + f));
  // the showroom has its own styles, without css/site.css: its header stays as it was
  pages.filter(p => p !== 'showroom.html' && read(p).includes('js/header.js')).forEach(p =>
    assert.match(read(p), /<script src="\/sayanmramor-site\/js\/press\.js\?v=[0-9a-f]+" defer><\/script>/, p));
  const css = read('css/site.css');
  assert.match(css, /\.contacts-actions \.btn \{[^}]*border-radius: 999px/);
  assert.match(css, /\.btn\[data-press\]::after \{[^}]*radial-gradient\(circle at var\(--px, 50%\) var\(--py, 50%\)/);
  assert.match(css, /\.btn\[data-press\]:active \{ transform: none; \}/);
});
