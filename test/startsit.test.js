// Points left on the bench (bestLineup) and the start / sit compare (startSit) of src/renderer/gameday.js: pure, loaded with import().
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'gameday.js')).href);

// slots: 0 QB, 2 RB, 4 WR, 6 TE, 23 FLEX, 16 D/ST, 17 K
const P = (id, slot, slotName, el, act, state = 'FINAL') => ({ id, n: 'P' + id, slot, slotName, el, act, g: { state } });
const RB = [2, 23], WR = [4, 23], TE = [6, 23];
const team = () => ({
  S: [P(1, 0, 'QB', [0], 20), P(2, 2, 'RB', RB, 8), P(3, 2, 'RB', RB, 12), P(4, 4, 'WR', WR, 15), P(5, 4, 'WR', WR, 3), P(6, 6, 'TE', TE, 6), P(7, 23, 'FLEX', WR, 9), P(8, 16, 'D/ST', [16], 5), P(9, 17, 'K', [17], 7)],
  bn: [P(10, 20, 'BN', WR, 14), P(11, 20, 'BN', RB, 2), P(12, 20, 'BN', [0], 25)]
});

test('bestLineup: the best lineup from final points, the points left and the swaps that explain them', async () => {
  const G = await load(), t = team();
  const r = G.bestLineup(t.S, t.bn);
  assert.strictEqual(Math.round(r.scored * 10) / 10, 85);
  // QB 25 (bench) over 20: +5; WR 14 over the WR with 3: +11. Best = 85 + 5 + 11 = 101
  assert.strictEqual(Math.round(r.best * 10) / 10, 101);
  assert.strictEqual(Math.round(r.left * 10) / 10, 16);
  assert.deepStrictEqual(r.swaps.map(s => [s.inN, s.outN]), [['P10', 'P5'], ['P12', 'P1']]);
  assert.strictEqual(r.swaps[1].slot, 'QB');
});

test('bestLineup: a flex shuffle is found (the bench RB goes to FLEX only through a WR moving)', async () => {
  const G = await load();
  const S = [P(1, 2, 'RB', RB, 10), P(2, 4, 'WR', WR, 1), P(3, 23, 'FLEX', WR, 12)];
  const bn = [P(4, 20, 'BN', RB, 11)];
  const r = G.bestLineup(S, bn);
  // best: RB 11 or 10 at RB, the other RB at FLEX, WR 12 at WR: 11 + 10 + 12 = 33 vs 23 scored
  assert.strictEqual(Math.round(r.best), 33);
  assert.strictEqual(r.swaps.length, 1);
  assert.deepStrictEqual([r.swaps[0].inN, r.swaps[0].outN], ['P4', 'P2']);
});

test('bestLineup: says nothing until every player is final, or when a player has no slot list', async () => {
  const G = await load(), t = team();
  t.bn[0].g.state = 'LIVE';
  assert.strictEqual(G.bestLineup(t.S, t.bn), null);
  t.bn[0].g.state = 'PRE';
  assert.strictEqual(G.bestLineup(t.S, t.bn), null);
  const u = team(); delete u.S[3].el;
  assert.strictEqual(G.bestLineup(u.S, u.bn), null);
});

test('bestLineup: a bye scores 0; the best lineup started means nothing left and no swaps; ties keep the starter', async () => {
  const G = await load();
  const S = [P(1, 2, 'RB', RB, 0, 'BYE'), P(2, 4, 'WR', WR, 9)], bn = [P(3, 20, 'BN', RB, 4), P(4, 20, 'BN', WR, 9)];
  const r = G.bestLineup(S, bn);
  assert.strictEqual(Math.round(r.left), 4);
  assert.deepStrictEqual(r.swaps.map(s => s.inN), ['P3']);
  const r2 = G.bestLineup([P(1, 4, 'WR', WR, 9)], [P(2, 20, 'BN', WR, 9)]);
  assert.strictEqual(r2.left, 0); assert.deepStrictEqual(r2.swaps, []);
});

const M = (mean, p10, p90, quality = 'good') => ({ mean, p10, p90, quality });
test('startSit: shared scale, market minus ESPN, and a verdict only when the market carries it', async () => {
  const G = await load();
  const a = { id: 1, proj: 12, mkt: M(16, 8, 25) }, b = { id: 2, proj: 13, mkt: M(10, 4, 17) };
  const r = G.startSit([a, b]);
  assert.ok(r.lo <= 4 && r.hi >= 25);
  assert.strictEqual(r.rows[0].diff, 4); assert.strictEqual(r.rows[1].diff, -3);
  assert.strictEqual(r.verdict.kind, 'pick'); assert.strictEqual(r.verdict.a, 1); assert.strictEqual(r.verdict.b, 2);
  assert.ok(r.verdict.p > 0.6 && r.verdict.p < 0.95, String(r.verdict.p));
  // two players the market sees about the same: too close to call
  assert.strictEqual(G.startSit([a, { id: 3, proj: 15, mkt: M(15.5, 7, 24) }]).verdict.kind, 'close');
  // one thin market, a touchdown-only one, or no market at all: not enough market data
  assert.strictEqual(G.startSit([a, { ...b, mkt: M(10, 4, 17, 'thin') }]).verdict.kind, 'nodata');
  assert.strictEqual(G.startSit([a, { ...b, mkt: { ...M(10, 4, 17), tdOnly: true } }]).verdict.kind, 'nodata');
  assert.strictEqual(G.startSit([a, { id: 4, proj: 9 }]).verdict.kind, 'nodata');
  // three players: the verdict is about the top two by market projection
  const v3 = G.startSit([b, { id: 5, proj: 3, mkt: M(4, 1, 8) }, a]).verdict;
  assert.strictEqual(v3.a, 1); assert.strictEqual(v3.b, 2);
});
