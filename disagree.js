'use strict';
// Market vs ESPN: where the market-implied projection (mktproj.js) and ESPN's projection of the same player differ enough to matter
// for a start/sit or waiver call. Both numbers are in the league's own scoring, so they are compared as they are. Kalshi's own
// fantasy-points line (Sleeper scoring) is never part of this.
//
// A gap is only FLAGGED when the market number can carry it:
//   - the game has not kicked off and the player is not ruled out (after kickoff ESPN publishes no per-player projection to compare with);
//   - the projection is 'good', not built on touchdown ladders alone, and the market prices at least half of the points to come;
//   - the gap is at least PTS points AND at least PCT of ESPN's projection ('big': BIG_PTS and BIG_PCT).
// Anything else with both numbers still gets its gap (d), unflagged, with thin: true when the market number is the weak one.
// Stats Kalshi does not price (turnovers, bonuses) are ESPN's inside the market projection, so a gap understates the disagreement.
//
// This is model output and every place that shows it says so: "market-implied projection vs ESPN's projection, your league's scoring".
//
// Pure module: no Electron, no network. Used by main.js and freeagents.js; tested by test/disagree.test.js.

const T = {
  PTS: 2, PCT: 0.15,          // a flag: at least 2 points and 15% of ESPN's projection
  BIG_PTS: 4, BIG_PCT: 0.25,  // a big flag
  SWAP: 2,                    // lineup advice: the market prefers the bench player by at least this much
  ESPN_SWAP: 1.5,             // the lead ESPN's own swap alert needs (main.js); above it that alert already says so
  SHARE: 0.5,                 // the market must price at least this share of the points to come
};
const r1 = x => Math.round(x * 10) / 10;
const fin = x => typeof x === 'number' && Number.isFinite(x);

// Can this market projection carry a flag on its own?
const trusted = m => !!m && fin(m.mean) && m.quality === 'good' && !m.tdOnly && (m.mktShare == null || m.mktShare >= T.SHARE);

/**
 * @param o { mkt: { mean, quality, tdOnly?, mktShare?, det? }, espn: ESPN's projection (league points), state: 'PRE' | ..., out: ruled out }
 * @returns null when there is nothing to compare (no market number, no ESPN number, kicked off, ruled out), else
 *          { d: market minus ESPN (1 decimal), pct: |d| / ESPN (null when ESPN projects 0), flag: 'up' | 'down' | null, big, thin,
 *            why?: { label, kind, mkt, espn, pts } the priced stat behind most of the gap (only with mkt.det) }
 */
function gap(o) {
  const m = o && o.mkt;
  if (!m || !fin(m.mean) || !fin(o.espn) || o.state !== 'PRE' || o.out) return null;
  const d = r1(m.mean - o.espn), a = Math.abs(d), ok = trusted(m);
  const hit = (pts, pct) => a >= pts && a >= pct * Math.max(0, o.espn);
  const flag = ok && hit(T.PTS, T.PCT) ? (d > 0 ? 'up' : 'down') : null;
  const r = { d, pct: o.espn > 0 ? Math.round(a / o.espn * 100) / 100 : null, flag, big: !!flag && hit(T.BIG_PTS, T.BIG_PCT), thin: !ok };
  const w = why(m, d);
  if (w) r.why = w;
  return r;
}

// The priced stat that explains most of the gap: the one whose market points differ most from ESPN's in the gap's direction.
// Null when ESPN sent no per-stat detail, when no stat moves the same way, or when the largest one is under half a point.
function why(m, d) {
  const stats = m && m.det && Array.isArray(m.det.stats) ? m.det.stats : null;
  if (!stats || !d) return null;
  let best = null;
  for (const s of stats) {
    if (!fin(s.pts) || !fin(s.espn) || !fin(s.exp) || !fin(s.espnN)) continue;
    const x = s.pts - s.espn;
    if (x * d <= 0) continue;
    if (!best || Math.abs(x) > Math.abs(best.x)) best = { x, s };
  }
  if (!best || Math.abs(best.x) < 0.5) return null;
  const s = best.s, rd = v => (s.kind === 'cont' ? Math.round(v) : Math.round(v * 10) / 10);
  return { label: s.label, kind: s.kind, mkt: rd(s.exp), espn: rd(s.espnN), pts: r1(best.x) };
}

/**
 * Lineup advice from the market, as data (the renderer writes the sentence).
 * @param o { starters, bench: players { id, n, slot, slotName, pid, proj, out, g: { state }, mkt }, canPlay(slot, pid, id) -> bool,
 *            espnSwaps: [{ n, over }] the pairs ESPN's own swap alert already names (not repeated) }
 * @returns [{ lvl: 'warn', kind: 'mktswap', n, pts, over, overPts, slot, d, espnD }]: a bench player the market projects at least SWAP
 *          above a starter he can replace, where ESPN's projections alone would not have said so (espnD = ESPN's lead for the same pair).
 *          Both players need a flag-grade market projection and a game that has not kicked off; each bench player is used once.
 */
function swaps(o) {
  const pre = p => p && p.g && p.g.state === 'PRE' && !p.out && trusted(p.mkt) && fin(p.proj);
  const named = new Set((o.espnSwaps || []).map(a => a.n + '|' + a.over));
  const used = new Set(), out = [];
  for (const s of (o.starters || []).filter(pre).sort((a, b) => a.mkt.mean - b.mkt.mean)) {
    const best = (o.bench || []).filter(b => pre(b) && !used.has(b.id) && o.canPlay(s.slot, b.pid, b.id) && b.mkt.mean - s.mkt.mean >= T.SWAP)
      .sort((a, b) => b.mkt.mean - a.mkt.mean)[0];
    if (!best) continue;
    const espnD = r1(best.proj - s.proj);
    if (espnD > T.ESPN_SWAP || named.has(best.n + '|' + s.n)) continue;   // ESPN's own alert covers this pair
    used.add(best.id);
    out.push({ lvl: 'warn', kind: 'mktswap', n: best.n, pts: best.mkt.mean, over: s.n, overPts: s.mkt.mean, slot: s.slotName, d: r1(best.mkt.mean - s.mkt.mean), espnD });
  }
  return out;
}

// The market's view of a swap ESPN's projections suggest: null when either player has no flag-grade market projection,
// else the market's lead of the bench player over the starter (negative: the market has it the other way).
function swapView(bench, starter) {
  return trusted(bench && bench.mkt) && trusted(starter && starter.mkt) ? r1(bench.mkt.mean - starter.mkt.mean) : null;
}

// The season simulation's view of this week's matchups: a starter who has not kicked off counts with the market-implied projection
// when the market number can carry it (trusted(): the same gate as a flagged gap), otherwise with ESPN's as before. Players in
// progress or final are never touched (points so far + ESPN's projection for the time left). mktOf(player) returns the market
// projection ({ mean, quality, tdOnly, mktShare }) or null. Returns new matchup objects; each side gets mktN (players switched).
function simSides(ms, mktOf) {
  const side = s => {
    if (!s) return s;
    let d = 0, n = 0;
    for (const p of s.S || []) {
      if (!p || p.out || !p.g || p.g.state !== 'PRE' || p.pos === 'K' || p.pos === 'D/ST') continue;
      const m = mktOf(p);
      if (!trusted(m)) continue;
      d += m.mean - (Number(p.live) || 0); n++;
    }
    return { ...s, live: s.live + d, mktN: n };
  };
  return (ms || []).map(m => ({ ...m, h: side(m.h), a: side(m.a) }));
}

module.exports = { gap, why, swaps, swapView, simSides, trusted, T };
