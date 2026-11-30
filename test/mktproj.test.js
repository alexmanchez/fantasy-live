'use strict';
const test = require('node:test');
const assert = require('node:assert');
const MP = require('../mktproj');

const L = (pairs, extra = {}) => pairs.map(([line, p]) => ({ line, last: p, status: 'active', ...extra }));
const W = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 1 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 25, points: 6 }] } });
const wr = [
  { ser: 'KXNFLRECYDS', ladder: L([['40+', 0.7], ['60+', 0.5], ['80+', 0.3], ['100+', 0.15]]) },
  { ser: 'KXNFLREC', ladder: L([['3+', 0.85], ['5+', 0.55], ['7+', 0.25]]) },
  { ser: 'KXNFLTD', ladder: L([['1+', 0.4], ['2+', 0.08]]) },
];

test('pre-game WR projection is sensible and ordered', () => {
  const r = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 });
  // ~6.3 rec yds pts + ~5 catches + ~2.9 TD pts
  assert.ok(r.mean > 12 && r.mean < 17, `mean ${r.mean}`);
  assert.ok(r.floor < r.mean && r.mean < r.ceil, JSON.stringify(r));
  assert.deepStrictEqual(r.cov, ['Rec yds', 'Catches', 'TD']);
});

test('deterministic for identical inputs', () => {
  assert.deepStrictEqual(MP.project(wr, { w: W, frac: 1 }), MP.project(wr, { w: W, frac: 1 }));
});

test('uncovered stats come from ESPN (actual + remaining projection)', () => {
  const base = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 });
  // ESPN projects 15 total, 13 of it from covered stats -> 2 pts of "other" (e.g. rushing)
  const pr = { st: {}, ap: { 42: 6, 53: 4, 43: 3 } };
  const r = MP.project(wr, { w: W, act: 0, proj: 15, frac: 1, pr });
  assert.ok(Math.abs(r.mean - base.mean - 2) < 0.15, `${r.mean} vs ${base.mean}`);
});

test('live: simulated stats never fall below what is already recorded', () => {
  const live = [{ ser: 'KXNFLRECYDS', ladder: [...L([['80+', 0.45], ['100+', 0.2]]), { line: '60+', status: 'finalized', result: 'yes' }] }];
  const r = MP.project(live, { w: W, act: 7.2, proj: 9, frac: 0.4, a: { st: { 42: 72 }, ap: { 42: 7.2 } }, pr: { st: {}, ap: { 42: 9 } } });
  assert.ok(r.floor >= 7.2 - 1e-9, `floor ${r.floor}`);
});

test('ladder is made monotone and duplicate rungs averaged', () => {
  const rs = MP._t.ladderFor(L([['1+', 0.4], ['2+', 0.5], ['2+', 0.3], ['3+', 0.1]]), 'count', 'KXNFLTD', 0);
  for (let i = 1; i < rs.length; i++) assert.ok(rs[i].p <= rs[i - 1].p);
});

test('anytime TD at 39% fits a Poisson mean near 0.5', () => {
  const d = MP._t.countDist([{ t: 1, p: 0.393 }], 0);
  let m = 0; const n = 20000; for (let i = 0; i < n; i++) m += d.q((i + 0.5) / n);
  assert.ok(Math.abs(m / n - 0.5) < 0.05, `mean ${m / n}`);
});

test('rung falls back to floor_strike and bid/ask mid', () => {
  assert.deepStrictEqual(MP._t.rung({ line: 'over', strike: 59.5, bid: 0.48, ask: 0.52, status: 'active' }, 'cont', 'KXNFLRECYDS'), { t: 60, p: 0.5, src: 'mid' });
  assert.strictEqual(MP._t.rung({ line: 'x', status: 'active' }, 'cont', 'KXNFLRECYDS'), null);
});

test('no usable ladder -> null', () => {
  assert.strictEqual(MP.project([{ ser: 'KXNFLRECYDS', ladder: [] }], { w: W }), null);
});

test('no per-stat ESPN projection -> does not add the whole ESPN projection on top', () => {
  const base = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 });
  const r = MP.project(wr, { w: W, act: 0, proj: 15, frac: 1 });
  assert.strictEqual(r.mean, base.mean);
});

test('breakdown: per-stat expectations add up to the projection', () => {
  const r = MP.project(wr, { w: W, act: 0, proj: 15, frac: 1, pr: { st: {}, ap: { 42: 6, 53: 4, 43: 3 } } });
  const sum = r.det.stats.reduce((a, s) => a + s.pts, 0) + r.det.rest.pts;
  assert.ok(Math.abs(sum - r.mean) < 0.3, `${sum} vs ${r.mean}`);
  assert.strictEqual(r.det.hist.bins.reduce((a, b) => a + b, 0), r.det.sims);
  // the fitted model should reproduce the market's ladder closely
  for (const s of r.det.stats) for (const g of s.rungs) assert.ok(Math.abs(g.model - g.fair) < 0.05, `${s.label} ${g.line} ${g.model} vs ${g.fair}`);
});

test('wide quote uses the midpoint, not a stale last trade', () => {
  const r = MP._t.rung({ line: '15+', bid: 0.26, ask: 0.40, last: 0.67, status: 'active' }, 'cont', 'KXNFLRECYDS');
  assert.strictEqual(r.src, 'mid (wide)');
  assert.ok(Math.abs(r.p - 0.33) < 1e-9);
});

test('Polymarket anytime-TD rung is averaged with Kalshi at the same line', () => {
  const td = [{ ser: 'KXNFLTD', ladder: [{ line: '1+', last: 0.40, status: 'active' }, { line: '1+', strike: 0.5, bid: 0.48, ask: 0.52, status: 'active', venue: 'Polymarket' }] }];
  const r = MP.project(td, { w: W });
  const g = r.det.stats[0].rungs;
  assert.deepStrictEqual(g.map(x => x.venue), ['Kalshi', 'Polymarket']);
  assert.ok(Math.abs(g[0].fair - 0.45) < 1e-9, `fair ${g[0].fair}`);
});
