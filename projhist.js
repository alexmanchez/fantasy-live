'use strict';
// "Through the game": how a player's market projection (mktproj.js) and what it is made of moved over time.
//
// Two sources, joined by merge():
//   recorded   one point per change while the app is open (point / push): the exact numbers the app showed, with the attribution
//              (scored so far, still to come from the markets, still to come from ESPN). Kept per fantasy week in history\proj-*.jsonl.
//   rebuilt    for the time the app was not open: the same ladders re-priced from Kalshi's own candlesticks (rebuild), mean only.
//              Before kickoff that is the model on the prices of that hour with ESPN's projection as it is now. During a game the app
//              does not know what the player had scored at that minute, so the rebuilt line is an estimate (the prices know: a rung
//              already reached trades at 99c) and carries no attribution; the renderer draws it dashed and says so.
// A point: { t, s: 0 before kickoff | 1 in play | 2 final, f: share of the game played (0..1), mean, lo, hi (P10 / P90),
//            a, m, e: the attribution (a + m + e = mean), x: the ESPN-based projection at that moment (liveproj.js), r: 1 when rebuilt }.
//
// Pure module: no Electron, no network. Used by main.js; tested by test/projhist.test.js.
const MP = require('./mktproj');

const MIN_GAP_MS = 20000;   // at most one recorded point per player every 20 s (a change of state is always kept)
const MAX_PTS = 900;        // per player and week; beyond it the older half is thinned to every second point
const GAP_MS = 5 * 60000;   // a hole this long in the recorded series is filled from the rebuilt one
const GAME_MS = 3.2 * 3600000;   // a game's length on the wall clock, for the share played of a rebuilt in-game point

const r1 = x => Math.round(x * 10) / 10;
const fin = x => typeof x === 'number' && isFinite(x);

// The point for one snapshot player (after his market projection was attached), or null when there is nothing to record.
function point(p, t) {
  if (!p || !p.g || !fin(t)) return null;
  if (p.g.state === 'FINAL') return fin(p.act) ? { t, s: 2, f: 1, mean: r1(p.act), lo: r1(p.act), hi: r1(p.act), a: r1(p.act), m: 0, e: 0, x: r1(p.act) } : null;
  const k = p.mkt;
  if (!k || !k.parts || !fin(k.mean) || (p.g.state !== 'PRE' && p.g.state !== 'LIVE')) return null;
  const live = p.g.state === 'LIVE', x = live ? p.live : p.proj;
  return { t, s: live ? 1 : 0, f: live ? Math.round((1 - Math.min(1, Math.max(0, p.g.frac == null ? 1 : p.g.frac))) * 100) / 100 : 0,
    mean: k.mean, lo: k.floor, hi: k.ceil, a: k.parts.a, m: k.parts.m, e: k.parts.e, x: fin(x) ? r1(x) : null };
}
const same = (a, b) => a.s === b.s && a.mean === b.mean && a.lo === b.lo && a.hi === b.hi && a.a === b.a && a.m === b.m && a.e === b.e && a.x === b.x;
// Adds pt to a player's series when it says something new. Returns true when it was added (the caller persists it).
function push(h, pt) {
  if (!pt) return false;
  const last = h[h.length - 1];
  if (last) {
    if (last.s === 2 || pt.t <= last.t || same(last, pt)) return false;   // a final point ends the series
    if (pt.s === last.s && pt.t - last.t < MIN_GAP_MS) return false;
  } else if (pt.s === 2) return false;   // a game that was never seen before its end has no story to tell
  h.push(pt);
  if (h.length > MAX_PTS) { const half = h.length >> 1, old = h.slice(0, half).filter((_, i) => i % 2 === 0); h.splice(0, half, ...old); }
  return true;
}

// ---------- rebuilt from price history ----------
// The Kalshi tickers behind a player's ladders (the stats mktproj.js prices), for the candlestick requests.
function tickers(items) {
  const out = [];
  for (const it of items || []) if (MP.STATS && Object.values(MP.STATS).some(S => S.ser === it.ser)) for (const m of it.ladder || []) if (m && m.ticker) out.push(m.ticker);
  return [...new Set(out)];
}
// The time grid of a rebuild: hourly from `from` to an hour before kickoff, every 2 minutes from there to `to`.
function grid(from, kick, to) {
  const ts = [], fine = kick - 3600000;
  for (let t = Math.ceil(from / 3600000) * 3600000; t < Math.min(fine, to); t += 3600000) ts.push(t);
  for (let t = Math.max(from, Math.ceil(fine / 120000) * 120000); t <= to; t += 120000) ts.push(t);
  return ts;
}
/**
 * @param o { items: the player's prop items (pickProps), candles: { [ticker]: [[tsMs, p, bid, ask, vol, last], ...] oldest first (MPR.candle rows) },
 *            times: [ms] ascending, kick: kickoff (ms), end: when the game ended (ms) or null, playedNow: share of the game played at nowT
 *            (a game in progress), nowT, opt: the MP.project options of the player as of now ({ w, slot, pos, proj, pr }) }
 * @returns [{ t, s, f, mean, r: 1 }] (a time whose ladders can not be fitted is left out)
 */
function rebuild(o) {
  const out = [], idx = {}, c = o.candles || {};
  const at = (tk, t) => { const a = c[tk]; if (!a || !a.length) return null; let i = idx[tk] || 0; while (i + 1 < a.length && a[i + 1][0] <= t) i++; idx[tk] = i; return a[i][0] <= t ? a[i] : null; };
  for (const t of o.times || []) {
    const items = [];
    for (const it of o.items || []) {
      const lad = [];
      for (const m of it.ladder || []) {
        const k = m && m.ticker ? at(m.ticker, t) : null;
        if (k) lad.push({ line: m.line, strike: m.strike, bid: k[2], ask: k[3], last: k[5], status: 'active' });
      }
      if (lad.length) items.push({ ser: it.ser, ladder: lad });
    }
    if (!items.length) continue;
    const live = t >= o.kick, over = o.end != null && t >= o.end;
    if (over) continue;
    // share of the game played at t: along the wall clock, up to what is known now (a game in progress) or a usual game length
    let f = 0;
    if (live) f = o.playedNow != null && o.nowT > o.kick ? Math.min(1, (t - o.kick) / (o.nowT - o.kick)) * o.playedNow : Math.min(1, (t - o.kick) / ((o.end != null ? o.end - o.kick : 0) || GAME_MS));
    let r = null;
    try { r = MP.projectLite(items, { ...o.opt, act: 0, a: null, frac: 1 - f }); } catch { r = null; }
    if (r && fin(r.mean)) out.push({ t, s: live ? 1 : 0, f: Math.round(f * 100) / 100, mean: r.mean, r: 1 });
  }
  return out;
}

// One series for the chart: the recorded points, with the rebuilt ones wherever the app has no reading (before its first, in holes of
// GAP_MS or more, never after its last final point).
function merge(rec, reb) {
  const a = (rec || []).slice().sort((x, y) => x.t - y.t), b = (reb || []).slice().sort((x, y) => x.t - y.t);
  if (!b.length) return a;
  if (!a.length) return b;
  const out = [];
  let j = 0;
  const take = (lo, hi) => { while (j < b.length && b[j].t < hi) { if (b[j].t > lo) out.push(b[j]); j++; } };
  take(-Infinity, a[0].t - 60000);
  for (let i = 0; i < a.length; i++) {
    out.push(a[i]);
    const nx = a[i + 1];
    while (j < b.length && b[j].t <= a[i].t + 60000) j++;
    if (nx && nx.t - a[i].t >= GAP_MS) take(a[i].t + 60000, nx.t - 60000);
  }
  const last = a[a.length - 1];
  if (last.s !== 2) take(last.t + GAP_MS, Infinity);
  return out;
}

module.exports = { point, push, tickers, grid, rebuild, merge, MIN_GAP_MS, MAX_PTS, GAP_MS };
