// Game-day maths of the Matchup page (src/renderer/gameday.js): who swings it, the win-chance move of a feed item, the two markets'
// consensus, the red-zone list. The module is an ES module with no DOM, loaded here with import().
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'gameday.js')).href);
const MU = require('../mathutil.js');

test('Phi matches the main process curve', async () => {
  const G = await load();
  for (const z of [-3, -1.2816, -0.4, 0, 0.3, 1, 2.5]) assert.ok(Math.abs(G.Phi(z) - MU.Phi(z)) < 1e-6, 'z=' + z);
});

test('swingRows: the model behind snap.wp; a quiet game lowers my chance for my player and raises it for theirs; sorted by swing', async () => {
  const G = await load();
  const P = (id, rem) => ({ id, n: 'P' + id, rem });
  const me = { live: 110, S: [P(1, 20), P(2, 4), P(3, 0)] }, op = { live: 104, S: [P(4, 12)] };
  me.sd = Math.sqrt(me.S.reduce((a, x) => a + G.playerSd(x) ** 2, 0)); op.sd = Math.sqrt(op.S.reduce((a, x) => a + G.playerSd(x) ** 2, 0));
  const { base, rows } = G.swingRows(me, op);
  assert.ok(Math.abs(base - MU.Phi(6 / Math.sqrt(me.sd ** 2 + op.sd ** 2))) < 1e-6);
  assert.deepStrictEqual(rows.map(r => r.id), [1, 4, 2]);                 // the most points left swings the most; a finished player is not listed
  const r1 = rows[0], r4 = rows[1];
  assert.ok(r1.lo < base && base < r1.hi, 'my player: quiet game below, big game above');
  assert.ok(r4.lo > base && base > r4.hi, "their player: his quiet game is good for me");
  for (const r of rows) assert.ok(r.lo >= 0 && r.hi <= 1 && r.swing === Math.abs(r.hi - r.lo));
  // a quiet game never takes back points already scored: with 1 point left the drop is at most that point
  const one = G.swingRows({ live: 100, sd: G.playerSd({ rem: 1 }), S: [P(9, 1)] }, { live: 100.5, sd: 0, S: [] }).rows[0];
  assert.strictEqual(one.lo, 0); assert.strictEqual(one.hi, 1);         // nobody else left: the result is decided either way
  assert.deepStrictEqual(G.swingRows(null, op), { base: null, rows: [] });
  assert.deepStrictEqual(G.swingRows({ live: 1, S: [] }, { live: 2, sd: 3, S: [] }).rows, []);
});

test('AS-02: the renderer\'s playerSd is liveproj\'s rule (the two copies agree on every case)', async () => {
  const G = await load(), LP = require('../liveproj.js');
  const xs = [null, {}, { rem: 6 }, { rem: 0 }, { rem: -1, g: { state: 'LIVE', frac: 0.5 } }];
  for (const st of ['PRE', 'LIVE', 'FINAL', 'BYE']) for (const f of [1, 0.6, 0.2, 0.01, 0.002, 0, undefined]) for (const rem of [0, 0.1, 3.3, 14]) xs.push({ rem, g: { state: st, frac: f } });
  xs.push({ rem: 0, liveSrc: 'model', liveModel: { p10: 7.1, p90: 15.1 }, g: { state: 'LIVE', frac: 0.4 } }, { rem: 1, liveSrc: 'model', liveModel: { p10: null }, g: { state: 'LIVE', frac: 0.4 } });
  for (const x of xs) assert.strictEqual(G.playerSd(x), LP.playerSd(x), JSON.stringify(x));
});

test('AS-02: late in a game the win chance converges with the clock and meets the final result without a jump', async () => {
  const G = await load(), LP = require('../liveproj.js');
  // a 3-point lead, two players a side still on the field, each projected 14 for the full game, the same time left for all
  const at = f => {
    const P = (id, act) => ({ id, act, rem: 14 * f, g: { state: 'LIVE', frac: f } });
    const me = { live: 50 + 28 * f + 3, S: [P(1, 30), P(2, 23)] }, op = { live: 50 + 28 * f, S: [P(3, 25), P(4, 25)] };
    me.sd = Math.sqrt(me.S.reduce((a, x) => a + LP.playerSd(x) ** 2, 0)); op.sd = Math.sqrt(op.S.reduce((a, x) => a + LP.playerSd(x) ** 2, 0));
    return G.swingRows(me, op).base;
  };
  // the old rule (0.5 x rem + 2.5, never shrinking below 2.5 a player) read this 0.72 with four players and 30 s left
  assert.ok(at(30 / 3600) > 0.9, '30 s left: ' + at(30 / 3600));
  let prev = 0;
  for (const f of [0.75, 0.5, 0.25, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002]) { const w = at(f); assert.ok(w > prev, `frac ${f}: ${w} after ${prev}`); prev = w; }
  // at the last live reading (main.js fracLeft never goes below 0.002) the chance is already within a point of the final 1
  assert.ok(1 - at(0.002) < 0.01, 'last live reading ' + at(0.002));
  // before kickoff the spread is exactly the calibrated pre-game one
  assert.strictEqual(G.playerSd({ rem: 14, g: { state: 'PRE', frac: 1 } }), 9.5);
});

test('AS-05: a live D/ST whose model mean is below its points so far still swings the matchup, from its model range', async () => {
  const G = await load();
  const dst = { id: 9, n: 'D', rem: 0, act: 14, live: 11, liveSrc: 'model', liveModel: { mean: 11, p10: 7.1, p90: 15.1 }, g: { state: 'LIVE', frac: 0.4 } };
  const wr = { id: 1, n: 'W', rem: 6, g: { state: 'LIVE', frac: 0.4 } };
  const me = { live: 100, S: [dst, wr] }, op = { live: 98, S: [] };
  me.sd = Math.sqrt(G.playerSd(dst) ** 2 + G.playerSd(wr) ** 2); op.sd = 0;
  assert.ok(G.playerSd(dst) > 3, 'its spread counts: ' + G.playerSd(dst));
  const { base, rows } = G.swingRows(me, op), r = rows.find(x => x.id === 9);
  assert.ok(r, 'listed although rem is 0');
  assert.ok(r.lo < base && base < r.hi, 'its P10 hurts, its P90 helps');
  assert.ok(Math.abs(r.lo - MU.Phi((2 + 7.1 - 11) / G.playerSd(wr))) < 1e-6, 'quiet game = its model P10');
  // a D/ST whose range has closed is not listed
  assert.ok(!G.swingRows({ ...me, S: [{ ...dst, liveModel: { mean: 11, p10: 11, p90: 11.1 } }] }, op).rows.length);
});

test('wpMove: from the reading before the change to the reading that holds it; nothing when that cannot be established (AS-03)', async () => {
  const G = await load();
  const T = 1e12;
  // the real shape: the item is stamped with the tick of the reading that already holds the play (older items: ~18 ms after it)
  const hist = [{ t: T - 60000, wp: 0.5, me: 50, op: 40 }, { t: T - 5000, wp: 0.52, me: 50, op: 40 }, { t: T, wp: 0.58, me: 56, op: 40 }, { t: T + 30000, wp: 0.6, me: 56, op: 42 }];
  const x = { t: T, d: 6, play: 'pass to X for a touchdown' };
  assert.deepStrictEqual(G.wpMove(x, [x], hist), { from: 0.52, to: 0.58 });
  assert.deepStrictEqual(G.wpMove({ ...x, t: T + 18 }, [x], hist), { from: 0.52, to: 0.58 }, 'an item stamped 18 ms after its reading');
  assert.deepStrictEqual(G.wpMove({ ...x, t: T + 30018, d: 2 }, [], hist), { from: 0.58, to: 0.6 }, 'the next play gets its own move, not this one');
  assert.strictEqual(G.wpMove({ ...x, catchup: true }, [x], hist), null);
  assert.strictEqual(G.wpMove(x, [x], hist.slice(0, 2)), null, 'no reading holds the change (thinned out)');
  assert.strictEqual(G.wpMove(x, [x], hist.slice(2)), null, 'no reading before it');
  assert.strictEqual(G.wpMove(x, [x], [{ t: T - 400000, wp: 0.4 }, { t: T, wp: 0.58 }]), null, 'the reading before is too old');
  assert.strictEqual(G.wpMove(x, [x], [{ t: T - 5000, wp: 0.521, me: 50, op: 40 }, { t: T, wp: 0.524, me: 56, op: 40 }]), null, 'rounds to no move');
  assert.strictEqual(G.wpMove(x, [x], [{ t: T - 5000, wp: 0.5, me: 56, op: 40 }, { t: T, wp: 0.58, me: 56, op: 40 }]), null, 'the totals did not change between the two readings');
  const other = { t: T + 5, d: 3, play: 'another play' };
  assert.strictEqual(G.wpMove(x, [other, x], hist), null, 'another play of this matchup in the same reading: cannot be pinned on this one');
  assert.deepStrictEqual(G.wpMove(x, [{ ...other, t: T - 5000 }, x], hist), { from: 0.52, to: 0.58 }, 'a play of the reading before is not in this move');
  const mate = { t: T, d: 4, play: x.play };                                              // the passer of the same play shares the move
  assert.deepStrictEqual(G.wpMove(x, [mate, x], hist), { from: 0.52, to: 0.58 });
  assert.strictEqual(G.wpMove(x, [x], null), null);
});

test('consensus: the average of two live two-sided books, otherwise nothing', async () => {
  const G = await load();
  const k = { p: 0.56, src: 'mid', wide: false }, pm = { p: 0.58, src: 'mid', wide: false };
  const c = G.consensus(k, pm, false, false);
  assert.ok(Math.abs(c.p - 0.57) < 1e-9 && Math.abs(c.gap - 0.02) < 1e-9);
  assert.strictEqual(G.consensus(k, pm, true, false), null);                              // Kalshi stopped refreshing
  assert.strictEqual(G.consensus(k, pm, false, true), null);
  assert.strictEqual(G.consensus({ ...k, src: 'last' }, pm, false, false), null);         // a last trade is not a quote
  assert.strictEqual(G.consensus(k, { ...pm, wide: true }, false, false), null);
  assert.strictEqual(G.consensus(k, { p: null }, false, false), null);
  assert.strictEqual(G.consensus(null, pm, false, false), null);
});

test('redZone: live games inside the 20 with players of the matchup, the team with the ball named', async () => {
  const G = await load();
  const g = (id, red, state = 'in') => ({ id, state, away: { id: '1', ab: 'BUF' }, home: { id: '2', ab: 'MIA' }, sit: { red, poss: '1', down: 1, dd: '1st & Goal at MIA 8' } });
  const by = { a: { me: [{ n: 'A. One' }], op: [] }, b: { me: [], op: [] }, c: { me: [], op: [{ n: 'B. Two' }] } };
  const rows = G.redZone([g('a', true), g('b', true), g('c', true, 'post'), g('c', false), g('z', true)], by);
  assert.deepStrictEqual(rows, [{ gid: 'a', ab: 'BUF', dd: '1st & Goal at MIA 8', me: ['A. One'], op: [] }]);
  assert.deepStrictEqual(G.redZone(null, null), []);
  // the team with the ball: its offense counts, its D/ST does not; the other team: only its defense
  const by2 = { a: { me: [{ n: 'Off', ab: 'BUF', pos: 'WR' }, { n: 'Own D', ab: 'BUF', pos: 'D/ST' }], op: [{ n: 'Other RB', ab: 'MIA', pos: 'RB' }, { n: 'Facing D', ab: 'MIA', pos: 'D/ST' }] } };
  const r2 = G.redZone([g('a', true)], by2);
  assert.deepStrictEqual([r2[0].me, r2[0].op], [['Off'], ['Facing D']]);
  assert.deepStrictEqual(G.redZone([g('a', true)], { a: { me: [{ n: 'Own D', ab: 'BUF', pos: 'D/ST' }], op: [] } }), []);
  // GC-02: after a touchdown and the extra point the try's spot stays (Kalshi down null, ESPN down -1, its flag still on): no red zone,
  // and no team is named without the ball
  for (const down of [null, undefined, -1, 0, 5, '1']) assert.deepStrictEqual(G.redZone([{ ...g('a', true), sit: { ...g('a', true).sit, down, dd: '' } }], by), [], `down ${down}`);
  for (const down of [1, 4]) assert.strictEqual(G.redZone([{ ...g('a', true), sit: { ...g('a', true).sit, down } }], by).length, 1, `down ${down}`);
  assert.deepStrictEqual(G.redZone([{ ...g('a', true), sit: { ...g('a', true).sit, poss: null } }], by), [], 'nobody has the ball');
  assert.deepStrictEqual(G.redZone([{ ...g('a', true), sit: { ...g('a', true).sit, poss: '9' } }], by), [], 'a possession id of neither team');
});
