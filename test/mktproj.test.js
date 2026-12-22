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

// ---------- market-correctness package ----------
const tdHit = { line: '1+', status: 'active', hit: true, last: 1 };

test('AN-01: a single TD rung that has hit (ESPN lagging) no longer explodes to 16 TDs / 100 points', () => {
  const opt = { w: W, act: 0, proj: 12, frac: 0.5, a: { st: {}, ap: {} }, pr: { st: {}, ap: { 43: 3 } } };
  assert.strictEqual(MP.project([{ ser: 'KXNFLTD', ladder: [tdHit] }], opt), null);
  assert.strictEqual(MP.project([{ ser: 'KXNFLTD', ladder: [tdHit, { line: '2+', status: 'active', last: 0.15 }] }], opt), null);   // one rung left: cannot set a mean
});

test('a hit TD rung beside a priced ladder: TD stays with ESPN, the lagging touchdown still scores', () => {
  const r = MP.project([...wr.slice(0, 2), { ser: 'KXNFLTD', ladder: [tdHit] }], { w: W, act: 0, proj: 0, frac: 1, a: { st: {}, ap: {} } });
  const td = r.coverage.find(c => c.key === 'td');
  assert.strictEqual(td.src, 'espn'); assert.ok(/hit/.test(td.reason));
  assert.strictEqual(r.det.rest.lag, 6);
  const base = MP.project(wr.slice(0, 2), { w: W, act: 0, proj: 0, frac: 1 });
  assert.ok(Math.abs(r.mean - base.mean - 6) < 0.15, `${r.mean} vs ${base.mean}`);
});

test('fewer than two informative rungs: no mean from the ladder, the stat is marked ESPN', () => {
  assert.strictEqual(MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['60+', 0.5]]) }], { w: W }), null);
  const r = MP.project([wr[0], { ser: 'KXNFLTD', ladder: L([['1+', 0.4]]) }], { w: W, frac: 1 });
  assert.deepStrictEqual(r.cov, ['Rec yds']);
  assert.deepStrictEqual(r.coverage.map(c => [c.key, c.src, c.n]), [['recYds', 'market', 4], ['td', 'espn', 1]]);
  // rungs priced 99.5% say nothing about the shape either
  assert.strictEqual(MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['20+', 0.995], ['60+', 0.5]]) }], { w: W }), null);
});

test('rungs without a price are dropped: bare ask, empty book, nothing', () => {
  const R = m => MP._t.rung({ line: '60+', status: 'active', ...m }, 'cont', 'KXNFLRECYDS');
  assert.strictEqual(R({ bid: 0, ask: 0.08 }), null);
  assert.strictEqual(R({ bid: 0, ask: 1 }), null);
  assert.strictEqual(R({ bid: 0.01, ask: 0.99 }), null);
  assert.strictEqual(R({}), null);
  assert.deepStrictEqual(R({ bid: 0, ask: 0.11, last: 0.21 }), { t: 60, p: 0.11, src: 'last' });   // last above the ask is clamped
});

test('wide quotes count for less than a tight quote at the same strike', () => {
  // TQ-06: the wide quote is 22c (0.40 / 0.62): wider than 10c, so it is down-weighted, but inside WIDE_MAX (30c), so it is still a
  // price. (A 40c quote, as this test used before, is no price at all and passed whatever the weight.)
  const rs = MP._t.ladderFor([{ line: '1+', bid: 0.6, ask: 0.62, status: 'active', venue: 'Kalshi' }, { line: '1+', bid: 0.40, ask: 0.62, status: 'active', venue: 'Polymarket' }], 'count', 'KXNFLTD', 0);
  const equal = (0.61 + 0.51) / 2, weighted = (0.61 + 0.4 * 0.51) / 1.4;
  assert.strictEqual(rs.length, 1); assert.ok(Math.abs(rs[0].w - 1.4) < 1e-9, `weight ${rs[0].w}: both quotes count, the wide one 0.4`);
  assert.ok(Math.abs(rs[0].p - weighted) < 1e-6, `${rs[0].p} should be the weighted ${weighted}, nearer the tight 0.61 than the plain average ${equal}`);
});

test('a hit rung raises the stat to at least its strike whatever ESPN says', () => {
  const lad = [{ line: '60+', status: 'active', hit: true, last: 1 }, ...L([['80+', 0.5], ['100+', 0.2], ['120+', 0.08]])];
  const r = MP.project([{ ser: 'KXNFLRECYDS', ladder: lad }], { w: W, act: 0, proj: 0, frac: 0.5, a: { st: { 42: 0 }, ap: { 42: 0 } } });
  const s = r.det.stats[0];
  assert.strictEqual(s.cur, 60); assert.ok(s.lo >= 60, `lo ${s.lo}`); assert.ok(r.floor >= 6 - 1e-9, `floor ${r.floor}`);
});

test('every per-stat expectation stays inside the physical bounds, whatever the ladder says', () => {
  let s = 99; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const SER = { passYds: 'KXNFLPASSYDS', passTd: 'KXNFLPASSTDS', rushYds: 'KXNFLRSHYDS', recYds: 'KXNFLRECYDS', rec: 'KXNFLREC', td: 'KXNFLTD' };
  for (let i = 0; i < 150; i++) {
    const items = Object.values(SER).map(ser => {
      const yds = ser.includes('YDS'), n = 2 + Math.floor(rnd() * 5), step = yds ? 10 + Math.floor(rnd() * 90) : 1 + Math.floor(rnd() * 2);
      const ps = Array.from({ length: n }, () => 0.02 + rnd() * 0.97).sort((a, b) => b - a);
      return { ser, ladder: ps.map((p, j) => ({ line: (j + 1) * step + '+', last: p, status: 'active' })) };
    });
    const r = MP.project(items, { w: W, frac: 1 });
    if (!r) continue;
    for (const st of r.det.stats) {
      const B = MP.BOUNDS[st.key];
      assert.ok(st.exp <= B.max, `${st.key} exp ${st.exp} > max ${B.max}`);
      assert.ok(st.exp - st.cur <= B.maxMean * 1.05 + 0.5, `${st.key} exp ${st.exp} cur ${st.cur} > maxMean ${B.maxMean}`);
    }
  }
});

test('an implausible fit (a ladder expecting far too many TDs) falls back to ESPN instead of exploding', () => {
  const lad = L([['1+', 0.98], ['2+', 0.96], ['3+', 0.94], ['4+', 0.9], ['5+', 0.85]]);
  const r = MP.project([wr[0], { ser: 'KXNFLTD', ladder: lad }], { w: W, frac: 1 });
  const td = r.coverage.find(c => c.key === 'td');
  assert.strictEqual(td.src, 'espn'); assert.ok(/implausible/.test(td.reason));
  assert.ok(r.mean < 30, `mean ${r.mean}`);
});

test('result reports coverage, quality and honest percentile names', () => {
  const r = MP.project(wr, { w: W, frac: 1 });
  assert.strictEqual(r.p10, r.floor); assert.strictEqual(r.p90, r.ceil);
  assert.deepStrictEqual(r.coverage.map(c => c.src), ['market', 'market', 'market']);
  assert.strictEqual(r.quality, 'good');
  const thin = MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['40+', 0.7], ['60+', 0.5]]) }], { w: W, frac: 1 });
  assert.strictEqual(thin.quality, 'thin');
  assert.strictEqual(thin.det.stats[0].src, 'market'); assert.strictEqual(thin.det.stats[0].n, 2);
});

test('mostly wide quotes make the projection thin', () => {
  const wide = [['40+', 0.55, 0.8], ['60+', 0.4, 0.65], ['80+', 0.25, 0.5], ['100+', 0.1, 0.35]].map(([line, bid, ask]) => ({ line, bid, ask, status: 'active' }));
  assert.strictEqual(MP.project([{ ser: 'KXNFLRECYDS', ladder: wide }], { w: W, frac: 1 }).quality, 'thin');
});

test('Kalshi fantasy-points items (Sleeper scoring) never reach the engine', () => {
  assert.strictEqual(MP.project([{ ser: 'KXNFLFFPTS', scoring: 'sleeper-ppr', ladder: L([['Over 10.9', 0.6], ['Over 15.9', 0.3]]) }], { w: W, frac: 1 }), null);
});

test('scoring: a present scoringItems list is the truth; a missing item scores 0', () => {
  const w = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 42, points: 0.1 }, { statId: 43, points: 6 }] } });
  assert.strictEqual(w[53], 0); assert.strictEqual(w[42], 0.1); assert.strictEqual(w[3], 0);
  assert.deepStrictEqual(MP.weightsFrom(null), MP.weightsFrom({ scoringSettings: { scoringItems: [] } }));
  assert.strictEqual(MP.weightsFrom(null)[53], 1);   // no settings at all: ESPN PPR defaults
});

test('scoring: per-slot pointsOverrides are applied to the right players', () => {
  const w = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 1, pointsOverrides: { 6: 1.5 } }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }] } });
  assert.strictEqual(MP.weightsFor(w, 6, 'TE')[53], 1.5);
  assert.strictEqual(MP.weightsFor(w, 4, 'WR')[53], 1);
  assert.strictEqual(MP.weightsFor(w, 20, 'TE')[53], 1.5);   // bench: the player's own position slot
  // CO-06: a TE in FLEX keeps the TE premium (FLEX has no override of its own); a WR in FLEX does not get it
  assert.strictEqual(MP.weightsFor(w, 23, 'TE')[53], 1.5);
  assert.strictEqual(MP.weightsFor(w, 23, 'WR')[53], 1);
  // a QB-only passing-TD override follows the QB into a superflex (OP, 7) slot
  const q = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 4, points: 4, pointsOverrides: { 0: 6 } }] } });
  assert.strictEqual(MP.weightsFor(q, 7, 'QB')[4], 6); assert.strictEqual(MP.weightsFor(q, 0, 'QB')[4], 6); assert.strictEqual(MP.weightsFor(q, 7, 'RB')[4], 4);
  const lad = [{ ser: 'KXNFLREC', ladder: L([['3+', 0.85], ['5+', 0.55], ['7+', 0.25]]) }];
  const te = MP.project(lad, { w, slot: 6, pos: 'TE', frac: 1 }), wrp = MP.project(lad, { w, slot: 4, pos: 'WR', frac: 1 });
  assert.ok(Math.abs(te.mean - wrp.mean * 1.5) < 0.2, `${te.mean} vs ${wrp.mean}`);
  assert.ok(JSON.stringify(w).includes('"_o"'));   // part of the memo key, so a rules change recomputes
});

// ---------- Round 2 engine rules ----------
const Q = (line, p, extra = {}) => ({ line, bid: Math.max(0, p - 0.01), ask: Math.min(1, p + 0.01), status: 'active', ...extra });
const PM = (line, p) => Q(line, p, { venue: 'Polymarket' });
const full = (items, opt = {}) => MP.projectFull(items, { w: W, frac: 1, ...opt });

test('SH2-04/AN2-01: two venues at one strike are one strike, their prices averaged', () => {
  const two = full([{ ser: 'KXNFLRECYDS', ladder: [Q('60+', 0.5), PM('60+', 0.52)] }]);
  assert.strictEqual(two.r, null, 'one strike (two venues) cannot fit a distribution');
  assert.deepStrictEqual(two.skip.map(s => [s.label, s.reason]), [['Rec yds', 'only one price point']]);
  const ok = full([{ ser: 'KXNFLRECYDS', ladder: [Q('40+', 0.8), Q('60+', 0.5), PM('60+', 0.52), Q('80+', 0.25)] }]);
  assert.strictEqual(ok.r.coverage[0].n, 3, 'three distinct strikes');
});

test('SH2-04: a count stat with one tight "1+" rung identifies a Poisson mean (n 1, thin); a wide one or a "2+" alone does not', () => {
  const one = full([{ ser: 'KXNFLTD', ladder: [Q('1+', 0.4)] }]);
  assert.ok(one.r); assert.strictEqual(one.r.quality, 'thin'); assert.strictEqual(one.r.coverage[0].n, 1); assert.strictEqual(one.r.coverage[0].src, 'market');
  const kp = full([{ ser: 'KXNFLTD', ladder: [Q('1+', 0.4), PM('1+', 0.42)] }]);
  assert.strictEqual(kp.r.coverage[0].n, 1, 'Kalshi + Polymarket at 1+ is still one strike');
  assert.strictEqual(full([{ ser: 'KXNFLTD', ladder: [{ line: '1+', bid: 0.3, ask: 0.55, status: 'active' }] }]).r, null, 'a wide quote is not tight');
  assert.strictEqual(full([{ ser: 'KXNFLTD', ladder: [Q('2+', 0.2)] }]).r, null);
  assert.strictEqual(full([{ ser: 'KXNFLRECYDS', ladder: [Q('60+', 0.5)] }]).r, null, 'yards need two strikes');
  assert.strictEqual(full([{ ser: 'KXNFLTD', ladder: [Q('1+', 0.93)] }]).r, null, 'a 1+ near-certainty gives a Poisson mean that over-promises');
});

test('AN2-02: a ladder that does not bracket the bulk is thin and the left tail is not a straight line to zero', () => {
  const norm = (mu, sd, ts) => ts.map(t => { const z = (t - 0.5 - mu) / sd; return Q(t + '+', +(1 - 0.5 * (1 + Math.sign(z) * (1 - Math.exp(-0.717 * Math.abs(z) - 0.416 * z * z)))).toFixed(3)); });
  const w = MP.weightsFrom(null);
  const qb = full([{ ser: 'KXNFLPASSYDS', ladder: norm(260, 65, [250, 275, 300]) }], { w }).r;
  assert.strictEqual(qb.quality, 'thin');
  assert.ok(qb.p10 > 6 && qb.p10 < 8, 'P10 near the true 7.0 points (was 2.2): ' + qb.p10);
  assert.ok(qb.mean > 10 && qb.mean < 11, 'mean near the true 10.4: ' + qb.mean);
  const wide = full([{ ser: 'KXNFLPASSYDS', ladder: norm(260, 65, [150, 200, 250, 300, 350]) }], { w }).r;
  assert.strictEqual(wide.quality, 'good', 'a ladder that spans the bulk stays good');
  const deep = full([{ ser: 'KXNFLRECYDS', ladder: [Q('100+', 0.12), Q('120+', 0.06), Q('140+', 0.03)] }]).r;
  assert.strictEqual(deep.quality, 'thin', 'a ladder entirely in the upper tail');
});

test('SH2-06: mktSkip says why a priced stat was not used, even with no projection at all', () => {
  const lone = full([{ ser: 'KXNFLRECYDS', ladder: [Q('60+', 0.5)] }]);
  assert.strictEqual(lone.r, null); assert.deepStrictEqual(lone.skip, [{ label: 'Rec yds', line: '60+', p: 0.5, reason: 'only one price point' }]);
  const wide = full([{ ser: 'KXNFLRECYDS', ladder: [{ line: '60+', bid: 0.1, ask: 0.8, status: 'active' }, { line: '80+', bid: 0.05, ask: 0.7, status: 'active' }] }]);
  assert.strictEqual(wide.r, null); assert.strictEqual(wide.skip[0].reason, 'quote too wide'); assert.strictEqual(wide.skip[0].p, null);
  const mixed = full([{ ser: 'KXNFLRECYDS', ladder: [Q('40+', 0.8), Q('60+', 0.5), Q('80+', 0.25)] }, { ser: 'KXNFLREC', ladder: [Q('5+', 0.5)] }]);
  assert.ok(mixed.r && mixed.skip.length === 1 && mixed.skip[0].label === 'Catches', 'present next to a fitted stat');
  assert.deepStrictEqual(full([{ ser: 'KXNFLRECYDS', ladder: [Q('40+', 0.8), Q('60+', 0.5), Q('80+', 0.25)] }]).skip, []);
});

// ---- December 2026 audit ----
const WQ = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 3, points: 0.04 }, { statId: 4, points: 4 }, { statId: 20, points: -2 }, { statId: 72, points: -2 }, { statId: 24, points: 0.1 }, { statId: 25, points: 6 }] } });
const qb = [
  { ser: 'KXNFLPASSYDS', ladder: L([['200+', 0.8], ['225+', 0.62], ['250+', 0.45], ['275+', 0.28], ['300+', 0.15]]) },
  { ser: 'KXNFLPASSTDS', ladder: L([['1+', 0.85], ['2+', 0.55], ['3+', 0.22]]) },
];
test('AN-01/FT-01: a quarterback keeps ESPN\'s projected interception and fumble points (negative remainder), pre-game', () => {
  // ESPN: 240 yds (9.6) + 1.6 TD (6.4) + 12 rush yds (1.2) - 0.8 INT (-1.6) - 0.3 fumbles (-0.6) = 15.0
  const raw = { stats: { 3: 240, 4: 1.6, 20: 0.8, 24: 12, 72: 0.3 }, appliedStats: { 3: 9.6, 4: 6.4, 20: -1.6, 24: 1.2, 72: -0.6 } };
  const pr = MP.pickStats(raw);
  assert.strictEqual(Math.round(pr.neg * 10) / 10, -2.2);
  const none = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 0, frac: 1 });
  const r = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 15, frac: 1, pr });
  assert.strictEqual(r.det.rest.proj, -1, 'rush 1.2 - INT 1.6 - fumbles 0.6');
  assert.ok(Math.abs(r.mean - (none.mean - 1)) < 0.11, `${r.mean} vs ${none.mean}`);
});
test('AN-01: live, the points already lost to interceptions stay lost', () => {
  // 100 pass yds (4.0) and 2 INT (-4.0): actual 0.0; ESPN's projection as above, 60% of the game left
  const a = MP.pickStats({ stats: { 3: 100, 20: 2 }, appliedStats: { 3: 4, 20: -4 } });
  const pr = MP.pickStats({ stats: { 3: 240, 4: 1.6, 20: 0.8 }, appliedStats: { 3: 9.6, 4: 6.4, 20: -1.6 } });
  const r = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 14.4, frac: 0.6, a, pr });
  assert.strictEqual(r.det.rest.act, -4);
  assert.strictEqual(r.det.rest.proj, -1.6);
  const clean = MP.project(qb, { w: WQ, pos: 'QB', act: 4, proj: 16, frac: 0.6, a: MP.pickStats({ stats: { 3: 100 }, appliedStats: { 3: 4 } }), pr: MP.pickStats({ stats: { 3: 240, 4: 1.6 }, appliedStats: { 3: 9.6, 4: 6.4 } }) });
  assert.ok(Math.abs((clean.mean - r.mean) - (4 + 1.6 * 0.6)) < 0.11, `${clean.mean} vs ${r.mean}`);
});
test('AN-01: the remainder can not go below the negative-scoring stats themselves (ESPN total out of step with its detail)', () => {
  const pr = MP.pickStats({ stats: { 3: 240, 4: 1.6, 20: 0.5 }, appliedStats: { 3: 9.6, 4: 6.4, 20: -1 } });
  const r = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 3, frac: 1, pr });   // total 3 against 16 of priced detail
  assert.ok(r.det.rest.proj >= -1.05 && r.det.rest.proj <= -1, String(r.det.rest.proj));
});

test('AN-03: the likely range includes the spread of the ESPN-sourced remainder, by position and time left', () => {
  const td = [{ ser: 'KXNFLTD', ladder: L([['1+', 0.3], ['2+', 0.05]]) }];
  const pr = MP.pickStats({ stats: { 42: 48, 53: 4.2, 43: 0.3 }, appliedStats: { 42: 4.8, 53: 4.2, 43: 1.8 } });
  const r = MP.project(td, { w: W, pos: 'WR', act: 0, proj: 10.8, frac: 1, pr });
  // 9 points of yards and catches from ESPN: before, P10 was the remainder itself (9.0) and the range was touchdown variance alone
  assert.strictEqual(r.det.rest.proj, 9);
  assert.ok(r.p10 < 6 && r.p10 > 1, `p10 ${r.p10}`);
  assert.ok(r.p90 - r.p10 > 10, `range ${r.p10}-${r.p90}`);
  assert.ok(r.det.rest.sd > 4 && r.det.rest.sd < 7, String(r.det.rest.sd));
  // late in the game the unpriced spread has shrunk, and what is banked is a hard floor
  const late = MP.project(td, { w: W, pos: 'WR', act: 6, proj: 10.8, frac: 0.1, pr, a: MP.pickStats({ stats: { 42: 30, 53: 3 }, appliedStats: { 42: 3, 53: 3 } }) });
  assert.ok(late.det.rest.sd < 2 && late.p10 >= 6, JSON.stringify([late.det.rest, late.p10]));
  // a quarterback's turnover remainder is drawn below zero, never above it
  const q = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 14.4, frac: 1, pr: MP.pickStats({ stats: { 3: 240, 4: 1.6, 20: 0.8 }, appliedStats: { 3: 9.6, 4: 6.4, 20: -1.6 } }) });
  const noRest = MP.project(qb, { w: WQ, pos: 'QB', act: 0, proj: 0, frac: 1 });
  assert.ok(q.p90 < noRest.p90 && q.p10 < noRest.p10 - 1, `${q.p10}-${q.p90} vs ${noRest.p10}-${noRest.p90}`);
});
test('AN-03/AN-11: a projection priced on touchdowns only is thin and says so; a fully priced one is not', () => {
  const td = [{ ser: 'KXNFLTD', ladder: L([['1+', 0.3], ['2+', 0.05]], { bid: 0.01, ask: 0.02 }).map((m, i) => ({ ...m, bid: m.last - 0.01, ask: m.last + 0.01 })) }];
  const pr = MP.pickStats({ stats: { 42: 48, 53: 4.2, 43: 0.3 }, appliedStats: { 42: 4.8, 53: 4.2, 43: 1.8 } });
  const r = MP.project(td, { w: W, pos: 'WR', act: 0, proj: 10.8, frac: 1, pr });
  assert.strictEqual(r.tdOnly, true); assert.strictEqual(r.quality, 'thin'); assert.ok(r.mktShare < 0.3);
  const tight = wr.map(it => ({ ...it, ladder: it.ladder.map(m => ({ ...m, bid: m.last - 0.01, ask: m.last + 0.01 })) }));
  const full = MP.project(tight, { w: W, pos: 'WR', act: 0, proj: 13.3, frac: 1, pr: MP.pickStats({ stats: {}, appliedStats: { 42: 6, 53: 4, 43: 3, 24: 0.3 } }) });
  assert.strictEqual(full.tdOnly, false); assert.strictEqual(full.quality, 'good'); assert.ok(full.mktShare > 0.9);
});
test('AN-07: the mean is exact (remainder + each fitted distribution\'s mean), not a 4,000-draw average', () => {
  const r = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 });
  const parts = r.det.stats.reduce((a, s) => a + s.exp * s.unit, 0);
  assert.ok(Math.abs(r.mean - parts) < 0.06, `${r.mean} vs ${parts}`);
  const rec = r.det.stats.find(s => s.key === 'rec'), d = MP._t.countDist(MP._t.ladderFor(wr[1].ladder, 'count', 'KXNFLREC', 0), 0, 25);
  assert.strictEqual(rec.exp, Math.round(d.mean * 100) / 100);
});
test('AN-10: yards priced only at the low end stay with ESPN; a 99c rung is not informative', () => {
  const deep = [{ ser: 'KXNFLRECYDS', ladder: L([['10+', 0.95], ['15+', 0.92]]) }, { ser: 'KXNFLTD', ladder: L([['1+', 0.4], ['2+', 0.08]]) }];
  const pr = MP.pickStats({ stats: { 42: 60 }, appliedStats: { 42: 6, 43: 2 } });
  const { r, skip } = MP.projectFull(deep, { w: W, pos: 'WR', act: 0, proj: 8, frac: 1, pr });
  assert.deepStrictEqual(r.cov, ['TD']);
  assert.strictEqual(r.coverage.find(c => c.key === 'recYds').src, 'espn');
  assert.strictEqual(skip.find(x => x.label === 'Rec yds').reason, 'prices only cover the low end');
  assert.strictEqual(r.det.rest.proj, 6, 'ESPN\'s 60 yards are kept');
  assert.strictEqual(MP._t.scan(L([['20+', 0.99], ['30+', 0.99], ['40+', 0.99]]), 'cont', 'KXNFLRECYDS', 0).nInf, 0);
});

test('AN-13: catches and touchdowns move together, so a receiver\'s range is wider than with them independent', () => {
  const R = MP._t.RHO, keep = R['rec|td'];
  assert.strictEqual(keep, 0.3);
  const width = () => { const r = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 }); return r.p90 - r.p10; };
  const withRho = width();
  try { R['rec|td'] = 0; assert.ok(withRho > width(), `P10-P90 width ${withRho} should exceed ${width()} without the correlation`); }
  finally { R['rec|td'] = keep; }
});

// ---------- Round 3 wave 1: the market's "done", the live quality gate, the gates' boundaries (test-quality J3-J7) ----------
const F = line => ({ line, bid: 0, ask: 0.01, last: 0.01, status: 'active', venue: 'Kalshi' });   // a rung at the floor
test('LD-01: marketDone: every unreached rung at the floor, at least five of them across two stats', () => {
  const gone = [
    { ser: 'KXNFLTD', ladder: [F('1+'), F('2+')] },
    { ser: 'KXNFLRECYDS', ladder: [F('35+'), F('50+'), F('70+')] },
    { ser: 'KXNFLREC', ladder: [{ line: '3+', status: 'active', hit: true, last: 1 }, { line: '2+', bid: 0.98, ask: 0.99, status: 'active' }, F('4+'), F('5+')] },
    { ser: 'KXNFLFFPTS', ladder: [{ line: '10+', bid: 0.4, ask: 0.45, status: 'active' }] }   // Sleeper's points line is not looked at
  ];
  const a = { st: { 53: 3, 42: 21 } };
  assert.strictEqual(MP.marketDone(gone, { a }), true);
  // a rung already reached (2+ catches with 3 caught) may sit at 99c; a reached rung is skipped even without ESPN's count when it has hit
  assert.strictEqual(MP.marketDone(gone.slice(0, 2).concat([{ ser: 'KXNFLREC', ladder: [{ line: '3+', status: 'active', hit: true, last: 1 }, F('4+')] }]), {}), true);
  const with1 = (i, j, m) => gone.map((it, k) => (k === i ? { ...it, ladder: it.ladder.map((r, l) => (l === j ? { ...r, ...m } : r)) } : it));
  assert.strictEqual(MP.marketDone(with1(1, 0, { bid: 0.01, ask: 0.02 }), { a }), false, 'a bid: somebody still pays for more');
  assert.strictEqual(MP.marketDone(with1(1, 0, { ask: 0.03 }), { a }), false, 'an ask over 2c');
  assert.strictEqual(MP.marketDone(with1(1, 0, { ask: null }), { a }), false, 'an empty book says nothing');
  assert.strictEqual(MP.marketDone(with1(0, 0, { venue: 'Polymarket', bid: 0.02, ask: 0.04 }), { a }), false, 'any venue');
  assert.strictEqual(MP.marketDone([gone[1], { ser: 'KXNFLTD', ladder: [F('1+')] }], { a }), false, 'four rungs are not enough');
  assert.strictEqual(MP.marketDone([{ ser: 'KXNFLRECYDS', ladder: ['20+', '35+', '50+', '70+', '90+', '110+'].map(F) }], { a }), false, 'one stat is not enough');
  assert.strictEqual(MP.marketDone([], {}), false); assert.strictEqual(MP.marketDone(null), false);
});

test('AM-04 / LD-04: in a game under way a weak ladder makes the projection thin only when it carries a real share of the points; before kickoff any does', () => {
  const w = MP.weightsFrom(null);
  const rb = [
    { ser: 'KXNFLRSHYDS', ladder: [Q('45+', 0.62), Q('50+', 0.45), Q('55+', 0.3), Q('60+', 0.18), Q('70+', 0.06)] },
    { ser: 'KXNFLRECYDS', ladder: [Q('5+', 0.12), Q('10+', 0.07), Q('20+', 0.03)] },   // first rung under 15%: open, but worth tenths of a point
    { ser: 'KXNFLTD', ladder: [Q('1+', 0.06), Q('2+', 0.02)] },                          // late in a game "1+" at 6% is the whole answer
  ];
  const live = full(rb, { w, pos: 'RB', act: 6, proj: 0, frac: 0.3, a: { st: { 24: 40 }, ap: {} } }).r;
  assert.strictEqual(live.quality, 'good', JSON.stringify(live.coverage));
  // the same ladders before kickoff stay thin: the pre-game gate is not loosened
  assert.strictEqual(full(rb, { w, pos: 'RB', frac: 1 }).r.quality, 'thin');
  // in-game, an open ladder that carries most of the points still makes it thin
  const wr = [{ ser: 'KXNFLRECYDS', ladder: [Q('35+', 0.12), Q('45+', 0.07), Q('60+', 0.03)] }, { ser: 'KXNFLTD', ladder: [Q('1+', 0.06), Q('2+', 0.02)] }];
  assert.strictEqual(full(wr, { w, pos: 'WR', act: 4, frac: 0.3, a: { st: { 42: 30 }, ap: {} } }).r.quality, 'thin');
  // in-game a yards ladder from 46% down to 4% spans the mass above its first rung (the old absolute span 0.42 < 0.5 called it open)
  const wr2 = [{ ser: 'KXNFLRECYDS', ladder: [Q('35+', 0.46), Q('45+', 0.25), Q('55+', 0.12), Q('70+', 0.04)] }, { ser: 'KXNFLREC', ladder: [Q('4+', 0.5), Q('5+', 0.2), Q('6+', 0.06)] }];
  assert.strictEqual(full(wr2, { w, pos: 'WR', act: 6, frac: 0.3, a: { st: { 42: 30, 53: 3 }, ap: {} } }).r.quality, 'good');
  // a count ladder whose top rung is still likely is open in-game too, and with most of the points it is thin
  const sure = [{ ser: 'KXNFLREC', ladder: [Q('4+', 0.97), Q('5+', 0.9)] }, { ser: 'KXNFLTD', ladder: [Q('1+', 0.2), Q('2+', 0.03)] }];
  assert.strictEqual(full(sure, { w, pos: 'WR', act: 3, frac: 0.5, a: { st: { 53: 3 }, ap: {} } }).r.quality, 'thin');
});

test('test-quality J3 / J4 / J6 / J7: the quality gates at their boundaries', () => {
  // J6: two yardage rungs are thin, three are good
  assert.strictEqual(full([{ ser: 'KXNFLRECYDS', ladder: [Q('30+', 0.8), Q('60+', 0.5)] }]).r.quality, 'thin');
  assert.strictEqual(full([{ ser: 'KXNFLRECYDS', ladder: [Q('30+', 0.8), Q('60+', 0.5), Q('90+', 0.2)] }]).r.quality, 'good');
  // J7: one "1+" TD rung is used up to 85c, not at 90c
  assert.ok(full([{ ser: 'KXNFLTD', ladder: [Q('1+', 0.8)] }]).r);
  assert.strictEqual(full([{ ser: 'KXNFLTD', ladder: [Q('1+', 0.9)] }]).r, null);
  // J4: the market must price at least half of the points still to come (45% thin, 55% good)
  const tight = wr.map(it => ({ ...it, ladder: it.ladder.map(m => ({ ...m, bid: m.last - 0.01, ask: m.last + 0.01 })) }));
  const m0 = MP.project(tight, { w: W, pos: 'WR', act: 0, proj: 0, frac: 1 }).mean;
  const share = s => { const rest = m0 * (1 - s) / s; return MP.project(tight, { w: W, pos: 'WR', act: 0, proj: rest, frac: 1, pr: { st: {}, ap: { 42: 0 } } }); };
  assert.strictEqual(share(0.55).quality, 'good'); assert.strictEqual(share(0.45).quality, 'thin'); assert.strictEqual(share(0.3).quality, 'thin');
  assert.ok(Math.abs(share(0.45).mktShare - 0.45) < 0.02 && Math.abs(share(0.55).mktShare - 0.55) < 0.02);
  // J3: a wide quote (22c, under WIDE_MAX so it is priced) weighs 0.4 against a tight one at the same strike
  const rs = MP._t.ladderFor([{ line: '1+', bid: 0.6, ask: 0.62, status: 'active' }, { line: '1+', bid: 0.4, ask: 0.62, status: 'active', venue: 'Polymarket' }], 'count', 'KXNFLTD', 0);
  assert.ok(Math.abs(rs[0].p - (0.61 + 0.4 * 0.51) / 1.4) < 1e-9, String(rs[0].p));
});

test('test-quality J5: catches drive receiving yards, so the range is wider with the correlation than without', () => {
  const R = MP._t.RHO, keep = R['rec|recYds'];
  assert.strictEqual(keep, 0.7);
  const width = () => { const r = MP.project(wr, { w: W, act: 0, proj: 0, frac: 1 }); return r.p90 - r.p10; };
  const withRho = width();
  try { R['rec|recYds'] = 0; assert.ok(withRho > width(), `${withRho} vs ${width()}`); } finally { R['rec|recYds'] = keep; }
});

test('AM-06: two nearly flat penny rungs at the top no longer give a tail of 0.6 x the top strike', () => {
  const { contDist } = MP._t;
  const rs = [[40, 0.8], [60, 0.55], [80, 0.3], [100, 0.15], [120, 0.07], [130, 0.045], [140, 0.04]].map(([t, p]) => ({ t, p }));
  // model-free lower bound: the survival integrated up to the top rung (linear between rungs), nothing above it
  let lb = 0, px = 0, ps = 1; for (const r of rs) { const x = r.t - 0.5; lb += (x - px) * (ps + r.p) / 2; px = x; ps = r.p; }
  const m = contDist(rs, 0).mean;
  assert.ok(m > lb && m - lb < 3, `tail adds ${(m - lb).toFixed(2)} yards (was about 4.5 with the two-rung scale of 84 yards)`);
});
