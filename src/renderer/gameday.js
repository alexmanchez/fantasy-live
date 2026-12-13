/* Game-day maths for the Matchup page. Pure (no DOM, no state): tested by test/gameday.test.js.
   Everything here is the app's own model or a reading of numbers already in the snapshot; the callers label it that way. */

const fin = x => typeof x === 'number' && isFinite(x);
// standard normal CDF (Abramowitz and Stegun 7.1.26, |error| < 1.5e-7): the same curve main.js uses for snap.wp
export function Phi(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), x = Math.abs(z) / Math.SQRT2;
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}
const Z80 = 1.2816;                                         // P10 / P90 of a normal curve
// the spread main.js gives one player with points still to come (side(): varr)
export const playerSd = rem => (rem > 0 ? 0.5 * rem + 2.5 : 0);
const winAt = (diff, v) => (v < 0.25 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : Phi(diff / Math.sqrt(v)));

/* "Who swings it": for each starter with points still to come, the focused team's win chance if that one player has a quiet game
   (his P10) or a big one (his P90), everyone else unchanged. Same model as snap.wp: each team's projected total and spread (me.live,
   me.sd), a normal curve. A quiet game can never take back points already scored (the drop is at most the points he has left).
   Rows: { id, who: 'me' | 'op', lo, hi, swing } with lo / hi the win chance (0..1) after his quiet / big game, sorted by swing. */
export function swingRows(me, op, max = 6) {
  if (!me || !op || !fin(me.live) || !fin(op.live) || !fin(me.sd) || !fin(op.sd)) return { base: null, rows: [] };
  const diff = me.live - op.live, v = me.sd * me.sd + op.sd * op.sd, base = winAt(diff, v);
  const rows = [];
  for (const [t, who, sign] of [[me, 'me', 1], [op, 'op', -1]]) {
    for (const x of t.S || []) {
      if (!x || !(x.rem > 0.2)) continue;
      const sd = playerSd(x.rem), rest = Math.max(0, v - sd * sd);
      const quiet = -Math.min(x.rem, Z80 * sd), big = Z80 * sd;
      const lo = winAt(diff + sign * quiet, rest), hi = winAt(diff + sign * big, rest);
      rows.push({ id: x.id, who, x, lo, hi, swing: Math.abs(hi - lo) });
    }
  }
  rows.sort((a, b) => b.swing - a.swing);
  return { base, rows: rows.slice(0, max) };
}

/* The win-chance move around one feed item, from ESPN's win-chance history of the matchup on screen (snap.hist: [{ t, wp }]).
   before = the last reading at or before the change, after = the first reading at least `settle` ms after it; both must lie within
   `near` ms of the change. Nothing when either is missing, when the move rounds to under one point, for a catch-up item, or when
   another play of this matchup falls between the two readings (then the move cannot be pinned on this one). Items of the same play
   (same play text: a passer and his receiver) share the move. Returns { from, to } as 0..1, or null. */
export function wpMove(x, feed, hist, opt = {}) {
  const near = opt.near ?? 150000, settle = opt.settle ?? 20000;
  if (!x || x.catchup || !fin(x.t) || !Array.isArray(hist) || hist.length < 2) return null;
  let b = null, a = null;
  for (const p of hist) {
    if (!p || !fin(p.t) || !fin(p.wp)) continue;
    if (p.t <= x.t) b = p; else if (p.t >= x.t + settle) { a = p; break; }
  }
  if (!b || !a || x.t - b.t > near || a.t - x.t > near) return null;
  if (Math.round(a.wp * 100) === Math.round(b.wp * 100)) return null;
  const same = y => y === x || (x.play && y.play === x.play);
  for (const y of feed || []) if (y && !same(y) && fin(y.t) && y.t > b.t && y.t <= a.t && Math.abs(y.d) >= 0.05) return null;
  return { from: b.wp, to: a.wp };
}

/* One number for a game from the two markets: the average of Kalshi's and Polymarket's fair prices for one side, only when both are
   two-sided books (src 'mid'), neither is wide, and neither venue has stopped refreshing. gap = how far apart they are (0..1).
   Returns { p, gap } or null: with one venue missing or stale there is no consensus, each venue still shows its own row. */
export function consensus(k, pm, kOld, pOld) {
  if (!k || !pm || kOld || pOld) return null;
  const ok = s => s && fin(s.p) && s.src === 'mid' && !s.wide;
  if (!ok(k) || !ok(pm)) return null;
  return { p: (k.p + pm.p) / 2, gap: Math.abs(k.p - pm.p) };
}

/* Red zone: the live games in which the offense is inside the 20 and somebody of this matchup plays. `games` are the one-source game
   views (games.js mg()), `byGame` the snapshot's players per game. Returns [{ gid, ab (team with the ball), dd, me: [names], op: [names] }]. */
const RZ_DEF = /^(D\/ST|DST|DEF|DL|DE|DT|LB|DB|CB|S|EDR)$/i;
export function redZone(games, byGame) {
  const out = [];
  for (const g of games || []) {
    if (!g || g.state !== 'in' || !g.sit || !g.sit.red) continue;
    const bg = byGame && byGame[g.id]; if (!bg) continue;
    const ab = g.sit.poss == null ? '' : String(g.sit.poss) === String(g.home.id) ? g.home.ab : String(g.sit.poss) === String(g.away.id) ? g.away.ab : '';
    // only the players this drive can score for or against: the offense with the ball, the defense facing it
    const inPlay = p => !ab || !p.ab || (RZ_DEF.test(p.pos || '') ? p.ab !== ab : p.ab === ab);
    const me = (bg.me || []).filter(inPlay).map(p => p.n), op = (bg.op || []).filter(inPlay).map(p => p.n);
    if (!me.length && !op.length) continue;
    out.push({ gid: g.id, ab, dd: g.sit.dd || '', me, op });
  }
  return out;
}
