'use strict';
// Text size (textsize.js, AC-01) and the command-center rule on window pixels (src/renderer/zoom.js, RG-06).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const TS = require('../textsize.js');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'zoom.js')).href);

test('text size: only the five steps are valid; a step stays at the ends; 0 goes back to 100%', () => {
  assert.deepStrictEqual(TS.TEXT_SIZES, [0.9, 1, 1.15, 1.3, 1.5]);
  for (const v of TS.TEXT_SIZES) assert.strictEqual(TS.valid(v), v);
  assert.strictEqual(TS.valid('1.3'), 1.3);
  for (const v of [0, 0.8, 1.2, 1.6, 2, -1, NaN, null, undefined, '', 'big', {}, true]) assert.strictEqual(TS.valid(v), null, String(v));
  assert.strictEqual(TS.step(1, 1), 1.15);
  assert.strictEqual(TS.step(1.15, -1), 1);
  assert.strictEqual(TS.step(1.5, 1), 1.5);
  assert.strictEqual(TS.step(0.9, -1), 0.9);
  assert.strictEqual(TS.step(1.3, 0), 1);
  assert.strictEqual(TS.step(7, 1), 1.15);   // a broken value steps from 100%
});

test('text size keys: Ctrl on Windows / Linux, Cmd on macOS; + = - 0 and the keypad; not with Alt, not key up', () => {
  const k = (key, o = {}) => ({ type: 'keyDown', key, code: '', control: false, meta: false, alt: false, ...o });
  assert.strictEqual(TS.keyDir(k('=', { control: true }), 'win32'), 1);
  assert.strictEqual(TS.keyDir(k('+', { control: true }), 'linux'), 1);
  assert.strictEqual(TS.keyDir(k('+', { code: 'NumpadAdd', control: true }), 'win32'), 1);
  assert.strictEqual(TS.keyDir(k('-', { control: true }), 'win32'), -1);
  assert.strictEqual(TS.keyDir(k('0', { control: true }), 'win32'), 0);
  assert.strictEqual(TS.keyDir(k('=', { meta: true }), 'darwin'), 1);
  assert.strictEqual(TS.keyDir(k('=', { control: true }), 'darwin'), null);   // Ctrl on a Mac is not the zoom key
  assert.strictEqual(TS.keyDir(k('=', { meta: true }), 'win32'), null);
  assert.strictEqual(TS.keyDir(k('='), 'win32'), null);
  assert.strictEqual(TS.keyDir(k('=', { control: true, alt: true }), 'win32'), null);
  assert.strictEqual(TS.keyDir({ ...k('=', { control: true }), type: 'keyUp' }, 'win32'), null);
  assert.strictEqual(TS.keyDir(k('r', { control: true }), 'win32'), null);
});

test('the preload and zoom.js use the same window-width zoom steps', async () => {
  const Z = await load(), src = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert.match(src, /const zoomFor = w => \(w >= 2400 \? 1\.4 : w >= 1900 \? 1\.15 : 1\);/);
  assert.match(src, /const SIZES = \[0\.9, 1, 1\.15, 1\.3, 1\.5\];/);
  for (const [w, z] of [[1899, 1], [1900, 1.15], [2399, 1.15], [2400, 1.4]]) assert.strictEqual(Z.zoomFor(w), z);
});

test('command center: switches once as the window widens, at 100% text and at every Text size (RG-06)', async () => {
  const Z = await load();
  for (const fs of [false, true]) for (const u of TS.TEXT_SIZES) {
    let flips = 0, prev = false, from = null;
    for (let w = 1000; w <= 5000; w++) { const on = Z.cmdOn(w, u, fs); if (on !== prev) { flips++; if (on) from = w; } prev = on; }
    assert.ok(flips <= 1, `fs ${fs} text ${u}: ${flips} switches`);
    // when it is on, the page keeps the CSS width the columns need
    if (from != null) for (let w = from; w <= 5000; w += 7) assert.ok(w / (Z.zoomFor(w) * u) >= (fs ? Z.CMD_MIN_FS : Z.CMD_MIN) - 0.5, `fs ${fs} text ${u} at ${w}`);
  }
  // at 100% text: from a 1955 px window (1700 CSS px), a maximised 1920 window stays stacked; 1500 in full screen as before
  for (const w of [1799, 1800, 1899, 1920, 1954]) assert.strictEqual(Z.cmdOn(w, 1), false, String(w));
  for (const w of [1955, 2000, 2100, 2399, 2400, 2519, 2520, 3440]) assert.strictEqual(Z.cmdOn(w, 1), true, String(w));   // the reproduced flips
  assert.strictEqual(Z.cmdOn(1499, 1, true), false); assert.strictEqual(Z.cmdOn(1500, 1, true), true); assert.strictEqual(Z.cmdOn(1920, 1, true), true);
  // a large Text size gives the columns up on a 2560 screen
  assert.strictEqual(Z.cmdOn(2560, 1.3), false);
  assert.strictEqual(Z.cmdOn(2560, 1.15), false);   // 2560 / (1.4 x 1.15) = 1590 CSS px
  assert.strictEqual(Z.cmdOn(3440, 1.15), true);    // 2136 CSS px
  assert.strictEqual(Z.cmdOn(2560, 0.9), true);
});
