'use strict';
const test = require('node:test');
const assert = require('node:assert');
const PH = require('../projhist');
const MP = require('../mktproj');
const M = require('../mktprice');

const mkt = (mean, a, m, e) => ({ mean, floor: mean - 4, ceil: mean + 5, parts: { a, m, e } });
const pl = (state, frac, o = {}) => ({ id: 7, pos: 'WR', act: o.act || 0, proj: 12, live: o.live == null ? 12 : o.live, g: { state, frac }, mkt: o.mkt });

test('point: the attribution of a market projection before kickoff and in play; a final game is its points; nothing without a projection', () => {
  const pre = PH.point(pl('PRE', 1, { mkt: mkt(13.1, 0, 11.4, 1.7) }), 1000);
  assert.deepStrictEqual(pre, { t: 1000, s: 0, f: 0, mean: 13.1, lo: 9.1, hi: 18.1, a: 0, m: 11.4, e: 1.7, x: 12 });
  const live = PH.point(pl('LIVE', 0.4, { act: 6.2, live: 11, mkt: mkt(12.4, 6.2, 5.6, 0.6) }), 2000);
  assert.strictEqual(live.s, 1); assert.strictEqual(live.f, 0.6); assert.strictEqual(live.x, 11);
  assert.ok(Math.abs(live.a + live.m + live.e - live.mean) < 0.051);
  assert.deepStrictEqual(PH.point(pl('FINAL', 0, { act: 15.5 }), 3000), { t: 3000, s: 2, f: 1, mean: 15.5, lo: 15.5, hi: 15.5, a: 15.5, m: 0, e: 0, x: 15.5 });
  assert.strictEqual(PH.point(pl('LIVE', 0.4), 2000), null);
  assert.strictEqual(PH.point(pl('BYE', 0, { mkt: mkt(1, 0, 1, 0) }), 2000), null);
});

test('push: one point per change, at most one every 20 s, a change of state at once, and nothing after the final point', () => {
  const h = [], p = (t, mean, s = 0) => ({ t, s, f: 0, mean, lo: mean, hi: mean, a: 0, m: mean, e: 0, x: 10 });
  assert.ok(PH.push(h, p(0, 10)));
  assert.ok(!PH.push(h, p(30000, 10)), 'same numbers');
  assert.ok(!PH.push(h, p(5000, 11)), 'too soon');
  assert.ok(PH.push(h, p(25000, 11)));
  assert.ok(PH.push(h, p(26000, 11.5, 1)), 'kickoff is kept at once');
  assert.ok(PH.push(h, p(27000, 14, 2)), 'final');
  assert.ok(!PH.push(h, p(90000, 15, 1)));
  assert.strictEqual(h.length, 4);
  assert.ok(!PH.push([], p(0, 14, 2)), 'a series never starts with a final point');
});

test('push: the series stays bounded', () => {
  const h = [];
  for (let i = 0; i < PH.MAX_PTS * 3; i++) PH.push(h, { t: i * 30000, s: 0, f: 0, mean: i % 7, lo: 0, hi: 9, a: 0, m: i % 7, e: 0, x: 1 });
  assert.ok(h.length <= PH.MAX_PTS);
  assert.strictEqual(h[h.length - 1].t, (PH.MAX_PTS * 3 - 1) * 30000);
});

test('tickers and grid: only the ladders the model prices, hourly before the last hour and every two minutes from there', () => {
  const items = [{ ser: 'KXNFLRECYDS', ladder: [{ ticker: 'A' }, { ticker: 'B' }, { ticker: null }] }, { ser: 'KXNFLFFPTS', ladder: [{ ticker: 'S' }] }, { ser: 'KXNFLPASSINT', ladder: [{ ticker: 'I' }] }];
  assert.deepStrictEqual(PH.tickers(items), ['A', 'B', 'I']);
  const H = 3600000, kick = 100 * H, g = PH.grid(kick - 5 * H, kick, kick + H);
  assert.deepStrictEqual(g.slice(0, 4), [95 * H, 96 * H, 97 * H, 98 * H]);
  assert.strictEqual(g[4], 99 * H); assert.strictEqual(g[5], 99 * H + 120000);
  assert.strictEqual(g[g.length - 1], 101 * H);
});

// a receiving-yards ladder whose prices drift up by 10 points of chance between two hours
const lad = [20, 40, 60, 80, 100].map(t => ({ line: t + '+', strike: t - 0.5, ticker: 'KXNFLRECYDS-26DEC20AAABBB-AAAX1-' + t }));
const px = { 20: 0.9, 40: 0.7, 60: 0.45, 80: 0.22, 100: 0.08 };
const candles = up => Object.fromEntries(lad.map(m => { const t = Number(m.line.slice(0, -1)), q = t0 => { const p = px[t] + (t0 ? up : 0); return [t0, p, p - 0.005, p + 0.005, 0, p, 'mid']; }; return [m.ticker, [q(0), q(3600000)]]; }));

test('rebuild: the ladder re-priced at each time from its candles; higher prices give a higher mean; the result is marked rebuilt', () => {
  const items = [{ ser: 'KXNFLRECYDS', ladder: lad }], opt = { w: MP.weightsFrom(null), pos: 'WR', proj: 11, pr: { st: { 42: 55, 53: 4 }, ap: { 42: 5.5, 53: 4 }, neg: 0 } };
  const v = PH.rebuild({ items, candles: candles(0.1), times: [1000, 3600000 + 1000], kick: 10 * 3600000, end: null, nowT: 2 * 3600000, opt });
  assert.strictEqual(v.length, 2);
  assert.ok(v.every(p => p.r === 1 && p.s === 0 && p.f === 0));
  assert.ok(v[1].mean > v[0].mean + 0.5, `${v[0].mean} -> ${v[1].mean}`);
  // the first point is what the live model says for the same prices
  const live = MP.project([{ ser: 'KXNFLRECYDS', ladder: lad.map(m => { const p = px[Number(m.line.slice(0, -1))]; return { ...m, bid: p - 0.005, ask: p + 0.005, status: 'active' }; }) }], { ...opt, act: 0, frac: 1 });
  assert.strictEqual(v[0].mean, live.mean);
  // a time before the first candle has no price and no point; in play the share played follows the wall clock
  assert.strictEqual(PH.rebuild({ items, candles: candles(0), times: [-5], kick: 10, opt }).length, 0);
  const g = PH.rebuild({ items, candles: candles(0), times: [3600000 + 60000], kick: 3600000, end: null, playedNow: 0.5, nowT: 3600000 + 120000, opt });
  assert.strictEqual(g[0].s, 1); assert.strictEqual(g[0].f, 0.25);
});

test('merge: rebuilt points fill the time before the first reading and holes of five minutes, never where the app has its own numbers', () => {
  const rec = [{ t: 100 * 60000, mean: 10 }, { t: 101 * 60000, mean: 11 }, { t: 120 * 60000, mean: 12 }];
  const reb = [50, 99.5, 100.5, 105, 110, 119.5, 130].map(m => ({ t: m * 60000, mean: 1, r: 1 }));
  const out = PH.merge(rec, reb).map(p => [p.t / 60000, p.r ? 'r' : 'a']);
  assert.deepStrictEqual(out, [[50, 'r'], [100, 'a'], [101, 'a'], [105, 'r'], [110, 'r'], [120, 'a'], [130, 'r']]);
  assert.deepStrictEqual(PH.merge([{ t: 1, s: 0, mean: 5 }, { t: 2, s: 2, mean: 9 }], [{ t: 9e9, mean: 1, r: 1 }]).length, 2, 'nothing after the final point');
  assert.deepStrictEqual(PH.merge([], reb).length, reb.length);
});

test('mktproj: parts add up to the mean, and the lite projection is the same mean without the simulation', () => {
  const items = [{ ser: 'KXNFLRECYDS', ladder: lad.map(m => { const p = px[Number(m.line.slice(0, -1))]; return { ...m, bid: p - 0.005, ask: p + 0.005, status: 'active' }; }) }];
  const opt = { w: MP.weightsFrom(null), pos: 'WR', act: 4.2, proj: 11, frac: 0.5, a: { st: { 42: 22, 53: 2 }, ap: { 42: 2.2, 53: 2 }, neg: 0 }, pr: { st: { 42: 55, 53: 4 }, ap: { 42: 5.5, 53: 4 }, neg: 0 } };
  const r = MP.project(items, opt), l = MP.projectLite(items, opt);
  assert.ok(Math.abs(r.parts.a + r.parts.m + r.parts.e - r.mean) < 0.051);
  assert.strictEqual(r.parts.a, 4.2);
  assert.strictEqual(r.parts.e, 2.8, 'ESPN: the unpriced 5.5 points (catches and the rest) x half the game');
  assert.strictEqual(l.mean, r.mean); assert.deepStrictEqual(l.parts, r.parts);
  assert.deepStrictEqual(r.det.venues, { k: 4, p: 0 }, 'the 20+ line is already reached');
});

test('mktproj: interceptions from their own ladder score below zero and leave ESPN\'s remainder', () => {
  const q = (t, p) => ({ line: t + '+', strike: t - 0.5, bid: p - 0.005, ask: p + 0.005, status: 'active' });
  const yds = [150, 200, 250, 300, 350].map((t, i) => q(t, [0.95, 0.8, 0.5, 0.2, 0.05][i]));
  const ints = [q(1, 0.5), q(2, 0.14), q(3, 0.03)];
  const opt = { w: MP.weightsFrom(null), pos: 'QB', act: 0, proj: 16, frac: 1, pr: { st: { 3: 245, 4: 1.5, 20: 0.9 }, ap: { 3: 9.8, 4: 6, 20: -1.8 }, neg: -1.8 } };
  const without = MP.project([{ ser: 'KXNFLPASSYDS', ladder: yds }], opt), withI = MP.project([{ ser: 'KXNFLPASSYDS', ladder: yds }, { ser: 'KXNFLPASSINT', ladder: ints }], opt);
  const st = withI.det.stats.find(s => s.key === 'passInt');
  assert.ok(st && st.unit === -2 && st.pts < 0, JSON.stringify(st));
  assert.ok(st.exp > 0.5 && st.exp < 0.9, 'about 0.7 interceptions for 50% / 14% / 3%: ' + st.exp);
  assert.ok(Math.abs((withI.mean - without.mean) - (st.pts + 1.8)) < 0.11, 'ESPN\'s -1.8 is replaced by the market\'s number');
  assert.ok(withI.det.rest.proj > without.det.rest.proj + 1.7);
  // one price point alone is not a ladder for interceptions
  assert.ok(!MP.project([{ ser: 'KXNFLPASSYDS', ladder: yds }, { ser: 'KXNFLPASSINT', ladder: [q(1, 0.5)] }], opt).det.stats.some(s => s.key === 'passInt'));
});

test('mktproj: a quote wider than 4c counts for less than a tight one at the same strike', () => {
  const tight = { line: '60+', strike: 59.5, bid: 0.495, ask: 0.505, status: 'active' }, loose = { line: '60+', strike: 59.5, bid: 0.56, ask: 0.64, status: 'active', venue: 'Polymarket' };
  const sc = MP._t.scan([tight, loose], 'cont', 'KXNFLRECYDS', 0);
  assert.ok(Math.abs(sc.rs[0].p - (0.5 + 0.6 * 0.5) / 1.5) < 1e-9, String(sc.rs[0].p));
  assert.strictEqual(sc.nInf, 1, 'two venues at one strike are one price point');
});

test('pmLinesFrom: tight over/under lines and 2+ touchdowns become rungs of the matching ladder', () => {
  const mk = (type, q, line, bid, ask, o = {}) => ({ sportsMarketType: type, question: q, line, bestBid: bid, bestAsk: ask, outcomes: '["Over", "Under"]', active: true, closed: false, acceptingOrders: true, ...o });
  const out = M.pmLinesFrom({ markets: [
    mk('rushing_yards', 'Some Back: Rushing Yards O/U 89.5', 89.5, 0.08, 0.12),
    mk('rushing_yards', 'Some Back: Rushing Yards O/U 59.5', 59.5, 0.3, 0.65),                      // too wide
    mk('receptions', 'Some Back: Receptions O/U 2.5', 2.5, 0.05, 0.1),
    mk('receptions', 'Some Back: Receptions O/U 3.5', 3.5, 0.05, 0.1, { closed: true }),
    mk('receptions', 'Some Back: Receptions O/U 4.5', 4.5, 0.05, 0.1, { outcomes: '["Under", "Over"]' }),   // the quote would be for Under
    mk('two_plus_touchdowns', 'Some Back: 2+ Touchdowns', undefined, 0.2, 0.26, { outcomes: '["Yes", "No"]' }),
    mk('longest_reception', 'Some Back: Longest Reception O/U 24.5', 24.5, 0.4, 0.45),
    mk('passing_yards', 'A Passer: Passing Yards O/U 250', 250, 0.4, 0.45),                          // a whole line could push: not read
  ] });
  assert.deepStrictEqual(Object.keys(out), [M.norm('Some Back')]);
  assert.deepStrictEqual(out[M.norm('Some Back')].map(r => [r.ser, r.line, r.strike]), [['KXNFLRSHYDS', '90+', 89.5], ['KXNFLREC', '3+', 2.5], ['KXNFLTD', '2+', 1.5]]);
  const r = M.pmTdRung(out[M.norm('Some Back')][0]);
  assert.strictEqual(r.venue, 'Polymarket'); assert.strictEqual(r.line, '90+'); assert.strictEqual(r.ticker, null); assert.ok(Math.abs(r.p - 0.1) < 1e-9);
  assert.deepStrictEqual(MP._t.rung(r, 'cont', 'KXNFLRSHYDS').t, 90);
});

test('chart helpers: the stack ends on the projection, the time axis breaks at kickoff, shares and biggest moves', async () => {
  const C = await import('../src/renderer/projchart.js');
  assert.deepStrictEqual(C.stack({ a: 6, m: 5, e: 1, mean: 12 }), { a: 6, m: 11, e: 12 });
  const neg = C.stack({ a: 6, m: 8, e: -2, mean: 12 });   // turnovers still to come: no area below, the markets' part ends on the projection
  assert.deepStrictEqual(neg, { a: 6, m: 12, e: 12 });
  assert.deepStrictEqual(C.stack({ a: 15.5, m: 0, e: 0, mean: 15.5 }), { a: 15.5, m: 15.5, e: 15.5 });
  const x = C.xScale(0, 200, 100, 0.3);
  assert.strictEqual(x(0), 0); assert.strictEqual(x(100), 0.3); assert.ok(Math.abs(x(150) - 0.65) < 1e-9); assert.strictEqual(x(200), 1);
  assert.strictEqual(C.xScale(0, 200, null)(50), 0.25);
  assert.deepStrictEqual(C.shares({ a: 17, m: 9.4, e: 0.6 }).map(s => s.pct), [63, 35, 2]);
  assert.deepStrictEqual(C.shares({ a: 0, m: 10, e: -2 }).map(s => [s.k, s.pct]), [['a', 0], ['m', 83], ['e', 17]]);
  const P = (t, mean, a, o = {}) => ({ t, s: 1, f: 0.5, mean, a, m: mean - a, e: 0, ...o });
  const mv = C.moves([P(1, 10, 2), P(2, 16.4, 8), P(3, 16.6, 8), P(4, 15.2, 8), { t: 5, s: 1, mean: 40, r: 1 }, P(6, 15.3, 8), P(7, 15, 8, { s: 2 })]);
  assert.deepStrictEqual(mv.map(m => [m.t, m.d, m.why]), [[4, -1.4, 'prices'], [2, 6.4, 'scored']], 'small moves, rebuilt points and the final point are not moves');
  assert.strictEqual(C.thin(Array.from({ length: 1000 }, (_, i) => ({ t: i, s: i < 500 ? 0 : 1 })), 100).length <= 102, true);
  const lp = C.livePoint({ g: { state: 'LIVE', frac: 0.4 }, live: 11, proj: 12, mkt: { mean: 12.4, floor: 8, ceil: 17, parts: { a: 6.2, m: 5.6, e: 0.6 } } }, 5);
  assert.strictEqual(lp.s, 1); assert.strictEqual(lp.x, 11); assert.ok(Math.abs(lp.f - 0.6) < 1e-9);
  assert.strictEqual(C.livePoint({ g: { state: 'FINAL' }, mkt: null }, 5), null);
});
