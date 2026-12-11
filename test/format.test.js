// Unit tests for the renderer's number formatting (src/renderer/core.js is an ES module: loaded with a dynamic import).
// Run: node --test test/format.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const core = import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'core.js')).href);

test('SH-04/T-64: one percent rule, no float noise, halves kept, pairs add up to 100', async () => {
  const { pct } = await core;
  // the same 7.5c price on two venues used to print 8% and 7%; 0.575 printed 57 where 0.585 printed 59
  assert.strictEqual(pct(0.075), '7.5%'); assert.strictEqual(pct(0.575), '57.5%'); assert.strictEqual(pct(0.585), '58.5%'); assert.strictEqual(pct(0.635), '63.5%');
  assert.strictEqual(pct(0.57), '57%'); assert.strictEqual(pct(0.574), '57%'); assert.strictEqual(pct(0.576), '58%'); assert.strictEqual(pct(0.29), '29%');
  // open markets never read 0% or 100%
  assert.strictEqual(pct(0.005), '<1%'); assert.strictEqual(pct(0.0004), '<1%'); assert.strictEqual(pct(0.995), '>99%'); assert.strictEqual(pct(0.01), '1%'); assert.strictEqual(pct(0.99), '99%');
  assert.strictEqual(pct(0), '0%'); assert.strictEqual(pct(1), '100%');
  assert.strictEqual(pct(null), '–'); assert.strictEqual(pct(undefined), '–'); assert.strictEqual(pct(NaN), '–');
  // the two sides of one market always add up to 100
  for (let i = 10; i <= 990; i++) {
    const p = i / 1000, a = parseFloat(pct(p)), b = parseFloat(pct(1 - p));
    assert.ok(Math.abs(a + b - 100) < 1e-9, `${p}: ${pct(p)} + ${pct(1 - p)}`);
  }
});

test('SH-02: change arrows round the same way up and down, and under a point is no move', async () => {
  const { chgRound } = await core;
  assert.strictEqual(chgRound(0.005), 0); assert.strictEqual(chgRound(-0.005), 0);        // half a cent is not "up 1"
  assert.strictEqual(chgRound(0.055), 6); assert.strictEqual(chgRound(-0.055), -6);       // was "down 5" and "up 6"
  assert.strictEqual(chgRound(0.01), 1); assert.strictEqual(chgRound(-0.01), -1); assert.strictEqual(chgRound(0.015), 2); assert.strictEqual(chgRound(-0.015), -2);
  assert.strictEqual(chgRound(0.29 - 0.28), 1);                                           // float noise
  assert.strictEqual(chgRound(0), 0); assert.strictEqual(chgRound(null), null); assert.strictEqual(chgRound(undefined), null);
});

test('SH-03: a market number is "delayed" past its threshold, and only then', async () => {
  const { isDelayed, delayedH } = await core;
  const now = 1e12;
  assert.strictEqual(isDelayed(now - 10000, now, 'kalshi', true), false); assert.strictEqual(isDelayed(now - 40000, now, 'kalshi', true), true);
  assert.strictEqual(isDelayed(now - 40000, now, 'kalshi', false), false); assert.strictEqual(isDelayed(now - 130000, now, 'kalshi', false), true);
  assert.strictEqual(isDelayed(now - 60000, now, 'pm', true), false); assert.strictEqual(isDelayed(now - 200000, now, 'pm', true), true);
  assert.strictEqual(isDelayed(now - 240000, now, 'lines', false), false);                // a pre-game ladder read 4 minutes ago is on schedule
  assert.strictEqual(isDelayed(now - 100000, now, 'lines', true), true);
  assert.strictEqual(isDelayed(null, now, 'kalshi', true), false); assert.strictEqual(isDelayed(undefined, now, 'pm', true), false);
  assert.ok(/delayed/.test(delayedH(true)) && !/\d/.test(delayedH(true).replace(/<[^>]*>/g, '')), 'no age in the tag');
  assert.strictEqual(delayedH(false), '');
});
