// Unit tests for the market vs ESPN rule (disagree.js) and the "who was closer" log (acclog.js). Run: node --test test/disagree.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const DIS = require('../disagree');
const ACC = require('../acclog');

const good = (mean, x = {}) => ({ mean, quality: 'good', tdOnly: false, mktShare: 0.8, ...x });
const gap = (mean, espn, x = {}, o = {}) => DIS.gap({ mkt: good(mean, x), espn, state: 'PRE', out: false, ...o });

test('gap: flagged only at 2 points AND 15% of ESPN, big at 4 points AND 25%', () => {
  assert.deepStrictEqual(gap(14.2, 10.1), { d: 4.1, pct: 0.41, flag: 'up', big: true, thin: false });
  const allen = gap(22.4, 19.3);
  assert.strictEqual(allen.flag, 'up'); assert.strictEqual(allen.big, false); assert.strictEqual(allen.d, 3.1);
  assert.strictEqual(gap(19.6, 22).flag, null, '2.4 points is 11% of 22: not flagged');
  assert.strictEqual(gap(8.4, 10).flag, null, '16% but only 1.6 points');
  assert.strictEqual(gap(8, 10).flag, 'down');
  assert.strictEqual(gap(26, 30).big, false, '4 points but 13%: not even flagged');
  assert.strictEqual(gap(26, 30).flag, null);
  assert.strictEqual(gap(15, 20).big, true);
});

test('test-quality A2-A4: gap and swap thresholds at their boundaries', () => {
  // the 2-point and 15% rules at exactly the line (ESPN 10: 15% is 1.5, so the 2 points decide; ESPN 20: 15% is 3)
  assert.strictEqual(gap(12, 10).flag, 'up'); assert.strictEqual(gap(11.9, 10).flag, null);
  assert.strictEqual(gap(23, 20).flag, 'up'); assert.strictEqual(gap(22.9, 20).flag, null);
  // big: 4 points and 25%; a 4.5-point gap that is 20% of ESPN is flagged but not big (A4)
  assert.deepStrictEqual([gap(27, 22.5).flag, gap(27, 22.5).big], ['up', false]);
  assert.strictEqual(gap(20, 16).big, true); assert.strictEqual(gap(19.9, 16).big, false);
  assert.strictEqual(gap(25, 20).big, true, '5 points and exactly 25%');
  // A2: a market pricing exactly half of the points is trusted; just under half is not
  assert.strictEqual(gap(14, 10, { mktShare: 0.5 }).flag, 'up'); assert.strictEqual(gap(14, 10, { mktShare: 0.49 }).flag, null);
  // A3: the market's swap advice needs a 2-point lead; 1.8 gives nothing
  const st = pl(1, 'S. One', 2, 10, 10), b18 = pl(2, 'B. Two', 20, 11.8, 10), b20 = pl(3, 'B. Three', 20, 12, 10);
  assert.deepStrictEqual(DIS.swaps({ starters: [st], bench: [b18], canPlay }), []);
  assert.strictEqual(DIS.swaps({ starters: [st], bench: [b20], canPlay }).length, 1);
});

test('gap: a thin, touchdown-only or mostly-ESPN market number is never flagged', () => {
  for (const x of [{ quality: 'thin' }, { tdOnly: true }, { mktShare: 0.3 }]) {
    const r = gap(17.4, 11.8, x);
    assert.strictEqual(r.flag, null); assert.strictEqual(r.big, false); assert.strictEqual(r.thin, true); assert.strictEqual(r.d, 5.6);
  }
  assert.strictEqual(gap(17.4, 11.8, { mktShare: undefined }).flag, 'up', 'no share reported (older projection): quality decides');
});

test('gap: nothing to compare after kickoff, for a player who is out, or without both numbers', () => {
  assert.strictEqual(gap(14, 10, {}, { state: 'LIVE' }), null);
  assert.strictEqual(gap(14, 10, {}, { state: 'FINAL' }), null);
  assert.strictEqual(gap(14, 10, {}, { out: true }), null);
  assert.strictEqual(DIS.gap({ mkt: null, espn: 10, state: 'PRE' }), null);
  assert.strictEqual(gap(14, null), null);
  assert.strictEqual(gap(NaN, 10), null);
  const zero = gap(3, 0);
  assert.strictEqual(zero.pct, null); assert.strictEqual(zero.flag, 'up', 'ESPN projects 0: the point rule alone decides');
});

test('why: the priced stat that moves most in the direction of the gap', () => {
  const det = { stats: [
    { label: 'Rush yds', kind: 'cont', exp: 62.4, espnN: 41.2, pts: 6.2, espn: 4.1 },
    { label: 'TD', kind: 'count', exp: 0.61, espnN: 0.42, pts: 3.7, espn: 2.5 },
    { label: 'Catches', kind: 'count', exp: 1.2, espnN: 2.4, pts: 1.2, espn: 2.4 } ] };
  const r = gap(14.2, 10.1, { det });
  assert.deepStrictEqual(r.why, { label: 'Rush yds', kind: 'cont', mkt: 62, espn: 41, pts: 2.1 });
  assert.deepStrictEqual(gap(8, 10.1, { det }).why, { label: 'Catches', kind: 'count', mkt: 1.2, espn: 2.4, pts: -1.2 });
  assert.strictEqual(gap(14.2, 10.1, { det: { stats: [{ label: 'TD', kind: 'count', exp: 0.5, espnN: 0.45, pts: 3, espn: 2.7 }] } }).why, undefined, 'under half a point explains nothing');
  assert.strictEqual(gap(14.2, 10.1, { det: { stats: [{ label: 'TD', kind: 'count', exp: 0.5, espnN: null, pts: 3, espn: null }] } }).why, undefined, 'no ESPN per-stat detail');
});

const pl = (id, n, slot, mean, proj, x = {}) => ({ id, n, slot, slotName: slot === 23 ? 'FLEX' : 'RB', pid: 2, proj, out: false, g: { state: 'PRE' }, mkt: mean == null ? undefined : good(mean), ...x });
const canPlay = () => true;

test('swaps: the market prefers a bench player by 2+ where ESPN alone would not say so', () => {
  const starters = [pl(1, 'A. Starter', 2, 9.5, 10.4), pl(2, 'B. Starter', 23, 15, 14)];
  const bench = [pl(3, 'C. Bench', 20, 12.7, 10.8), pl(4, 'D. Bench', 20, 10, 9)];
  assert.deepStrictEqual(DIS.swaps({ starters, bench, canPlay }),
    [{ lvl: 'warn', kind: 'mktswap', n: 'C. Bench', pts: 12.7, over: 'A. Starter', overPts: 9.5, slot: 'RB', d: 3.2, espnD: 0.4 }]);
  // ESPN's own alert already covers a pair it leads by more than 1.5
  assert.deepStrictEqual(DIS.swaps({ starters, bench: [pl(3, 'C. Bench', 20, 12.7, 12.4)], canPlay }), []);
  assert.deepStrictEqual(DIS.swaps({ starters, bench, canPlay, espnSwaps: [{ n: 'C. Bench', over: 'A. Starter' }] }), []);
  // not eligible, kicked off, out, or a thin market number: no advice
  assert.deepStrictEqual(DIS.swaps({ starters, bench, canPlay: () => false }), []);
  assert.deepStrictEqual(DIS.swaps({ starters, bench: [pl(3, 'C. Bench', 20, 12.7, 10.8, { g: { state: 'LIVE' } })], canPlay }), []);
  assert.deepStrictEqual(DIS.swaps({ starters, bench: [pl(3, 'C. Bench', 20, 12.7, 10.8, { out: true })], canPlay }), []);
  assert.deepStrictEqual(DIS.swaps({ starters, bench: [pl(3, 'C. Bench', 20, 12.7, 10.8, { mkt: good(12.7, { quality: 'thin' }) })], canPlay }), []);
  assert.deepStrictEqual(DIS.swaps({ starters: [pl(1, 'A. Starter', 2, null, 10.4)], bench, canPlay }), []);
});

test('swaps: a bench player is advised once, for the weakest starter', () => {
  const starters = [pl(1, 'A. Starter', 2, 9.5, 10.4), pl(2, 'B. Starter', 2, 8, 10.5)];
  const r = DIS.swaps({ starters, bench: [pl(3, 'C. Bench', 20, 12.7, 10.8)], canPlay });
  assert.strictEqual(r.length, 1); assert.strictEqual(r[0].over, 'B. Starter'); assert.strictEqual(r[0].d, 4.7);
});

test('swapView: the market lead for a swap ESPN suggests, only with two flag-grade numbers', () => {
  assert.strictEqual(DIS.swapView(pl(3, 'C', 20, 9, 12), pl(1, 'A', 2, 11.5, 10)), -2.5);
  assert.strictEqual(DIS.swapView(pl(3, 'C', 20, null, 12), pl(1, 'A', 2, 11.5, 10)), null);
  assert.strictEqual(DIS.swapView(undefined, pl(1, 'A', 2, 11.5, 10)), null);
});

// ---------- acclog ----------
const CTX = { season: 2026, leagueId: 77, week: 14 };
const H = 3600000, T0 = 1e12;
const rd = (id, state, x = {}) => ({ id, n: 'P' + id, pos: 'RB', state, act: 0, mkt: 14.2, espn: 10.12, dis: { d: 4.1, flag: 'up', big: true, thin: false }, kt: T0 + 2 * H, ...x });

test('acclog: keeps the last reading before kickoff, freezes it during the game, settles it at the final', () => {
  const s = ACC.empty();
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'PRE')], T0), true);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'PRE')], T0 + 1000), false, 'same reading: nothing to save');
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'PRE', { mkt: 15, dis: { d: 4.9, flag: 'up', big: true, thin: false } })], T0 + H), true);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'LIVE', { mkt: 22, act: 9, dis: null })], T0 + 3 * H), false, 'in progress: the reading is frozen');
  assert.strictEqual(s.pending['2026-77-w14-1'].mkt, 15);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'FINAL', { act: 17.34, dis: null })], T0 + 6 * H), true);
  assert.deepStrictEqual(s.pending, {});
  assert.deepStrictEqual(s.done, [{ k: '2026-77-w14-1', s: 2026, l: 77, w: 14, id: 1, n: 'P1', pos: 'RB', mkt: 15, espn: 10.1, d: 4.9, flag: 'up', big: true, thin: false, t: T0 + H, kt: T0 + 2 * H, act: 17.3, ft: T0 + 6 * H }]);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'FINAL', { act: 17.34, dis: null })], T0 + 7 * H), false, 'settled once');
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'PRE')], T0 + 8 * H), false, 'a settled game is not reopened');
});

test('acclog: a game first seen after kickoff is not logged; an unsettled reading expires; no league, no log', () => {
  const s = ACC.empty();
  assert.strictEqual(ACC.track(s, CTX, [rd(2, 'LIVE', { dis: null }), rd(3, 'FINAL', { act: 12, dis: null }), rd(4, 'PRE', { dis: null }), rd(5, 'PRE', { mkt: undefined })], T0), false);
  assert.deepStrictEqual(s, ACC.empty());
  ACC.track(s, CTX, [rd(6, 'PRE')], T0);
  assert.strictEqual(ACC.track(s, { ...CTX, week: 15 }, [], T0 + 11 * 24 * H), true);
  assert.deepStrictEqual(s.pending, {});
  assert.strictEqual(ACC.track(s, { season: 2026, leagueId: null, week: 14 }, [rd(7, 'PRE')], T0), false);
});

test('acclog score: who was closer, flagged subset, thin and stale readings left out, one league and season', () => {
  const done = [
    { k: 'a', s: 2026, l: 77, w: 14, mkt: 14, espn: 10, flag: 'up', thin: false, t: T0, kt: T0 + H, act: 16 },      // market closer (2 vs 6)
    { k: 'b', s: 2026, l: 77, w: 14, mkt: 8, espn: 10, flag: null, thin: false, t: T0, kt: T0 + H, act: 11 },       // ESPN closer (3 vs 1)
    { k: 'c', s: 2026, l: 77, w: 15, mkt: 9, espn: 11, flag: 'down', thin: false, t: T0, act: 10 },                 // tie (1 vs 1), no kickoff time known
    { k: 'd', s: 2026, l: 77, w: 15, mkt: 20, espn: 10, flag: null, thin: true, t: T0, kt: T0 + H, act: 20 },       // thin: out
    { k: 'e', s: 2026, l: 77, w: 15, mkt: 20, espn: 10, flag: 'up', thin: false, t: T0, kt: T0 + 30 * H, act: 20 }, // read 30 h before kickoff: out
    { k: 'f', s: 2026, l: 78, w: 15, mkt: 20, espn: 10, flag: 'up', thin: false, t: T0, kt: T0 + H, act: 20 },      // another league
    { k: 'g', s: 2025, l: 77, w: 15, mkt: 20, espn: 10, flag: 'up', thin: false, t: T0, kt: T0 + H, act: 20 },      // another season
  ];
  assert.deepStrictEqual(ACC.score({ done }, CTX), { n: 3, mkt: 1, espn: 1, tie: 1, maeMkt: 2, maeEspn: 2.7, weeks: 2, call: null, flagged: { n: 2, mkt: 1, espn: 0, tie: 1, call: null } });
  assert.deepStrictEqual(ACC.score(ACC.empty(), CTX), { n: 0, mkt: 0, espn: 0, tie: 0, maeMkt: null, maeEspn: null, weeks: 0, call: null, flagged: { n: 0, mkt: 0, espn: 0, tie: 0, call: null } });
});

test('AM-01: the scorecard names a side only past a two-sided sign test at p < 0.05 and three logged weeks', () => {
  // the audit's numbers: 58 v 45 and 8 v 6 are no result
  assert.ok(Math.abs(ACC.signP(58, 45) - 0.237) < 0.001); assert.ok(Math.abs(ACC.signP(8, 6) - 0.791) < 0.001);
  assert.strictEqual(ACC.signP(0, 0), 1); assert.strictEqual(ACC.signP(5, 5), 1);
  assert.ok(ACC.signP(15, 5) < 0.05 && ACC.signP(14, 6) > 0.05, 'the boundary: 15 v 5 (p 0.041) calls, 14 v 6 (p 0.115) does not');
  assert.ok(ACC.signP(2600, 2400) < 0.01 && ACC.signP(2510, 2490) > 0.5, 'large samples do not underflow');
  const row = (i, w, win, flag = null) => ({ k: 'r' + i, s: 2026, l: 77, w, mkt: win ? 11 : 14, espn: win ? 14 : 11, flag, thin: false, t: T0, kt: T0 + H, act: 10 });
  const mk = (weeks, a, b, flagA = 0) => { const d = []; let i = 0; for (let j = 0; j < a; j++) d.push(row(i++, 14 + (j % weeks), true, j < flagA ? 'up' : null)); for (let j = 0; j < b; j++) d.push(row(i++, 14 + (j % weeks), false)); return { done: d }; };
  assert.strictEqual(ACC.score(mk(3, 15, 5), CTX).call, 'mkt');
  assert.strictEqual(ACC.score(mk(3, 5, 15), CTX).call, 'espn');
  assert.strictEqual(ACC.score(mk(3, 14, 6), CTX).call, null, 'not significant');
  assert.strictEqual(ACC.score(mk(2, 40, 5), CTX).call, null, 'significant, but two weeks are mostly one slate: too early');
  const f = ACC.score(mk(3, 15, 5, 10), CTX).flagged;
  assert.deepStrictEqual(f, { n: 10, mkt: 10, espn: 0, tie: 0, call: 'mkt' });
});

test('AM-02: a reading with no kickoff time that settled over 28 hours after it was read is stale', () => {
  const r = (k, ft) => ({ k, s: 2026, l: 77, w: 14, mkt: 14, espn: 10, flag: 'up', thin: false, t: T0, ft, act: 16 });
  assert.strictEqual(ACC.score({ done: [r('a', T0 + 27 * H), r('b', T0 + 29 * H)] }, CTX).n, 1);
});

test('AM-03: a player ruled out before kickoff loses his reading; one ruled out after it is untouched', () => {
  const s = ACC.empty();
  ACC.track(s, CTX, [rd(1, 'PRE'), rd(2, 'PRE')], T0);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'PRE', { out: true, dis: null })], T0 + H), true);
  assert.strictEqual(s.pending['2026-77-w14-1'], undefined);
  assert.strictEqual(ACC.track(s, CTX, [rd(1, 'FINAL', { act: 0, dis: null })], T0 + 6 * H), false, 'nothing to settle at 0');
  ACC.track(s, CTX, [rd(2, 'LIVE', { out: true, dis: null })], T0 + 3 * H);
  assert.ok(s.pending['2026-77-w14-2'], 'in progress: the reading is frozen whatever the status says');
});

test('AM-05: a second entry for the same player without numbers never undoes the reading; the FINAL one settles it', () => {
  const s = ACC.empty();
  ACC.track(s, CTX, [rd(1, 'PRE'), rd(1, 'PRE', { mkt: undefined, dis: null })], T0);
  assert.ok(s.pending['2026-77-w14-1']);
  ACC.track(s, CTX, [rd(1, 'FINAL', { act: 12, dis: null }), rd(1, 'FINAL', { act: 12, dis: null })], T0 + 6 * H);
  assert.strictEqual(s.done.length, 1);
});

test('acclog clean: a damaged file loads as what is usable', () => {
  assert.deepStrictEqual(ACC.clean(null), ACC.empty());
  assert.deepStrictEqual(ACC.clean('x'), ACC.empty());
  const ok = { k: 'a', mkt: 1, espn: 2, t: 3 };
  const s = ACC.clean({ pending: { a: ok, b: { k: 'zz', mkt: 1, espn: 2, t: 3 }, c: null, d: { k: 'd', mkt: 'x', espn: 2, t: 3 } }, done: [{ ...ok, act: 4 }, ok, 7, null] });
  assert.deepStrictEqual(s, { v: 1, pending: { a: ok }, done: [{ ...ok, act: 4 }] });
});

test('simSides: only a trusted market number for a starter who has not kicked off replaces ESPN in the simulation', () => {
  const P = (id, state, live, extra = {}) => ({ id, pos: 'WR', g: { state }, live, ...extra });
  const mkt = { 1: { mean: 20, quality: 'good', mktShare: 0.8 }, 2: { mean: 30, quality: 'thin', mktShare: 0.8 }, 3: { mean: 30, quality: 'good', mktShare: 0.2 },
    4: { mean: 30, quality: 'good', mktShare: 0.9 }, 5: { mean: 30, quality: 'good', mktShare: 0.9 }, 6: { mean: 30, quality: 'good', tdOnly: true }, 7: { mean: 30, quality: 'good' } };
  const h = { id: 1, live: 100, varr: 50, S: [P(1, 'PRE', 12), P(2, 'PRE', 10), P(3, 'PRE', 10), P(4, 'LIVE', 10), P(5, 'PRE', 0, { out: true }), P(6, 'PRE', 10), P(7, 'PRE', 10, { pos: 'D/ST' }), P(8, 'PRE', 10)] };
  const a = { id: 2, live: 90, varr: 40, S: [P(9, 'FINAL', 15)] };
  const ms = [{ h, a, wp: 0.6 }, { h: null, a: null }];
  const out = DIS.simSides(ms, p => mkt[p.id] || null);
  assert.strictEqual(out[0].h.live, 108);          // only player 1: 20 - 12
  assert.strictEqual(out[0].h.mktN, 1);
  assert.strictEqual(out[0].h.varr, 50);
  assert.strictEqual(out[0].a.live, 90);
  assert.strictEqual(out[0].a.mktN, 0);
  assert.strictEqual(h.live, 100);                 // the snapshot's own matchup objects are not changed
  assert.strictEqual(out[1].h, null);
});
