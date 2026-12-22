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
// The spread main.js gives one player's points still to come (liveproj.js playerSd, the same rule: keep the two identical; a test compares
// them): (0.5 x his full-game projection + 2.5) x sqrt(share of the game left), the full-game projection being rem / frac; a live D/ST
// takes its model's P10-P90 range. x: a lineup row { rem, liveSrc, liveModel, g: { state, frac } }.
export function playerSd(x) {
  if (!x) return 0;
  const g = x.g || {}, st = g.state;
  if (st === 'FINAL' || st === 'BYE') return 0;
  const m = x.liveModel;
  if (x.liveSrc === 'model' && m && Number.isFinite(m.p10) && Number.isFinite(m.p90)) return Math.max(0, (m.p90 - m.p10) / (2 * Z80));
  const rem = Number(x.rem) || 0;
  if (!(rem > 0)) return 0;
  const f = st === 'LIVE' ? Math.min(1, Math.max(0, g.frac == null ? 1 : Number(g.frac))) : 1;
  if (!(f > 0)) return 0;
  return (0.5 * rem / f + 2.5) * Math.sqrt(f);
}
// a matchup is a step (decided) only when there is no spread at all; otherwise the curve, so the chance runs smoothly to 0 or 1 (AS-02)
const winAt = (diff, v) => (v < 1e-6 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : Phi(diff / Math.sqrt(v)));

/* "Who swings it": for each starter with points still to come (a live D/ST: whose model range is still open), the focused team's win chance if that one player has a quiet game
   (his P10) or a big one (his P90), everyone else unchanged. Same model as snap.wp: each team's projected total and spread (me.live,
   me.sd), a normal curve. A quiet game can never take back points already scored (the drop is at most the points he has left).
   Rows: { id, who: 'me' | 'op', lo, hi, swing } with lo / hi the win chance (0..1) after his quiet / big game, sorted by swing. */
export function swingRows(me, op, max = 6) {
  if (!me || !op || !fin(me.live) || !fin(op.live) || !fin(me.sd) || !fin(op.sd)) return { base: null, rows: [] };
  const diff = me.live - op.live, v = me.sd * me.sd + op.sd * op.sd, base = winAt(diff, v);
  const rows = [];
  for (const [t, who, sign] of [[me, 'me', 1], [op, 'op', -1]]) {
    for (const x of t.S || []) {
      if (!x) continue;
      // a live D/ST's quiet and big games are its model's P10 and P90 (its mean can sit below its points so far: AS-05)
      const m = x.liveSrc === 'model' && x.g && x.g.state === 'LIVE' && x.liveModel && Number.isFinite(x.liveModel.p10) && Number.isFinite(x.liveModel.p90) && fin(x.live) ? x.liveModel : null;
      if (m ? !(m.p90 - m.p10 > 0.2) : !(x.rem > 0.2)) continue;
      const sd = playerSd(x), rest = Math.max(0, v - sd * sd);
      if (!(sd > 0)) continue;
      const quiet = m ? Math.min(0, m.p10 - x.live) : -Math.min(x.rem, Z80 * sd), big = m ? Math.max(0, m.p90 - x.live) : Z80 * sd;
      const lo = winAt(diff + sign * quiet, rest), hi = winAt(diff + sign * big, rest);
      rows.push({ id: x.id, who, x, lo, hi, swing: Math.abs(hi - lo) });
    }
  }
  rows.sort((a, b) => b.swing - a.swing);
  return { base, rows: rows.slice(0, max) };
}

/* The win-chance move of one feed item, from ESPN's win-chance history of the matchup on screen (snap.hist: [{ t, wp, me, op }]).
   The main process stamps an item with the time of the reading that first holds its change (the hist point of the same tick; older
   items were stamped a few ms after it). after = that reading (within `tol` ms of the item), before = the reading just before it, at
   most `near` ms older; when both carry the totals (me, op), they must differ, or the change is not between them (AS-03).
   Nothing when either reading is missing, when the move rounds to under one point, for a catch-up item, or when another play of this
   matchup is in the same reading (the move cannot be pinned on this one). `feed` = this matchup's items. Items of the same play (same
   play text: a passer and his receiver) share the move. Returns { from, to } as 0..1, or null. */
export function wpMove(x, feed, hist, opt = {}) {
  const near = opt.near ?? 150000, tol = opt.tol ?? 1000;
  if (!x || x.catchup || !fin(x.t) || !Array.isArray(hist) || hist.length < 2) return null;
  let b = null, a = null;
  for (const p of hist) {
    if (!p || !fin(p.t) || !fin(p.wp)) continue;
    if (p.t < x.t - tol) b = p; else { if (p.t <= x.t + tol) a = p; break; }
  }
  if (!b || !a || a.t - b.t > near) return null;
  if (fin(a.me) && fin(b.me) && fin(a.op) && fin(b.op) && a.me === b.me && a.op === b.op) return null;
  if (Math.round(a.wp * 100) === Math.round(b.wp * 100)) return null;
  const same = y => y === x || (x.play && y.play === x.play);
  for (const y of feed || []) if (y && !same(y) && !y.catchup && fin(y.t) && Math.abs(y.t - a.t) <= tol && Math.abs(y.d) >= 0.05) return null;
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
    // GC-02: a red zone needs a down in play and a team with the ball (after a score both sources keep the try's spot until the kickoff)
    if (!(Number.isInteger(g.sit.down) && g.sit.down >= 1 && g.sit.down <= 4)) continue;
    const bg = byGame && byGame[g.id]; if (!bg) continue;
    const ab = g.sit.poss == null ? '' : String(g.sit.poss) === String(g.home.id) ? g.home.ab : String(g.sit.poss) === String(g.away.id) ? g.away.ab : '';
    if (!ab) continue;
    // only the players this drive can score for or against: the offense with the ball, the defense facing it
    const inPlay = p => !ab || !p.ab || (RZ_DEF.test(p.pos || '') ? p.ab !== ab : p.ab === ab);
    const me = (bg.me || []).filter(inPlay).map(p => p.n), op = (bg.op || []).filter(inPlay).map(p => p.n);
    if (!me.length && !op.length) continue;
    out.push({ gid: g.id, ab, dd: g.sit.dd || '', me, op });
  }
  return out;
}

/* Points left on the bench: the best lineup this team could have started, from points already scored, under the league's slot rules.
   Only when it is true to say: every starter and every bench player is final (or on bye), and every one carries player.el (the starting
   slot ids he may fill, from main.js FA.canPlay). Live, upcoming or projected points never count. The slots are the ones the starters
   fill (an empty lineup slot is not seen). Exact: a search over slots, the most constrained first, memoised on who is used.
   Returns null when it cannot be said; else { best, scored, left, swaps: [{ inN, inId, inPts, outN, outId, outPts, slot }] } with left = best - scored
   and the swaps (at most `max`) that explain it: the players the best lineup adds, each against the starter it drops (largest gain first). */
const DONE = s => s === 'FINAL' || s === 'BYE';
export function bestLineup(S, bn, max = 2) {
  const st = Array.isArray(S) ? S.filter(Boolean) : [], bench = Array.isArray(bn) ? bn.filter(Boolean) : [];
  const all = [...st, ...bench];
  if (!st.length || all.length > 30) return null;
  if (!all.every(x => x.g && DONE(x.g.state) && Array.isArray(x.el) && fin(x.slot))) return null;
  const val = x => (x.g.state === 'BYE' ? 0 : fin(x.act) ? x.act : 0);
  const name = {}; for (const x of st) name[x.slot] = x.slotName || '';
  const cand = sl => all.map((x, i) => (x.el.includes(sl) ? i : -1)).filter(i => i >= 0);
  const slots = st.map(x => x.slot).map(sl => ({ sl, c: cand(sl) })).sort((a, b) => a.c.length - b.c.length);
  // a starter keeps his place on a tie: a hair of credit for being in the lineup already, so no swap is shown that gains nothing
  const starter = new Set(st.map(x => x.id)), v = all.map(x => val(x) + (starter.has(x.id) ? 1e-7 : 0));
  const memo = new Map();
  const go = (k, mask) => {
    if (k === slots.length) return { t: 0, pick: [] };
    const key = k * 1073741824 + mask;   // mask < 2^30
    if (memo.has(key)) return memo.get(key);
    let best = { t: -Infinity, pick: [] };
    for (const i of slots[k].c) {
      if (mask & (1 << i)) continue;
      const r = go(k + 1, mask | (1 << i));
      if (r.t + v[i] > best.t) best = { t: r.t + v[i], pick: [[slots[k].sl, i], ...r.pick] };
    }
    { const r = go(k + 1, mask); if (r.t > best.t) best = { t: r.t, pick: r.pick }; }   // a slot nobody can fill stays empty
    memo.set(key, best);
    return best;
  };
  const r = go(0, 0);
  const chosen = new Map(r.pick.map(([sl, i]) => [all[i].id, sl]));
  const best = r.pick.reduce((a, [, i]) => a + val(all[i]), 0), scored = st.reduce((a, x) => a + val(x), 0);
  const ins = all.filter(x => chosen.has(x.id) && !starter.has(x.id)).sort((a, b) => val(b) - val(a));
  const outs = st.filter(x => !chosen.has(x.id)).sort((a, b) => val(a) - val(b));
  // each added player against a dropped starter whose slot he could have taken (the lowest scorer first); a flex shuffle falls back to any
  const pool = [...outs], swaps = ins.map(x => {
    let j = pool.findIndex(o => x.el.includes(o.slot)); if (j < 0) j = pool.length ? 0 : -1;
    const o = j >= 0 ? pool.splice(j, 1)[0] : null;
    return { inN: x.n, inId: x.id, inPts: val(x), outN: o ? o.n : '', outId: o ? o.id : null, outPts: o ? val(o) : 0, slot: (o && x.el.includes(o.slot) ? o.slotName : name[chosen.get(x.id)]) || '' };
  }).filter(s => s.inPts - s.outPts > 0.05).sort((a, b) => (b.inPts - b.outPts) - (a.inPts - a.outPts)).slice(0, max);
  const left = Math.max(0, best - scored);
  return { best: Math.max(best, scored), scored, left: left < 0.05 ? 0 : left, swaps };
}

/* Start / sit compare: two or three players who have not kicked off, side by side. Each row: ESPN's projection, the market-implied one
   (mkt.mean, P10..P90, thin), market minus ESPN. All rows share one scale (lo..hi) for the range bars.
   The verdict is the market's view through the app's model and stays silent when the numbers do not carry it:
   - kind 'nodata': any of them lacks a usable market projection (none, thin, touchdown-only, or no P10 / P90);
   - kind 'close': the top two by market projection are within a coin flip (the leader outscores the next in under `edge` of cases);
   - kind 'pick': { a, b, p }: a outscores b in about p of cases (each a normal curve with sd from his P10..P90, independent: a model).
   Returns { rows, lo, hi, verdict }. */
export function startSit(players, edge = 0.6) {
  const ps = (players || []).filter(Boolean);
  const okM = m => m && fin(m.mean) && fin(m.p10) && fin(m.p90) && m.p90 >= m.p10;
  const rows = ps.map(x => {
    const m = okM(x.mkt) ? x.mkt : null, espn = fin(x.proj) ? x.proj : null;
    return { id: x.id, x, espn, mkt: m ? { mean: m.mean, p10: m.p10, p90: m.p90, thin: m.quality === 'thin' || !!m.tdOnly } : null, diff: m && espn != null ? m.mean - espn : null };
  });
  const xs = rows.flatMap(r => [r.espn, ...(r.mkt ? [r.mkt.p10, r.mkt.p90, r.mkt.mean] : [])]).filter(fin);
  const lo = xs.length ? Math.max(0, Math.floor(Math.min(...xs) / 5) * 5) : 0, hi = xs.length ? Math.max(lo + 5, Math.ceil(Math.max(...xs) / 5) * 5) : 10;
  let verdict = { kind: 'nodata' };
  if (rows.length >= 2 && rows.every(r => r.mkt && !r.mkt.thin)) {
    const by = [...rows].sort((a, b) => b.mkt.mean - a.mkt.mean), A = by[0], B = by[1];
    const sd = r => Math.max(0.5, (r.mkt.p90 - r.mkt.p10) / (2 * Z80));
    const p = Phi((A.mkt.mean - B.mkt.mean) / Math.hypot(sd(A), sd(B)));
    verdict = p < edge ? { kind: 'close', p } : { kind: 'pick', a: A.id, b: B.id, p };
  }
  return { rows, lo, hi, verdict };
}

/* Weather as a tiebreaker in a start / sit call, the rule of the Fantasy Points weather study: weather should decide only when the two
   weather-neutral projections are within about 10% of one another, about 25% when a game has heavy rain, heavy snow, wind of 20+ mph or
   20°F and colder. rows: startSit() rows (each x carries proj = ESPN's own number, live = the app's, wx = { m, k } when a factor applies).
   gameWx(x) -> the game's weather (game.wx) or null. The pair judged is the top two by ESPN's projection.
   Returns null when weather plays no part (no factor on either, and not one indoors against one outdoors), else
   { a, b (ids, a = ahead on ESPN), gap (share of the larger number), win (0.25 with a material condition, else 0.10), tie: gap <= win,
     extreme, adj: { [id]: the ESPN number with weather }, flip (weather puts b ahead), dome (id of the one indoors when that is the
     only difference) }. Data only: startsit.js writes the sentence. */
export const WX_TIE = 0.10, WX_TIE_X = 0.25;
export function weatherCall(rows, gameWx) {
  const rs = (rows || []).filter(r => r && fin(r.espn) && r.espn > 0).sort((p, q) => q.espn - p.espn);
  if (rs.length < 2) return null;
  const [A, B] = rs, wa = A.x.wx || null, wb = B.x.wx || null;
  const roof = r => { const w = gameWx ? gameWx(r.x) : null; return w && w.roof ? w.roof : null; };
  const ra = roof(A), rb = roof(B), inA = ra === 'dome' || ra === 'retract', inB = rb === 'dome' || rb === 'retract';
  const extreme = !!(wa || wb), dome = !extreme && inA !== inB && ra && rb ? (inA ? A.id : B.id) : null;
  if (!extreme && dome == null) return null;
  const adj = r => (r.x.wx ? r.espn * r.x.wx.m : r.espn), gap = (A.espn - B.espn) / A.espn, win = extreme ? WX_TIE_X : WX_TIE;
  return { a: A.id, b: B.id, gap, win, tie: gap <= win, extreme, adj: { [A.id]: adj(A), [B.id]: adj(B) }, flip: adj(B) > adj(A), dome };
}
