'use strict';
// Market-implied fantasy projections from Kalshi player-prop ladders.
//
// Each Kalshi prop series is a ladder of "Yes" contracts ("Player: 60+ yards"), so a
// rung's price is the market's chance the stat reaches that rung. For every stat a
// player has a ladder on, we turn the rungs into a full distribution, draw correlated
// samples (Gaussian copula), score them with the league's own settings and report the
// mean and 10th/90th percentile ("floor"/"ceiling", also exposed as p10/p90). Stats Kalshi doesn't price
// (fumbles, 2-pt, bonuses, interceptions without a ladder, rushing for a WR without a rush ladder...) fall back to ESPN:
// actual points so far plus ESPN's projection scaled by the share of the game left.
//
// Every rung is priced by the shared rule in mktprice.js (mid of a two-sided book, else the last trade clamped into the
// quote, never a bare ask/2). A stat is only fitted from the market when at least MIN_RUNGS DISTINCT informative strikes identify
// it (two venues quoting one strike are one strike, their prices averaged by tightness); otherwise it stays with ESPN and the
// result says so (coverage, mktSkip). The one exception is a count stat (TD, catches) with a single tight "1+" rung: that fixes a
// Poisson mean, is marked n 1 and the projection 'thin'. Expectations are capped by BOUNDS.
//
// Pure module: no Electron, no network. Used by main.js; tested by test/mktproj.test.js.
const { fair, WIDE_MAX } = require('./mktprice');

// stat key -> Kalshi series, ESPN stat ids, kind
const STATS = {
  passYds: { ser: 'KXNFLPASSYDS', ids: [3], kind: 'cont', label: 'Pass yds' },
  passTd: { ser: 'KXNFLPASSTDS', ids: [4], kind: 'count', label: 'Pass TD' },
  rushYds: { ser: 'KXNFLRSHYDS', ids: [24], kind: 'cont', label: 'Rush yds' },
  recYds: { ser: 'KXNFLRECYDS', ids: [42], kind: 'cont', label: 'Rec yds' },
  rec: { ser: 'KXNFLREC', ids: [53], kind: 'count', label: 'Catches' },
  td: { ser: 'KXNFLTD', ids: [25, 43], kind: 'count', label: 'TD' },
  // interceptions thrown score below zero: before this ladder was read they sat in ESPN's remainder ("Other, incl. turnovers")
  passInt: { ser: 'KXNFLPASSINT', ids: [20], kind: 'count', label: 'INT' },
};
const KEYS = Object.keys(STATS);
const BY_SER = Object.fromEntries(KEYS.map(k => [STATS[k].ser, k]));
// Points per unit when the league settings don't say (ESPN PPR defaults).
const DEF_W = { 3: 0.04, 4: 4, 20: -2, 24: 0.1, 25: 6, 42: 0.1, 43: 6, 53: 1 };
// Rank correlations between stats in one game. Judgment calls, kept modest:
// catches drive receiving yards; TDs come with yardage; passing yards with passing TDs.
const RHO = { 'rec|recYds': 0.7, 'recYds|td': 0.35, 'rec|td': 0.3, 'rushYds|td': 0.35, 'passTd|passYds': 0.6 };   // rec|td: a receiver who catches more scores more (AN-13)
const N_SIMS = 4000;
// Physical bounds per stat. max: no single game gets past it (hard cap on the simulated value, above the NFL single-game
// records). maxMean: the most the market can plausibly expect for the rest of the game; a fit above it is a broken ladder,
// so the stat falls back to ESPN instead of exploding (one "1+" TD rung that had hit used to fit 16 TDs / 100 points).
const BOUNDS = {
  passYds: { max: 600, maxMean: 420 },
  passTd: { max: 7, maxMean: 4.5 },
  rushYds: { max: 350, maxMean: 180 },
  recYds: { max: 350, maxMean: 200 },
  rec: { max: 25, maxMean: 14 },
  td: { max: 6, maxMean: 2.5 },
  passInt: { max: 6, maxMean: 3 },
};
const MIN_RUNGS = 2;                     // informative rungs needed before a ladder may set a stat's mean
const INFO_LO = 0.01, INFO_HI = 0.99;    // a rung priced at or outside these says nothing about the shape (a 99c rung is as good as settled)
const SINGLE_MAX = 0.85;                 // one "1+" rung above this would imply a Poisson mean of 1.9+ TDs from a single price: not trusted
const WIDE_WEIGHT = 0.4;                 // a quote wider than 10c counts this much against a tight quote at the same strike
const TIGHT = 0.04;                      // a two-sided quote up to this wide has full weight; between it and 10c the weight falls as TIGHT / spread (8c: 0.5),
                                         // so a 6c Polymarket book does not count like a 1c Kalshi book at the same strike
const GOOD_RUNGS = { cont: 3, count: 2 }; // informative rungs per fitted stat for quality 'good'
const LEFT_TAIL = 0.15;                  // mass below the lowest rung beyond which the lower tail is a normal fit, not a line to zero
const ONE_SIDED = 0.15;                  // a ladder entirely in one tail (lowest rung under 15% likely, or highest over 85%) does not bracket the bulk
// The unpriced remainder still to come (ESPN's projection x time left) is uncertain too: its sd is REST_SD x sqrt(|points|), so it shrinks
// with the game time left. Judgment calls: turnovers are roughly Poisson at 2 points each (a quarterback's remainder is mostly
// turnovers and some rushing); a skill player's unpriced yards and catches run wider per point.
const REST_SD = { QB: 1.4, RB: 1.8, WR: 1.8, TE: 1.8 }, REST_SD_DEF = 1.8;
const MKT_SHARE = 0.5;                   // the market must price at least this share of the points still to come, else 'thin'
const MIN_SPAN = 0.5;                    // yards: the rungs must also cover this much probability (lowest minus highest survival), else 'thin'
const OPEN_STAKE = 0.25;                 // in-game: a weak ladder makes the projection 'thin' only if it carries this share of the priced points to come

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// lineupSlotId by position, for ESPN's per-slot scoring overrides
const SLOT_OF = { QB: 0, RB: 2, WR: 4, TE: 6, 'D/ST': 16, K: 17 };
// A present scoringItems list is the whole truth: a stat it does not list scores 0 (not full-PPR defaults).
// pointsOverrides ({ lineupSlotId: points }) are kept in w._o and applied per player by weightsFor().
function weightsFrom(settings) {
  const items = settings && settings.scoringSettings && settings.scoringSettings.scoringItems;
  if (!Array.isArray(items) || !items.length) return { ...DEF_W };
  const w = {}, o = {};
  for (const id of Object.keys(DEF_W)) w[id] = 0;
  for (const it of items) {
    if (!it || w[it.statId] === undefined) continue;
    if (typeof it.points === 'number') w[it.statId] = it.points;
    if (it.pointsOverrides && typeof it.pointsOverrides === 'object') {
      for (const [slot, pts] of Object.entries(it.pointsOverrides)) if (typeof pts === 'number') (o[slot] || (o[slot] = {}))[it.statId] = pts;
    }
  }
  if (Object.keys(o).length) w._o = o;
  return w;
}
// Weights for one player: his position's override set (a TE-premium bonus follows the TE into FLEX), then the override set of the
// lineup slot he is in, when that slot has its own (bench, IR and slots without one add nothing).
function weightsFor(w, slot, pos) {
  w = w || DEF_W;
  if (!w._o) return w;
  const ps = SLOT_OF[pos], os = slot == null || slot === 20 || slot === 21 || slot === ps ? null : slot;
  return w._o[ps] || (os != null && w._o[os]) ? { ...w, ...(w._o[ps] || {}), ...(os != null ? w._o[os] || {} : {}) } : w;
}

// One rung -> { t: "X >= t", p, src }. Null when it has no usable price.
function rung(m, kind, ser) {
  let t = null;
  const mm = String(m.line || '').match(/(\d+(?:\.\d+)?)\s*\+/);
  if (mm) t = Number(mm[1]);
  else if (m.strike != null && isFinite(m.strike)) t = Math.floor(Number(m.strike)) + 1;
  else if (ser === 'KXNFLTD') t = 1; // "anytime TD" with no number
  if (t == null || !isFinite(t)) return null;
  let p = null, src = '', sp = null;
  if (m.status === 'finalized' || m.status === 'settled' || m.status === 'determined') { p = m.result === 'yes' ? 1 : m.result === 'no' ? 0 : null; src = 'settled'; }
  if (p == null && m.hit) { p = 1; src = 'hit'; }
  if (p == null) {
    // Shared rule: mid of a two-sided book even when wide (the last trade can be badly stale in-game),
    // else the last trade clamped into the quote; a bare ask or an empty book gives no price at all.
    const f = fair(m);
    if (f.p != null) { p = f.p; src = f.src === 'mid' ? (f.wide ? 'mid (wide)' : 'mid') : 'last'; if (f.src === 'mid') sp = Math.abs(Number(m.ask) - Number(m.bid)); }   // 'ask'/'bid' (clamped quote) count as last
  }
  if (p == null || !isFinite(p)) return null;
  return { t, p: clamp(p, 0, 1), src, ...(sp > TIGHT + 1e-9 ? { sp } : {}) };   // sp: the quote's width, only when it costs weight
}

// Pool-adjacent-violators (weighted): make survival probs non-increasing in t.
function monotone(rs) {
  const blocks = [];
  const mean = b => b.s / b.n;
  for (const r of rs) {
    const w = r.w == null ? 1 : r.w;
    blocks.push({ s: r.p * w, n: w, items: [r] });
    while (blocks.length > 1 && mean(blocks[blocks.length - 2]) < mean(blocks[blocks.length - 1])) {
      const y = blocks.pop(), x = blocks[blocks.length - 1];
      x.s += y.s; x.n += y.n; x.items.push(...y.items);
    }
  }
  const out = [];
  for (const b of blocks) for (const r of b.items) out.push({ t: r.t, p: mean(b), w: r.w == null ? 1 : r.w });
  return out;
}

// Reads one stat's ladder: rungs sorted by threshold, duplicates averaged (wide quotes down-weighted), monotone,
// consistent with the stat so far. A rung that has hit (settled yes / box score) means the stat is at least its
// strike, so cur is raised to it whatever ESPN's (lagging) count says. nInf = distinct strikes that can identify the stat
// (an average of one or more venues, priced between INFO_LO and INFO_HI); `single` = the one-tight-"1+"-rung count exception;
// dropWide = rungs with no price because their two-sided book is wider than WIDE_MAX.
function scan(ladder, kind, ser, cur0) {
  const raw = []; let dropWide = 0;
  for (const m of ladder || []) {
    const r = rung(m, kind, ser);
    if (r) raw.push(r);
    else if (m && Number(m.bid) > 0 && Number(m.ask) > 0 && Number(m.ask) - Number(m.bid) > WIDE_MAX + 1e-9) dropWide++;
  }
  let hitT = 0;
  for (const r of raw) if (r.p === 1 && (r.src === 'settled' || r.src === 'hit') && r.t > hitT) hitT = r.t;
  const cur = Math.max(cur0 || 0, hitT);
  const by = new Map();
  for (const r of raw) {
    const wide = r.src === 'mid (wide)', wt = wide ? WIDE_WEIGHT : r.sp ? clamp(TIGHT / r.sp, WIDE_WEIGHT, 1) : 1, live = r.src !== 'settled' && r.src !== 'hit';
    const e = by.get(r.t) || { t: r.t, s: 0, w: 0, live: 0, wide: 0, tight: 0 };
    e.s += r.p * wt; e.w += wt; if (live) { e.live++; if (wide) e.wide++; if (r.src === 'mid') e.tight++; }
    by.set(r.t, e);
  }
  const inf = [...by.values()].filter(e => e.t > cur && e.live > 0 && e.s / e.w > INFO_LO && e.s / e.w < INFO_HI);
  const nInf = inf.length, nWide = inf.filter(e => e.wide === e.live).length;
  const single = kind === 'count' && ser !== 'KXNFLPASSINT' && nInf === 1 && inf[0].t === 1 && inf[0].tight > 0 && inf[0].s / inf[0].w <= SINGLE_MAX;
  let rs = [...by.values()].map(e => ({ t: e.t, p: e.s / e.w, w: e.w })).sort((x, y) => x.t - y.t);
  rs = rs.map(r => (r.t <= cur ? { t: r.t, p: 1, w: r.w } : r));
  rs = monotone(rs).filter(r => r.t > cur);   // rungs already reached carry no information beyond cur
  return { rs, cur, hitT, nInf, nWide, single, dropWide, nRaw: raw.length };
}
const ladderFor = (ladder, kind, ser, cur) => scan(ladder, kind, ser, cur).rs;

// ---------- continuous stats (yards) ----------
const probit = p => { let lo = -8, hi = 8; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (Phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
// Piecewise-linear CDF through the rungs, starting at max(cur, 0); exponential tail above, capped at `cap`.
// When the lowest rung leaves more than LEFT_TAIL of the mass below it, the part below is not a straight line to zero: it follows a
// normal through the two lowest rungs (the same two-rung fit the exponential tail uses at the top), truncated at max(cur, 0).
function contDist(rs, cur, cap = Infinity) {
  const lo = Math.max(0, cur || 0);
  const pts = [{ x: lo, F: 0 }];
  for (const r of rs) {
    const x = Math.max(lo + 0.5, r.t - 0.5); // "60+" ~ X > 59.5
    const F = clamp(1 - r.p, 0, 0.999);
    const last = pts[pts.length - 1];
    if (x <= last.x) { last.F = Math.max(last.F, F); continue; }
    pts.push({ x, F: Math.max(F, last.F) });
  }
  if (pts.length < 2) return null;
  const a = pts[pts.length - 1], b = pts[pts.length - 2];
  const Sa = 1 - a.F, Sb = 1 - b.F;
  // Tail scale (AM-06): a log-linear fit of the survival over every rung priced at or under 30% when there are 3 or more (two nearly
  // flat penny quotes at the top no longer set it alone); else the decay between the top two rungs; else ~35% of the top rung.
  // Capped at 0.3 x the top strike: a flat top used to give a tail up to 0.6 x, adding a few yards to the mean.
  let lam = (pts.length > 2 && Sb > Sa && Sa > 0) ? (a.x - b.x) / Math.log(Sb / Sa) : 0.35 * a.x;
  const tl = pts.slice(1).filter(p => 1 - p.F <= 0.3 && 1 - p.F > 0);
  if (tl.length >= 3) {
    const mx = tl.reduce((t, p) => t + p.x, 0) / tl.length, my = tl.reduce((t, p) => t + Math.log(1 - p.F), 0) / tl.length;
    const sxy = tl.reduce((t, p) => t + (p.x - mx) * (Math.log(1 - p.F) - my), 0), sxx = tl.reduce((t, p) => t + (p.x - mx) ** 2, 0);
    if (sxx > 0 && sxy < 0) lam = -sxx / sxy;
  }
  lam = clamp(lam, Math.max(4, 0.08 * a.x), Math.max(8, 0.3 * a.x));
  let gl = null;
  if (pts.length >= 3 && pts[1].F > LEFT_TAIL && pts[1].F < 0.999 && pts[2].F > pts[1].F) {
    const z1 = probit(pts[1].F), z2 = probit(Math.min(pts[2].F, 0.999)), sg = (pts[2].x - pts[1].x) / (z2 - z1);
    if (sg > 0 && isFinite(sg)) { const mu = pts[1].x - sg * z1, Fl = Phi((lo - mu) / sg); if (Fl < pts[1].F) gl = { mu, sg, Fl }; }
  }
  const q = u => {
    let x = a.x;
    if (gl && u < pts[1].F) return Math.min(Math.max(cap, lo), Math.max(lo, gl.mu + gl.sg * probit(gl.Fl + (u / pts[1].F) * (pts[1].F - gl.Fl))));
    if (u >= a.F) {
      if (Sa > 0) x = a.x + Math.min(6 * lam, lam * Math.log(Sa / Math.max(1e-9, 1 - u)));
    } else {
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1], p1 = pts[i];
        if (u <= p1.F) { x = p1.F > p0.F ? p0.x + (p1.x - p0.x) * (u - p0.F) / (p1.F - p0.F) : p1.x; break; }
      }
    }
    return Math.min(Math.max(cap, lo), x);
  };
  let mean = 0;
  for (let i = 0; i < 400; i++) mean += q((i + 0.5) / 400);
  return { q, mean: mean / 400 };
}

// ---------- count stats (catches, TDs) ----------
const MAXK = 40;
function nbPmf(mu, r) {
  const p = new Array(MAXK + 1);
  if (!isFinite(r)) { // Poisson
    p[0] = Math.exp(-mu);
    for (let k = 1; k <= MAXK; k++) p[k] = p[k - 1] * mu / k;
  } else {
    const q = r / (r + mu);
    p[0] = Math.pow(q, r);
    for (let k = 1; k <= MAXK; k++) p[k] = p[k - 1] * ((k - 1 + r) / k) * (1 - q);
  }
  return p;
}
function truncate(p, cur, cap) {
  const out = p.slice();
  for (let k = 0; k <= MAXK; k++) if (k < cur || k > cap) out[k] = 0;
  const s = out.reduce((a, b) => a + b, 0);
  return s > 0 ? out.map(x => x / s) : null;
}
// Fit mean (and dispersion when there are 2+ rungs) by weighted least squares on P(X >= t); support capped at `cap`.
function countDist(rs, cur, cap = MAXK) {
  if (!rs.length) return null;
  cap = Math.min(MAXK, Math.max(cap, cur || 0));
  const rsGrid = rs.length >= 2 ? [Infinity, 30, 12, 6, 3] : [Infinity];
  let best = null;
  for (const r of rsGrid) {
    for (let mu = 0.03; mu < 16; mu *= 1.04) {
      const pm = truncate(nbPmf(mu, r), cur, cap);
      if (!pm) continue;
      const sv = new Array(MAXK + 2).fill(0);
      for (let k = MAXK; k >= 0; k--) sv[k] = sv[k + 1] + pm[k];
      let err = 0;
      for (const x of rs) err += (x.w == null ? 1 : x.w) * Math.pow(sv[Math.min(MAXK + 1, Math.ceil(x.t))] - x.p, 2);
      if (!best || err < best.err) best = { err, pm };
    }
  }
  if (!best) return null;
  const cdf = []; let c = 0, mean = 0;
  best.pm.forEach((x, k) => { c += x; cdf.push(c); mean += x * k; });
  return { q(u) { for (let k = 0; k <= MAXK; k++) if (u <= cdf[k]) return k; return MAXK; }, mean };
}

// ---------- sampling ----------
const { rng, cholesky, Phi, hash } = require('./mathutil');   // shared with dstproj.js and main.js (FT-17)

// Sum of a stat object's fantasy points over the given ESPN stat ids.
function ptsOf(o, ids, w) {
  if (!o) return 0;
  let s = 0;
  for (const id of ids) {
    const ap = o.ap && o.ap[id];
    s += ap != null ? ap : ((o.st && o.st[id]) || 0) * w[id];
  }
  return s;
}

/**
 * @param items  pickProps() output for one player
 * @param opt    { w: weights (weightsFrom), slot/pos: the player's lineup slot id / position (per-slot scoring overrides),
 *               act, proj, frac, a: {st, ap}, pr: {st, ap} }
 *               act/proj = ESPN totals; frac = share of the game left (1 pre-game);
 *               a / pr = ESPN actual / projected stat + appliedStat maps (by stat id), each optionally with neg: the sum of
 *               that entry's negative appliedStats (pickStats builds all three)
 * @returns { mean, floor, ceil, p10, p90, cov: [labels of market-fitted stats], coverage: [{ key, label, src: 'market'|'espn', n, nWide, reason? }],
 *            parts: { a, m, e } (scored so far, still to come priced by the markets, still to come from ESPN; they add up to mean),
 *            quality: 'good'|'thin', tdOnly (only touchdown ladders were fitted), mktShare (share of the points still to come that the
 *            market prices, 0..1), det } or null when no stat could be fitted from the market. mean is exact (not simulated); the range
 *            includes the spread of the ESPN-sourced remainder (det.rest.sd).
 *            floor/ceil are the 10th/90th percentiles (same numbers as p10/p90), not bounds.
 */
function project(items, opt) { return build(items, opt).r; }
// The mean and its attribution only (no simulation, no memo): for re-pricing a ladder at many past times (projhist.js).
function projectLite(items, opt) { return build(items, { ...opt, lite: true }).r; }
// Plain-English reason a stat's ladder was not used, for mktSkip.
const SKIP_WORDS = r => (/fewer than/.test(r) ? 'only one price point' : /implausible/.test(r) ? 'implausible' : /no fit/.test(r) ? 'implausible' : /low end/.test(r) ? 'prices only cover the low end' : r);
function build(items, opt) {
  const w = weightsFor(opt.w, opt.slot, opt.pos);
  const inGame = opt.frac != null && opt.frac < 1;   // a game under way (frac 1 before kickoff): the quality tests below differ (AM-04)
  const dists = [], keys = [], raws = [], fitted = [], espn = [], seen = new Set(), skip = [];
  for (const it of items || []) {
    const k = BY_SER[it.ser];
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const S = STATS[k], B = BOUNDS[k];
    const cur0 = S.ids.reduce((a, id) => a + ((opt.a && opt.a.st && opt.a.st[id]) || 0), 0);
    const sc = scan(it.ladder, S.kind, S.ser, cur0);
    const cov = { key: k, label: S.label, n: sc.nInf, nWide: sc.nWide };
    const out = reason => {
      espn.push({ ...cov, src: 'espn', reason, cur: sc.cur, espnCur: cur0 });
      const priced = (it.ladder || []).map(m => ({ m, r: rung(m, S.kind, S.ser) })).filter(x => x.r && x.r.t > sc.cur && x.r.src !== 'settled' && x.r.src !== 'hit');
      if (sc.hitT > cur0 || (!priced.length && !sc.dropWide)) return;
      skip.push({ label: S.label, line: priced.length ? priced.map(x => String(x.m.line || x.r.t + '+')).join(', ') : (it.ladder || []).map(m => String(m.line || '')).filter(Boolean).join(', '),
        p: priced.length ? Math.round(priced.reduce((a, x) => a + x.r.p, 0) / priced.length * 1000) / 1000 : null,
        reason: !priced.length ? 'quote too wide' : SKIP_WORDS(reason) });
    };
    if (sc.nInf < MIN_RUNGS && !sc.single) { out(sc.hitT > cur0 ? 'hit, nothing left to price' : 'fewer than ' + MIN_RUNGS + ' informative rungs'); continue; }
    const d = S.kind === 'cont' ? contDist(sc.rs, sc.cur, B.max) : countDist(sc.rs, sc.cur, B.max);
    if (!d) { out('no fit'); continue; }
    if (d.mean - sc.cur > B.maxMean) { out('implausible (expects ' + Math.round((d.mean - sc.cur) * 10) / 10 + ' more)'); continue; }
    const lowS = sc.rs.length ? sc.rs[0].p : 1, highS = sc.rs.length ? sc.rs[sc.rs.length - 1].p : 0;
    // Yards whose highest strike is still very likely reached: the ladder only says "more than that", and the fitted tail undershoots
    // badly (rungs 10+ at 95% and 15+ at 92% read 22 yards where ESPN says 60). The stat stays with ESPN.
    if (S.kind === 'cont' && highS > 1 - ONE_SIDED) { out('prices only cover the low end'); continue; }
    // the bulk is left to the fitted tails. In a game under way (AM-04 / LD-04) much of what is left sits at "no more" (no further catch),
    // so the pre-game tests misread healthy ladders: a count ladder whose next rung is unlikely is not open (the mass at the current count
    // is pinned by that very rung: late in a game "1+ TD" at 6% is the whole answer), only one whose top rung is still likely; a yards
    // ladder must span half of the mass above its lowest rung (46% -> 4% does), not half of all the mass. Weighed below by the points it carries.
    const open = !inGame ? lowS < ONE_SIDED || highS > 1 - ONE_SIDED || (S.kind === 'cont' && lowS - highS < MIN_SPAN)
      : S.kind === 'count' ? highS > 1 - ONE_SIDED : lowS < ONE_SIDED || lowS - highS < MIN_SPAN * lowS;
    dists.push(d); keys.push(k); fitted.push({ ...cov, src: 'market', cur: sc.cur, open });
    // what we read off the ladder, for the breakdown view
    const fairMap = new Map(sc.rs.map(r => [r.t, r.p]));
    raws.push({ cur: sc.cur, n: sc.nInf, rungs: (it.ladder || []).map(m => ({ m, r: rung(m, S.kind, S.ser) })).filter(x => x.r).sort((a, b) => a.r.t - b.r.t)
      .map(({ m, r }) => ({ line: String(m.line || r.t + '+'), venue: m.venue || 'Kalshi', t: r.t, raw: Math.round(r.p * 1000) / 1000, src: r.src, fair: r.t <= sc.cur ? 1 : (fairMap.has(r.t) ? Math.round(fairMap.get(r.t) * 1000) / 1000 : null) })) });
  }
  if (!keys.length) return { r: null, skip };

  // Points per unit for each stat (TD: average of rush/rec TD values).
  const unitOf = k => STATS[k].ids.reduce((a, id) => a + w[id], 0) / STATS[k].ids.length;
  const unit = keys.map(unitOf);
  // Everything the market doesn't price: ESPN actual so far + ESPN projection for the rest of the game.
  const ids = keys.flatMap(k => STATS[k].ids);
  const frac = clamp(opt.frac == null ? 1 : opt.frac, 0, 1);
  // If ESPN's projection has no per-stat detail we can't tell which part Kalshi already covers;
  // count none of it rather than double-count the whole projection.
  const hasPr = !!opt.pr && ids.some(id => (opt.pr.ap && opt.pr.ap[id] != null) || (opt.pr.st && opt.pr.st[id] != null));
  // The remainder may be negative: interceptions and lost fumbles score below zero, and clamping it at 0 put every quarterback
  // about 2 points too high (more in-game, once the points already lost were erased). It can not be lower than the negative-scoring
  // stats themselves, so when the caller passes their sum (`neg` on a / pr, see negPts) a bigger gap is treated as a mismatch
  // between ESPN's total and its per-stat detail, not as lost points.
  const floorOf = o => (o && typeof o.neg === 'number' ? Math.min(0, o.neg) - 0.05 : -Infinity);
  const restProj = hasPr ? Math.max(floorOf(opt.pr), (opt.proj || 0) - ptsOf(opt.pr, ids, w)) : 0;
  // A stat the market says is already reached but ESPN has not counted yet (ESPN lag) still scores.
  const lag = espn.reduce((a, e) => a + Math.max(0, e.cur - e.espnCur) * unitOf(e.key), 0);
  const restAct = Math.max(floorOf(opt.a), (opt.act || 0) - ptsOf(opt.a, ids, w));
  const rest = restAct + restProj * frac + lag;
  // Attribution: what the number is made of. a = points already scored (ESPN's total), e = the part still to come that ESPN prices
  // (its projection of the unpriced stats x the game left; negative when that is mostly turnovers), m = the part still to come that the
  // markets price (the rest: a + m + e is the mean, to the rounding).
  const r1 = x => Math.round(x * 10) / 10;
  const partsOf = mean => { const a = r1(opt.act || 0), e = r1(restProj * frac); return { a, e, m: r1(r1(mean) - a - e) }; };
  if (opt.lite) { const mean = rest + keys.reduce((s, k, i) => s + unit[i] * dists[i].mean, 0); return { r: { mean: r1(mean), parts: partsOf(mean) }, skip }; }   // no simulation: the mean is exact without it

  const n = keys.length;
  const C = keys.map((a, i) => keys.map((b, j) => (i === j ? 1 : RHO[[a, b].sort().join('|')] || 0)));
  const L = cholesky(C) || C.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  const rand = rng(hash(keys.join("|"))); // fixed seed per stat set: stable numbers, and ESPN-side changes shift the result exactly
  const z = new Array(n), out = new Float64Array(N_SIMS);
  const xs = keys.map(() => new Float64Array(N_SIMS));
  // The unpriced part still to come is not a constant: it is drawn around its mean (lognormal, so yards and catches stay above zero
  // and turnover points below it), from its own stream so the market draws do not move. Without it a player priced on touchdowns only
  // got a "likely range" that was touchdown variance alone.
  const toCome = restProj * frac, restSd = (REST_SD[opt.pos] || REST_SD_DEF) * Math.sqrt(Math.abs(toCome));
  const noisy = Math.abs(toCome) >= 0.05, lnS2 = noisy ? Math.log(1 + restSd * restSd / (toCome * toCome)) : 0, lnS = Math.sqrt(lnS2);
  const rand2 = rng(hash(keys.join('|') + '#rest'));
  const restDraw = () => { const u1 = Math.max(1e-12, rand2()), u2 = rand2(); return toCome * Math.exp(lnS * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) - lnS2 / 2); };
  const fixed = rest - toCome;
  for (let s = 0; s < N_SIMS; s++) {
    for (let i = 0; i < n; i++) { // Box-Muller
      const u1 = Math.max(1e-12, rand()), u2 = rand();
      z[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }
    let pts = noisy ? fixed + restDraw() : rest;
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let j = 0; j <= i; j++) c += L[i][j] * z[j];
      const x = dists[i].q(clamp(Phi(c), 1e-6, 1 - 1e-6));
      xs[i][s] = x;
      pts += unit[i] * x;
    }
    out[s] = pts;
  }
  // The mean is exact (the remainder plus each fitted distribution's own mean); the simulation only gives the percentiles. A mean
  // read off 4,000 draws with a fixed seed carried the same sampling error for every player with the same ladders (about +0.3).
  const mktPts = keys.map((k, i) => unit[i] * dists[i].mean);
  const mean = rest + mktPts.reduce((a, b) => a + b, 0);
  out.sort();
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  // ---- breakdown for the Market tab ----
  const stats = keys.map((k, i) => {
    const S = STATS[k], a = xs[i];
    const m = dists[i].mean;
    const sorted = Float64Array.from(a).sort();
    const cont = S.kind === 'cont';
    const rungs = raws[i].rungs.map(r => {
      const thr = cont ? r.t - 0.5 : r.t;
      let c = 0; for (let s = 0; s < N_SIMS; s++) if (a[s] >= thr) c++;
      return { ...r, model: Math.round(c / N_SIMS * 1000) / 1000 };
    });
    return { key: k, label: S.label, kind: S.kind, src: 'market', n: raws[i].n, unit: Math.round(unit[i] * 1000) / 1000, cur: raws[i].cur, exp: Math.round(m * (cont ? 1 : 100)) / (cont ? 1 : 100), lo: Math.round(q(sorted, 0.1)), hi: Math.round(q(sorted, 0.9)), pts: r1(m * unit[i]), rungs,
      // ESPN's own full-game projection of this stat, in league points (null when ESPN sent no per-stat detail)
      espn: hasPr ? r1(ptsOf(opt.pr, S.ids, w)) : null, espnN: hasPr ? Math.round(S.ids.reduce((t, id) => t + ((opt.pr.st && opt.pr.st[id]) || 0), 0) * 100) / 100 : null };
  });
  const lo = q(out, 0.01), hi = Math.max(lo + 1, q(out, 0.99)), NB = 24, step = (hi - lo) / NB, bins = new Array(NB).fill(0);
  for (let s = 0; s < N_SIMS; s++) bins[clamp(Math.floor((out[s] - lo) / step), 0, NB - 1)]++;
  const corr = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (C[i][j]) corr.push([STATS[keys[i]].label, STATS[keys[j]].label, C[i][j]]);
  const det = {
    stats, corr, sims: N_SIMS,
    espnStats: espn.map(e => ({ key: e.key, label: e.label, n: e.n, reason: e.reason, cur: e.cur })),
    rest: { act: r1(restAct), proj: r1(restProj), frac: Math.round(frac * 100) / 100, lag: r1(lag), pts: r1(rest), noDetail: !hasPr && (opt.proj || 0) > 0 },
    hist: { lo: r1(lo), step: Math.round(step * 100) / 100, bins },
    p: { p25: r1(q(out, 0.25)), p50: r1(q(out, 0.5)), p75: r1(q(out, 0.75)) },
  };
  const coverage = [...fitted, ...espn].map(e => ({ key: e.key, label: e.label, src: e.src, n: e.n, nWide: e.nWide, ...(e.reason ? { reason: e.reason } : {}) }));
  const nInf = fitted.reduce((a, e) => a + e.n, 0), nWide = fitted.reduce((a, e) => a + e.nWide, 0);
  // How much of what is still to come the market prices. Touchdown ladders alone say nothing about yards and catches, so a projection
  // resting only on them (or mostly on ESPN's remainder) is 'thin' however many rungs they have, and says so in tdOnly / mktShare.
  const tdOnly = keys.every(k => k === 'td' || k === 'passTd' || k === 'passInt');
  const mktToCome = keys.reduce((a, k, i) => a + Math.abs(unit[i]) * Math.max(0, dists[i].mean - raws[i].cur), 0), allToCome = mktToCome + Math.abs(toCome);
  const mktShare = allToCome > 0.05 ? mktToCome / allToCome : 1;
  // In a game under way a weak ladder (too few rungs, or open) makes the projection thin only when it carries at least OPEN_STAKE of the
  // market-priced points still to come: a running back's receiving yards, or a lone "1+ TD" rung worth one point of fifteen, do not
  // (AM-04). Before kickoff any weak ladder does. Mostly wide quotes, touchdowns only and a low market share stay thin in both.
  const stake = i => Math.abs(unit[i]) * Math.max(0, dists[i].mean - raws[i].cur);
  const weak = (e, i) => (e.n < GOOD_RUNGS[STATS[e.key].kind] || e.open) && (!inGame || stake(i) >= OPEN_STAKE * mktToCome);
  const thin = fitted.some(weak) || nWide * 2 > nInf || tdOnly || mktShare < MKT_SHARE;
  det.rest.sd = noisy ? r1(restSd) : 0;
  // live price points behind the fitted stats, by venue (a strike both venues quote counts for both)
  det.venues = { k: 0, p: 0 };
  for (const x of raws) for (const g of x.rungs) if (g.t > x.cur && g.src !== 'settled' && g.src !== 'hit') det.venues[g.venue === 'Polymarket' ? 'p' : 'k']++;
  const floor = r1(Math.min(q(out, 0.1), mean)), ceil = r1(Math.max(q(out, 0.9), mean));
  return { r: { mean: r1(mean), floor, ceil, p10: floor, p90: ceil, cov: keys.map(k => STATS[k].label), coverage, quality: thin ? 'thin' : 'good', parts: partsOf(mean), tdOnly, mktShare: Math.round(mktShare * 100) / 100, det }, skip };
}

// Memoized wrapper: identical inputs (same prices, stats, game fraction) reuse the last result.
const memo = new Map();
function projectCached(items, opt) { return projectFull(items, opt).r; }
// { r: the projection or null, skip: mktSkip rows } for the same inputs
function projectFull(items, opt) {
  const sig = JSON.stringify([
    (items || []).map(it => [it.ser, (it.ladder || []).map(m => [m.line, m.strike, m.status, m.result, m.hit, m.bid, m.ask, m.last, m.venue])]),
    opt.act, opt.proj, opt.frac == null ? 1 : Math.round(opt.frac * 50) / 50, opt.a, opt.pr, opt.w, opt.slot, opt.pos,
  ]);
  if (memo.has(sig)) return memo.get(sig);
  const v = build(items, opt);
  if (memo.size > 400) memo.delete(memo.keys().next().value);
  memo.set(sig, v);
  return v;
}

// "The market prices nothing more for him" (LD-01): in a live game, every rung of his ladders that he has not reached yet is at the floor
// (no bid, an ask of at most FLOOR_ASK), with at least DONE_RUNGS such rungs across at least two of the stats priced here. scan() drops
// rungs priced at 1c as saying nothing about the shape, so without this a ladder that has collapsed (a player hurt during the game) counted
// as no data at all and he kept ESPN's pre-game rate. One unreached rung with a bid, a higher ask or no quote at all (any venue) means no;
// rungs already reached, hit or settled are skipped. A market signal, not a fact about an injury: callers label it so.
// items: pickProps() output; opt.a: ESPN's actual stats so far ({ st }, as for project()). The caller checks that the game is live.
const FLOOR_ASK = 0.02, DONE_RUNGS = 5;
function marketDone(items, opt = {}) {
  let n = 0;
  const stats = new Set();
  for (const it of items || []) {
    const k = BY_SER[it && it.ser];
    if (!k) continue;
    const S = STATS[k], cur = S.ids.reduce((a, id) => a + ((opt.a && opt.a.st && opt.a.st[id]) || 0), 0);
    for (const m of it.ladder || []) {
      if (!m) continue;
      const r = rung(m, S.kind, S.ser);
      if (m.hit || m.status === 'finalized' || m.status === 'settled' || m.status === 'determined') continue;   // reached (or decided): says nothing about what is left
      const t = r ? r.t : null;
      if (t != null && t <= cur) continue;   // reached already: says nothing about what is left
      const bid = Number(m.bid) || 0, ask = m.ask == null || m.ask === '' ? null : Number(m.ask);
      if (bid > 0 || ask == null || !isFinite(ask) || ask > FLOOR_ASK + 1e-9) return false;
      n++; stats.add(k);
    }
  }
  return n >= DONE_RUNGS && stats.size >= 2;
}

const STAT_IDS = [...new Set(KEYS.flatMap(k => STATS[k].ids))];
// Sum of the negative entries of an ESPN appliedStats map (interceptions, lost fumbles...): the lowest the unpriced remainder can be.
const negPts = ap => { let s = 0; if (ap) for (const k in ap) if (typeof ap[k] === 'number' && ap[k] < 0) s += ap[k]; return s; };
// The { st, ap, neg } maps project() wants from one ESPN stats entry ({ stats, appliedStats }), limited to the stats it prices.
function pickStats(o) {
  if (!o) return null;
  const st = {}, ap = {};
  for (const id of STAT_IDS) { if (o.stats && o.stats[id] != null) st[id] = o.stats[id]; if (o.appliedStats && o.appliedStats[id] != null) ap[id] = o.appliedStats[id]; }
  return { st, ap, neg: negPts(o.appliedStats) };
}
module.exports = { project, projectLite, projectCached, projectFull, marketDone, weightsFrom, weightsFor, negPts, pickStats, STAT_IDS, STATS, BOUNDS, _t: { ladderFor, scan, contDist, countDist, monotone, rung, RHO } };
