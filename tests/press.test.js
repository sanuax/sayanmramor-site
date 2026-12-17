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

test('pressed, a button grows by about 10 px on each side, never past 1.14, so it shows round the finger', () => {
  assert.equal(Press.growFor(140), (140 + 20) / 140 > 1.14 ? 1.14 : (140 + 20) / 140);
  assert.equal(Press.growFor(100), 1.14);
  assert.ok(Math.abs(Press.growFor(343) * 343 - 343 - 20) < 0.5, 'a phone-wide button: 10 px a side, not a seventh');
  assert.equal(Press.growFor(0), 1);
});

test('the spring settles on its target, and on the way it overshoots a little: alive, not a jump', () => {
  let s = { x: 1, v: 0 };
  let peak = 1;
  for (let t = 0; t < 1500; t += 16) {
    s = Press.springStep(s, 1.1, 16);
    peak = Math.max(peak, s.x);
  }
  assert.ok(Math.abs(s.x - 1.1) < 0.001, 'settled');
  assert.ok(peak > 1.1 && peak < 1.13, 'a small overshoot: ' + peak);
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

test('the four buttons wear it: the first screen and the map; the page loads js/press.js; the light line and the round shape are in the styles', () => {
  const html = read('index.html');
  assert.match(html, /<script src="\/sayanmramor-site\/js\/press\.js\?v=[0-9a-f]+" defer><\/script>/);
  assert.match(read('js/press.js'), /\.home-hero \.home-actions \.btn, \.contacts-actions \.btn/);
  const css = read('css/site.css');
  assert.match(css, /\.contacts-actions \.btn \{[^}]*border-radius: 999px/);
  assert.match(css, /\.btn\[data-press\]::after \{[^}]*radial-gradient\(circle at var\(--px, 50%\) var\(--py, 50%\)/);
  assert.match(css, /\.btn\[data-press\]:active \{ transform: none; \}/);
});
