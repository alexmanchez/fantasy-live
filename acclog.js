'use strict';
// "Who was closer": a log of the last market-implied projection and ESPN projection of a player before kickoff, and the points he then
// scored, so the app can say how often the market number (and a flagged gap, disagree.js) beat ESPN's. League scoring throughout.
//
// store = { v: 1, pending: { key: reading }, done: [settled readings, oldest first] }
//   reading = { k, s (season), l (league id), w (NFL week), id, n, pos, mkt, espn, d, flag ('up' | 'down' | null), big, thin, t (ms read),
//               kt (kickoff ms, when known) }; a settled one adds act (points scored) and ft (ms settled).
// A reading is refreshed while the player's game has not kicked off, frozen once it has, and settled the first time the app sees the game
// final. The app has to be open before kickoff and again after the game: a game it never saw before kickoff is simply not in the log.
// A reading taken more than STALE_H hours before kickoff still settles but is left out of the scorecard (stale: the app was closed for the
// run-up, where prices and ESPN's projection move most). A reading never settled is dropped after EXPIRE_D days.
//
// score() is the scorecard for one league and season. Its headline counts only readings whose market number could carry a flag
// (not thin); `flagged` is the subset that was flagged. A tie is the two misses within 0.05 of each other.
//
// When may the card say who is closer (AM-01)? Only when a simple significance rule is met, otherwise it says "too early to call":
// a two-sided exact sign test on the player-games where one side was closer (ties left out) gives p < SIG_P (0.05), AND the readings
// span at least MIN_WEEKS (3) NFL weeks, because the player-games of one Sunday slate are not independent of each other. `call` is then
// 'mkt' or 'espn' (for the headline and for flagged), else null. Example: 58 v 45 gives p = 0.24 (no call), 8 v 6 gives p = 0.79.
//
// A reading with no kickoff time (older free-agent readings, AM-02) counts as stale when it settled more than STALE_NOKT_H hours after
// it was read: the game then kicked off more than a day after the reading.
//
// Pure module: no Electron, no file access. main.js loads, tracks on each snapshot build and saves; tested by test/disagree.test.js.

const { Phi } = require('./mathutil');

const STALE_H = 24, STALE_NOKT_H = 28, EXPIRE_D = 10, MAX_DONE = 6000, TIE = 0.05, SIG_P = 0.05, MIN_WEEKS = 3;
const fin = x => typeof x === 'number' && Number.isFinite(x);
const r1 = x => Math.round(x * 10) / 10;

const empty = () => ({ v: 1, pending: {}, done: [] });

// A store read from disk, with anything malformed dropped.
function clean(j) {
  const s = empty();
  if (!j || typeof j !== 'object') return s;
  const ok = r => r && typeof r === 'object' && typeof r.k === 'string' && fin(r.mkt) && fin(r.espn) && fin(r.t);
  if (j.pending && typeof j.pending === 'object') for (const [k, r] of Object.entries(j.pending)) if (ok(r) && r.k === k) s.pending[k] = r;
  if (Array.isArray(j.done)) s.done = j.done.filter(r => ok(r) && fin(r.act)).slice(-MAX_DONE);
  return s;
}

/**
 * @param store   as above (changed in place)
 * @param ctx     { season, leagueId, week }
 * @param players [{ id, n, pos, state: 'PRE' | 'LIVE' | 'FINAL' | 'BYE', act, mkt (mean), espn, dis (disagree.gap result or null), kt?, out? }]
 *                The same player may appear twice (a roster player of the focused matchup and the league's rosters): a later entry
 *                without numbers never undoes a reading, and the first FINAL one settles it.
 * @param now     ms
 * @returns true when the store changed (the caller saves it)
 */
function track(store, ctx, players, now) {
  if (!store || !ctx || ctx.season == null || ctx.leagueId == null || ctx.week == null) return false;
  let changed = false;
  const done = new Set(store.done.map(r => r.k));
  for (const p of players || []) {
    if (!p || p.id == null) continue;
    const k = `${ctx.season}-${ctx.leagueId}-w${ctx.week}-${p.id}`, cur = store.pending[k];
    if (p.state === 'PRE') {
      // AM-03: a player ruled out before kickoff would settle at 0 and hand ESPN a "win" decided by the injury report: drop his reading
      if (p.out) { if (cur) { delete store.pending[k]; changed = true; } continue; }
      if (!p.dis || !fin(p.mkt) || !fin(p.espn) || done.has(k)) continue;
      const espn = r1(p.espn);
      if (cur && cur.mkt === p.mkt && cur.espn === espn && cur.flag === p.dis.flag && cur.thin === !!p.dis.thin) { if (now - cur.t >= 3600000) { cur.t = now; changed = true; } continue; }   // same reading, seen again: its time moves on (and is saved) once an hour
      store.pending[k] = { k, s: ctx.season, l: ctx.leagueId, w: ctx.week, id: p.id, n: p.n, pos: p.pos, mkt: p.mkt, espn, d: p.dis.d, flag: p.dis.flag || null, big: !!p.dis.big, thin: !!p.dis.thin, t: now, ...(fin(p.kt) ? { kt: p.kt } : {}) };
      changed = true;
    } else if (p.state === 'FINAL' && cur && fin(p.act)) {
      store.done.push({ ...cur, act: r1(p.act), ft: now });
      delete store.pending[k];
      done.add(k);
      changed = true;
    }
  }
  for (const [k, r] of Object.entries(store.pending)) if (now - r.t > EXPIRE_D * 86400000) { delete store.pending[k]; changed = true; }
  if (store.done.length > MAX_DONE) { store.done = store.done.slice(-MAX_DONE); changed = true; }
  return changed;
}

/**
 * @returns { n, mkt, espn, tie (how many times each was closer), maeMkt, maeEspn (average miss, 1 decimal; null with n 0), weeks,
 *            call ('mkt' | 'espn' | null: the significance rule above), flagged: { n, mkt, espn, tie, call } }
 */
function score(store, ctx) {
  const side = () => ({ n: 0, mkt: 0, espn: 0, tie: 0 });
  const all = side(), flagged = side(), weeks = new Set();
  let em = 0, ee = 0;
  for (const r of (store && store.done) || []) {
    if (!ctx || r.s !== ctx.season || r.l !== ctx.leagueId || r.thin) continue;
    if (fin(r.kt) ? r.kt - r.t > STALE_H * 3600000 : fin(r.ft) && r.ft - r.t > STALE_NOKT_H * 3600000) continue;
    const m = Math.abs(r.act - r.mkt), e = Math.abs(r.act - r.espn), w = Math.abs(m - e) < TIE ? 'tie' : m < e ? 'mkt' : 'espn';
    all.n++; all[w]++; em += m; ee += e; weeks.add(r.w);
    if (r.flag) { flagged.n++; flagged[w]++; }
  }
  const call = x => { const p = signP(x.mkt, x.espn); return weeks.size >= MIN_WEEKS && p < SIG_P ? (x.mkt > x.espn ? 'mkt' : 'espn') : null; };
  return { ...all, maeMkt: all.n ? r1(em / all.n) : null, maeEspn: all.n ? r1(ee / all.n) : null, weeks: weeks.size, call: call(all), flagged: { ...flagged, call: call(flagged) } };
}

// Two-sided exact sign test: the chance of a split at least this uneven between a and b if each side were closer half the time.
function signP(a, b) {
  const n = a + b, k = Math.min(a, b);
  if (!(n > 0)) return 1;
  if (n > 1000) return Math.min(1, 2 * Phi((k + 0.5 - n / 2) / Math.sqrt(n / 4)));   // 2^-n underflows: the normal approximation is exact enough there
  let c = 1, t = 0;   // c = C(n, i) / 2^n, built up term by term so large n never overflows
  for (let i = 0; i < n; i++) c /= 2;
  for (let i = 0; i <= k; i++) { t += c; c = c * (n - i) / (i + 1); }
  return Math.min(1, 2 * t);
}

module.exports = { empty, clean, track, score, signP, STALE_H, STALE_NOKT_H, EXPIRE_D, SIG_P, MIN_WEEKS };
