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

test('RG-04: a win chance never reads 0% or 100% while the matchup is open; the percent rule otherwise', async () => {
  const { wpPct, wpW } = await core;
  assert.strictEqual(wpPct(0.996, false), '>99%'); assert.strictEqual(wpPct(0.004, false), '<1%');
  assert.strictEqual(wpPct(1, false), '>99%'); assert.strictEqual(wpPct(0, false), '<1%');   // ESPN's 1.0 with minutes to play
  assert.strictEqual(wpPct(1, true), '100%'); assert.strictEqual(wpPct(0, true), '0%');      // decided
  assert.strictEqual(wpPct(0.585, false), '58.5%'); assert.strictEqual(wpPct(0.72, false), '72%');
  assert.strictEqual(wpPct(null, false), '–'); assert.strictEqual(wpPct(NaN, false), '–');
  for (let i = 0; i <= 1000; i++) { const p = i / 1000, t = wpPct(p, false); assert.ok(t !== '0%' && t !== '100%', `${p}: ${t}`); }
  assert.strictEqual(wpW(0.5853), 58.5); assert.strictEqual(wpW(1.2), 100); assert.strictEqual(wpW(-0.1), 0); assert.strictEqual(wpW(null), 0);
});

test('RG-02 / DC-05 / AL-04: two totals and their margin: tied only to the cent, two decimals when one would print them alike, the margin as printed', async () => {
  const { scorePair } = await core;
  assert.deepStrictEqual(scorePair(76.94, 76.90), { a: '76.94', b: '76.90', m: '0.04', tie: false, lead: 1 });
  assert.deepStrictEqual(scorePair(102.30, 102.34), { a: '102.30', b: '102.34', m: '0.04', tie: false, lead: -1 });
  assert.deepStrictEqual(scorePair(100, 100), { a: '100.0', b: '100.0', m: '0.0', tie: true, lead: 0 });
  assert.deepStrictEqual(scorePair(100.001, 99.999), { a: '100.0', b: '100.0', m: '0.0', tie: true, lead: 0 });   // equal to the cent
  // the margin is the difference of the printed numbers (115.66 - 98.84 = 16.82 would have printed 16.8 beside 115.7 and 98.8)
  assert.deepStrictEqual(scorePair(115.66, 98.84), { a: '115.7', b: '98.8', m: '16.9', tie: false, lead: 1 });
  // across 20,000 random two-decimal pairs: never a tie that is not, never a margin that differs from the printed difference
  let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 20000; i++) {
    const a = Math.round(rnd() * 15000) / 100, b = i % 3 ? Math.round(rnd() * 15000) / 100 : Math.round((a + (rnd() - 0.5) * 0.2) * 100) / 100, r = scorePair(a, b);
    assert.strictEqual(r.tie, Math.round(a * 100) === Math.round(b * 100), `${a} ${b}`);
    if (!r.tie) assert.notStrictEqual(r.a, r.b, `${a} ${b} print alike`);
    assert.ok(Math.abs(Math.abs(Number(r.a) - Number(r.b)) - Number(r.m)) < 1e-9, `${a} ${b}: ${JSON.stringify(r)}`);
    assert.strictEqual(r.lead, Math.sign(Math.round(a * 100) - Math.round(b * 100)));
  }
  assert.deepStrictEqual(scorePair(null, undefined), { a: '0.0', b: '0.0', m: '0.0', tie: true, lead: 0 });
});
