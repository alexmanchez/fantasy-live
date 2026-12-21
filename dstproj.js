'use strict';
// D/ST projection model: league-scored team-defense points from what the markets say about the OPPONENT's score.
//
// A D/ST's points are mostly a function of how many points the opponent scores (the points-allowed tiers), plus sacks,
// takeaways, return touchdowns and a few smaller items. Kalshi prices the first part directly:
//   KXNFLTEAMTOTAL  a ladder "Team over 20.5 points" for each team -> the full distribution of the opponent's score
//   KXNFLDSTTD      "a D/ST touchdown in the game?" (either team)   -> scales both defenses' touchdown expectation
// Where the team-total ladder is missing, the score implied by the spread/total ladders (mktprice.linesFromEvents) is used
// with a typical NFL spread around it. Everything the markets do not price (sacks, interceptions, fumble recoveries,
// yards-allowed tiers, safeties, blocked kicks) stays with ESPN's projected stats, scored with the league's own settings.
// The result is MODEL OUTPUT, not a market price, and is labelled as such wherever it is shown.
//
// In-game the same pieces are used differently (projectLive): what the defense has banked, the final points-allowed tier expected from
// the score now and the time left, and ESPN's sacks and takeaways for the time left.
//
// Pure module: no Electron, no network. Used by liveproj.js / freeagents.js / main.js; tested by test/freeagents.test.js.
const { fair, isotone } = require('./mktprice');

const SLOT_DST = 16;
// ESPN stat ids. Points-allowed tiers: [statId, lowest score, highest score].
const PA_TIERS = [[89, 0, 0], [90, 1, 6], [91, 7, 13], [92, 14, 17], [121, 18, 21], [122, 22, 27], [123, 28, 34], [124, 35, 45], [125, 46, Infinity]];
const PA_IDS = new Set(PA_TIERS.map(t => t[0]));
const SACK = [99, 100], INT = [95], FR = [96];
const TD = [93, 94, 101, 102, 103, 104, 105];   // a league scores some of these; the count is 105 (all D/ST TDs) or the sum of its parts
const MAXS = 70;
// Approximate relative frequency of a team's final score (per 1,000 NFL team-games). Only used to spread the market's mass
// inside one ladder step (a few points wide) over the scores football actually produces, so its exact values matter little.
const FREQ = [17, 0.2, 1, 28, 0.5, 1, 22, 30, 5, 15, 55, 4, 10, 48, 38, 10, 38, 65, 10, 25, 65, 40, 17, 50, 62, 12, 25, 55, 35, 12, 30, 45, 8, 15, 32, 18, 7, 14, 22, 4, 7, 10, 8, 4, 5, 6, 2, 2, 4, 2, 1, 1.5, 1, 0.5, 0.5, 0.5, 0.5];
const prior = k => (k < FREQ.length ? FREQ[k] : 0.2);
const SD_SCORE = 9.5;      // spread of one team's score around its implied total, for the spread/total fallback
const MIN_RUNGS = 4;       // informative team-total strikes needed before the ladder is used
const TD_SCALE = [0.4, 2.5];
// Rank correlations in one game (judgment calls, kept modest): a defense that is getting sacks and takeaways allows fewer
// points, and return touchdowns come from takeaways.
const KEYS = ['opp', 'sack', 'int', 'fr', 'td'];
const RHO = { 'opp|sack': -0.3, 'int|opp': -0.3, 'fr|opp': -0.2, 'opp|td': -0.15, 'int|td': 0.35, 'fr|td': 0.25 };
const N_SIMS = 4000;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r1 = x => Math.round(x * 10) / 10;
const num = x => (x != null && x !== '' && isFinite(Number(x)) ? Number(x) : null);

// The league's points per stat for the D/ST slot ({ statId: points }); null when the league settings are not loaded.
function weights(scoringItems) {
  if (!Array.isArray(scoringItems) || !scoringItems.length) return null;
  const w = {};
  for (const it of scoringItems) {
    if (!it || it.statId == null) continue;
    const ov = it.pointsOverrides && it.pointsOverrides[SLOT_DST];
    const pts = typeof ov === 'number' ? ov : typeof it.points === 'number' ? it.points : 0;
    if (pts) w[it.statId] = pts;
  }
  return w;
}

// ---------- Kalshi markets for one game ----------
// KXNFLTEAMTOTAL + KXNFLDSTTD markets -> { totals: { TEAMCODE: [{ x, p, src, wide }] } (P(team scores more than x); src and wide as in the
// MARKET CONTRACT, 'settled' for a decided strike), td: { p, src, wide } | null }
function marketsFrom(totalMs, tdMs) {
  const totals = {};
  for (const m of totalMs || []) {
    const team = (String(m.ticker).split('-').pop().match(/^[A-Z]+/) || [''])[0], x = num(m.floor_strike);
    if (!team || x == null) continue;
    let p = null, src = 'settled', wide = false;
    if (m.status === 'finalized' || m.status === 'settled' || m.status === 'determined') p = m.result === 'yes' ? 1 : m.result === 'no' ? 0 : null;
    if (p == null) { const f = fair({ bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars), last: num(m.last_price_dollars) }); p = f.p; src = f.src; wide = !!f.wide; }
    if (p == null) continue;
    (totals[team] || (totals[team] = [])).push({ x, p, src, wide });
  }
  for (const k in totals) totals[k].sort((a, b) => a.x - b.x);
  let td = null;
  const t = (tdMs || []).find(m => m.status === 'active');
  if (t) { const f = fair({ bid: num(t.yes_bid_dollars), ask: num(t.yes_ask_dollars), last: num(t.last_price_dollars) }); if (f.p != null && f.p > 0 && f.p < 1) td = { p: f.p, src: f.src, wide: f.wide }; }
  return { totals, td };
}

// ---------- opponent score distribution ----------
const norm = pm => { const s = pm.reduce((a, b) => a + b, 0); return s > 0 ? pm.map(x => x / s) : null; };
const meanOf = pm => pm.reduce((a, p, k) => a + p * k, 0);
// Ladder [{ x, p = P(score > x) }] -> pmf over 0..MAXS, or null when fewer than MIN_RUNGS strikes say anything.
function pmfFromLadder(ladder) {
  const rs = (ladder || []).filter(r => r && r.x != null && r.p != null).map(r => ({ x: r.x, p: clamp(r.p, 0, 1) })).sort((a, b) => a.x - b.x);
  if (rs.filter(r => r.p > 0.02 && r.p < 0.98).length < MIN_RUNGS) return null;
  // survival can only fall as the strike rises: pool-adjacent-violators (a running minimum let one low rung zero a whole tier)
  const iso = isotone(rs.map(r => r.p)); rs.forEach((r, i) => { r.p = iso[i]; });
  const pm = new Array(MAXS + 1).fill(0);
  let prevX = -1, prevS = 1;
  const spread = (a, b, mass) => {   // put `mass` on the integer scores in (a, b], in proportion to how often they happen
    let z = 0; const ks = [];
    for (let k = Math.max(0, Math.floor(a) + 1); k <= Math.min(MAXS, Math.floor(b)); k++) { ks.push(k); z += prior(k); }
    if (!ks.length || mass <= 0) return;
    for (const k of ks) pm[k] += mass * prior(k) / z;
  };
  for (const r of rs) { spread(prevX, r.x, prevS - r.p); prevX = r.x; prevS = r.p; }
  spread(prevX, MAXS, prevS);
  return norm(pm);
}
// A typical score distribution centred on an implied team total (from the spread/total medians).
// AN-12: the Gaussian is multiplied by the score-frequency prior, which narrows it (a width of 9.5 gave a spread of about 7), so its width is
// solved for as well: the result has mean mu and a standard deviation of SD_SCORE (real team-total ladders imply about 8.5 to 10).
const sdOf = pm => { const m = meanOf(pm); return Math.sqrt(pm.reduce((a, p, k) => a + p * (k - m) * (k - m), 0)); };
const meanPmf = new Map();
function pmfFromMean(mu) {
  if (mu == null || !isFinite(mu)) return null;
  mu = Math.round(clamp(mu, 3, 50) * 100) / 100;
  if (meanPmf.has(mu)) return meanPmf.get(mu).slice();
  const at = (c, w) => norm(Array.from({ length: MAXS + 1 }, (_, k) => prior(k) * Math.exp(-Math.pow(k - c, 2) / (2 * w * w))));
  const centred = w => { let a = mu - 80, b = mu + 40; for (let i = 0; i < 36; i++) { const c = (a + b) / 2, pm = at(c, w); if (!pm || meanOf(pm) < mu) a = c; else b = c; } return at((a + b) / 2, w); };
  let lo = SD_SCORE * 0.5, hi = SD_SCORE * 8;
  // near zero a spread of SD_SCORE cannot keep the mean (scores are never negative): there the width stops where the mean still holds
  for (let i = 0; i < 24; i++) { const w = (lo + hi) / 2, pm = centred(w); if (pm && sdOf(pm) < SD_SCORE && Math.abs(meanOf(pm) - mu) < 0.05) lo = w; else hi = w; }
  if (Math.abs(meanOf(centred(lo)) - mu) >= 0.05) lo = SD_SCORE * 0.5;
  const pm = centred(lo);
  if (meanPmf.size > 500) meanPmf.clear();
  meanPmf.set(mu, pm);
  return pm.slice();
}
// The ladder as shown on the D/ST page: each raw price with its source, and the cleaned value where it differs.
function ladderOut(ladder) {
  const rs = (ladder || []).filter(r => r && r.x != null && r.p != null).sort((a, b) => a.x - b.x), iso = isotone(rs.map(r => clamp(r.p, 0, 1)));
  return rs.map((r, i) => ({ x: r.x, p: Math.round(r.p * 1000) / 1000, src: r.src || 'mid', wide: !!r.wide, ...(Math.abs(iso[i] - r.p) >= 0.0005 ? { fit: Math.round(iso[i] * 1000) / 1000 } : {}) }));
}
const tierOf = k => PA_TIERS.find(t => k >= t[1] && k <= t[2]);
const tierLabel = t => (t[1] === t[2] ? String(t[1]) : t[2] === Infinity ? t[1] + '+' : `${t[1]}-${t[2]}`);

// ---------- sampling ----------
const { rng, hash, Phi, cholesky } = require('./mathutil');   // shared with mktproj.js and main.js (FT-17)
const cdfOf = pm => { let c = 0; return pm.map(p => (c += p)); };
const qOf = cdf => u => { for (let k = 0; k < cdf.length; k++) if (u <= cdf[k]) return k; return cdf.length - 1; };
function poisCdf(mu) { const pm = [Math.exp(-mu)]; for (let k = 1; k <= 20; k++) pm.push(pm[k - 1] * mu / k); return cdfOf(norm(pm)); }

/**
 * @param o { name, st: ESPN projected stats by id (statSourceId 1) for this D/ST this week, espn: ESPN's projected league points (or null),
 *            w: weights(scoringItems), ladder: the OPPONENT's team-total ladder [{ x, p }] (optional), implied: opponent's implied score
 *            from spread/total (optional), td: { p } chance of a D/ST TD by either team (optional), otherTd: the other D/ST's ESPN TD mean,
 *            wx: the weather multiplier for a D/ST in this game (weather.js; optional). It scales only what ESPN supplies and a market
 *            does not price: the expected sacks and takeaways. Points allowed and touchdowns come from Kalshi, which has the forecast in. }
 * @returns null when the league weights, ESPN's projected stats or any market view of the opponent's score are missing; else
 *   { mean, floor, ceil, p10, p90, src: 'team total' | 'spread/total', oppPts (expected opponent score), tdSrc: 'market' | 'espn',
 *     parts: [{ key, label, pts, n, src: 'market' | 'espn', espn (ESPN's points for the same part), espnN }], tiers: [{ label, p, pts, espn }], espn,
 *     ladder: [{ x, p, src, wide, fit? }] | null, implied }
 *   floor/ceil are the 10th/90th percentiles of the simulation, not bounds.
 */
// Same inputs, same result: the simulation runs once per change of prices, ESPN stats or league scoring, not on every build of the
// free-agent view (32 defenses x 4,000 draws took over 100 ms every 4 s). The returned object is shared: callers copy, never change it.
const memo = new Map(), MEMO_MAX = 160;
function project(o) {
  if (!o || !o.w || !o.st) return null;
  const sig = JSON.stringify([o.name, o.st, o.espn, o.w, (o.ladder || []).map(r => r && [r.x, r.p, r.src, r.wide]), o.implied, o.td ? o.td.p : null, o.otherTd, o.wx || 1]);
  if (memo.has(sig)) { const v = memo.get(sig); memo.delete(sig); memo.set(sig, v); return v; }
  const v = build(o);
  if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value);
  memo.set(sig, v);
  return v;
}
function build(o) {
  const w = o && o.w, st = o && o.st;
  if (!w || !st || !Object.keys(st).length) return null;
  const fromLadder = pmfFromLadder(o.ladder);
  const pm = fromLadder || pmfFromMean(o.implied);
  if (!pm) return null;
  const W = id => w[id] || 0, S = id => Number(st[id]) || 0;
  const sum = ids => ids.reduce((a, id) => a + W(id) * S(id), 0);

  const paPts = pm.map((_, k) => W(tierOf(k)[0]));
  const ePa = pm.reduce((a, p, k) => a + p * paPts[k], 0);
  // espn: ESPN's own chance of that tier (its projected stats carry tier probabilities), for the side-by-side
  const tiers = PA_TIERS.map(t => ({ label: tierLabel(t), p: Math.round(pm.reduce((a, p, k) => a + (k >= t[1] && k <= t[2] ? p : 0), 0) * 1000) / 1000, pts: W(t[0]), espn: st[t[0]] == null ? null : Math.round(S(t[0]) * 1000) / 1000 }));
  const espnPa = PA_TIERS.reduce((a, t) => a + W(t[0]) * S(t[0]), 0);

  const wx = Number(o.wx) > 0 ? Number(o.wx) : 1;
  const lamSack = S(99) * wx, lamInt = S(95) * wx, lamFr = S(96) * wx;
  const lamTd0 = S(105) || (S(93) + S(101) + S(102) + S(103) + S(104)) || S(94);
  const perSack = lamSack > 0 ? sum(SACK) * wx / lamSack : 0, perInt = W(95), perFr = W(96), perTd = lamTd0 > 0 ? sum(TD) / lamTd0 : 0;
  let scale = 1, tdSrc = 'espn';
  if (o.td && o.td.p > 0 && o.td.p < 1 && lamTd0 > 0) {
    const both = lamTd0 + Math.max(0, Number(o.otherTd) || lamTd0);   // the market is for either defense: split it in ESPN's proportion
    scale = clamp(-Math.log(1 - o.td.p) / both, TD_SCALE[0], TD_SCALE[1]); tdSrc = 'market';
  }
  const lamTd = lamTd0 * scale;
  const used = new Set([...PA_IDS, ...SACK, ...INT, ...FR, ...TD]);
  let other = 0;
  for (const id of Object.keys(w)) if (!used.has(Number(id)) && st[id] != null) other += W(id) * S(id);

  const parts = [
    { key: 'pa', label: 'Points allowed', pts: ePa, n: meanOf(pm), src: 'market', espn: espnPa, espnN: st[120] == null ? null : S(120) },
    { key: 'sack', label: 'Sacks', pts: lamSack * perSack, n: lamSack, src: 'espn', ...(wx !== 1 ? { espn: lamSack * perSack / wx, espnN: lamSack / wx, wx: true } : {}) },
    { key: 'to', label: 'Takeaways', pts: lamInt * perInt + lamFr * perFr, n: lamInt + lamFr, src: 'espn', ...(wx !== 1 ? { espn: (lamInt * perInt + lamFr * perFr) / wx, espnN: (lamInt + lamFr) / wx, wx: true } : {}) },
    { key: 'td', label: 'Touchdowns', pts: lamTd * perTd, n: lamTd, src: tdSrc, espn: lamTd0 * perTd, espnN: lamTd0 },
    { key: 'other', label: 'Yards allowed and other', pts: other, n: null, src: 'espn' },
  ];
  const mean = parts.reduce((a, p) => a + p.pts, 0);

  const C = KEYS.map((a, i) => KEYS.map((b, j) => (i === j ? 1 : RHO[[a, b].sort().join('|')] || 0)));
  const L = cholesky(C) || C.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  const qs = [qOf(cdfOf(pm)), qOf(poisCdf(lamSack)), qOf(poisCdf(lamInt)), qOf(poisCdf(lamFr)), qOf(poisCdf(lamTd))];
  const unit = [null, perSack, perInt, perFr, perTd];
  const rand = rng(hash(String(o.name || 'dst'))), z = new Array(KEYS.length), out = new Float64Array(N_SIMS);
  for (let s = 0; s < N_SIMS; s++) {
    for (let i = 0; i < KEYS.length; i++) { const u1 = Math.max(1e-12, rand()), u2 = rand(); z[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); }
    let pts = other;
    for (let i = 0; i < KEYS.length; i++) {
      let c = 0; for (let j = 0; j <= i; j++) c += L[i][j] * z[j];
      const x = qs[i](clamp(Phi(c), 1e-6, 1 - 1e-6));
      pts += i === 0 ? paPts[x] : unit[i] * x;
    }
    out[s] = pts;
  }
  out.sort();
  const q = f => out[Math.min(N_SIMS - 1, Math.floor(f * N_SIMS))];
  const floor = r1(q(0.1)), ceil = r1(q(0.9));
  const espn = o.espn != null && isFinite(o.espn) ? o.espn : Object.keys(w).reduce((a, id) => a + (st[id] != null ? W(id) * S(id) : 0), 0);
  return { mean: r1(mean), floor, ceil, p10: floor, p90: ceil, src: fromLadder ? 'team total' : 'spread/total', oppPts: r1(meanOf(pm)), tdSrc,
    parts: parts.map(p => ({ ...p, pts: Math.round(p.pts * 100) / 100, n: p.n == null ? null : Math.round(p.n * 100) / 100, espn: Math.round((p.espn == null ? p.pts : p.espn) * 100) / 100, espnN: p.espnN == null ? null : Math.round(p.espnN * 100) / 100 })), tiers, espn: r1(espn), ...(wx !== 1 ? { wx } : {}),
    // the prices the opponent-score distribution was read from: [{ x, p }] = Kalshi's chance the opponent scores more than x (team-total ladder only)
    // src / wide say what each price is (MARKET CONTRACT); fit is the same chance after the ladder was made to fall with the strike, the value the model used
    ladder: fromLadder ? ladderOut(o.ladder) : null,
    implied: !fromLadder && o.implied != null ? o.implied : null };
}

// ---------- in-game ----------
// Yards-allowed tiers: [statId, lowest, highest]; 127 = yards allowed, 120 = points allowed (ESPN's counts so far).
const YA_TIERS = [[128, 0, 99], [129, 100, 199], [130, 200, 299], [131, 300, 349], [132, 350, 399], [133, 400, 449], [134, 450, 499], [135, 500, 549], [136, 550, Infinity]];
const YA_IDS = new Set(YA_TIERS.map(t => t[0]));
const TYP = { pts: 21.5, yds: 330, 99: 2.4, 95: 0.8, 96: 0.6, 105: 0.12 };   // a typical full game, used where ESPN sent no projected stat
const YDS_SD = 85;                                   // spread of one team's yards over a full game
const SCORES = [[7, 0.6], [3, 0.33], [6, 0.04], [8, 0.03]], PER_SCORE = SCORES.reduce((a, s) => a + s[0] * s[1], 0);
// Points still to come for a team expected to add `mu`: a Poisson number of scores, each a touchdown or a field goal. pmf over 0..MAXS.
function pmfRemaining(mu) {
  const pm = new Array(MAXS + 1).fill(0);
  if (!(mu > 0.01)) { pm[0] = 1; return pm; }
  const lam = mu / PER_SCORE;
  let one = new Array(MAXS + 1).fill(0); one[0] = 1;
  let pn = Math.exp(-lam);
  for (let n = 0; n <= 14; n++) {
    for (let k = 0; k <= MAXS; k++) pm[k] += pn * one[k];
    const nx = new Array(MAXS + 1).fill(0);
    for (let k = 0; k <= MAXS; k++) if (one[k]) for (const [v, q] of SCORES) nx[Math.min(MAXS, k + v)] += one[k] * q;
    one = nx; pn = pn * lam / (n + 1);
  }
  return norm(pm);
}
const yaTierOf = y => YA_TIERS.find(t => y >= t[1] && y <= t[2]) || YA_TIERS[YA_TIERS.length - 1];

/**
 * A D/ST whose game is in progress. A defense starts with its points-allowed bonus and loses it as the opponent scores, so
 * "points so far + the pre-game projection for the time left" double counts (a defense on 20 in a 0-0 game read 27.6). Here:
 *   banked      what it has scored apart from the points-allowed and yards-allowed tiers (sacks, takeaways, touchdowns...): kept as is
 *   tiers       the expected league points of the FINAL points-allowed (and yards-allowed) tier: allowed so far + what the opponent is
 *               expected to add in the time left (the market-implied final score when given, else ESPN's projection x time left)
 *   to come     ESPN's projected sacks, takeaways, touchdowns and other items, scaled by the share of the game left
 * MODEL OUTPUT, not ESPN's projection and not a market price.
 * @param o { name, w: weights(scoringItems), act: ESPN points so far, ap: actual appliedStats (or null), ast: actual stats (or null),
 *            st: ESPN's pre-game projected stats (or null), frac: share of the game left, oppNow: the opponent's score now (or null),
 *            oppFinal: market-implied final opponent score (optional) }
 * @returns null without league weights; else { mean, floor, ceil, p10, p90, live: true, oppNow, oppPts (expected final points allowed),
 *            oppSrc: 'market' | 'espn', banked, pa, ya, toCome }
 */
function projectLive(o) {
  const w = o && o.w;
  if (!w) return null;
  const W = id => w[id] || 0, ap = o.ap || null, ast = o.ast || {}, st = o.st || {};
  const S = id => (st[id] != null && isFinite(Number(st[id])) ? Number(st[id]) : null);
  const frac = clamp(o.frac == null ? 1 : o.frac, 0, 1), act = Number(o.act) || 0;
  const paNow = Math.max(0, Math.round(num(ast[120]) != null ? num(ast[120]) : Number(o.oppNow) || 0));
  const viaMkt = o.oppFinal != null && isFinite(o.oppFinal) && o.oppNow != null;
  const remPts = viaMkt ? Math.max(0, o.oppFinal - o.oppNow) : frac * (S(120) != null ? S(120) : TYP.pts);
  const pm = pmfRemaining(frac > 0 ? remPts : 0);
  const paAt = k => W(tierOf(Math.min(MAXS, k))[0]);
  const sumAp = ids => { let s = 0, any = false; if (ap) for (const id of ids) if (ap[id] != null) { s += Number(ap[id]) || 0; any = true; } return any ? s : null; };
  // ESPN has posted no stat line for this defense yet (a game just under way): its points so far hold no points-allowed or yards-allowed
  // tier, so none is taken out of them. Banking the tier of the score now from 0 points read about -20 in a league whose shutout tier is
  // worth 20 (AS-07).
  const noLine = ap == null && act === 0;
  const paBank = sumAp(PA_IDS) != null ? sumAp(PA_IDS) : noLine ? 0 : paAt(paNow);
  const ePa = pm.reduce((a, p, r) => a + p * paAt(paNow + r), 0);
  // yards allowed, only when the league scores those tiers
  const yaOn = YA_TIERS.some(t => W(t[0])), fullYds = S(127) != null ? S(127) : TYP.yds;
  const ydNow = num(ast[127]) != null ? num(ast[127]) : (1 - frac) * fullYds, ydMu = ydNow + frac * fullYds, ydSd = Math.max(1, YDS_SD * Math.sqrt(frac));
  let yaBank = 0, eYa = 0;
  if (yaOn) {
    yaBank = sumAp(YA_IDS) != null ? sumAp(YA_IDS) : noLine ? 0 : W(yaTierOf(ydNow)[0]);
    for (const t of YA_TIERS) eYa += W(t[0]) * (frac > 0 ? Phi((t[2] + 0.5 - ydMu) / ydSd) - (t[1] > 0 ? Phi((t[1] - 0.5 - ydMu) / ydSd) : 0) : (ydNow >= t[1] && ydNow <= t[2] ? 1 : 0));
  }
  const banked = act - paBank - yaBank;
  const lam = { sack: S(99) != null ? S(99) : TYP[99], int: S(95) != null ? S(95) : TYP[95], fr: S(96) != null ? S(96) : TYP[96], td: tdMean(st) || TYP[105] };
  const perSack = S(99) > 0 ? (W(99) * S(99) + W(100) * (S(100) || 0)) / S(99) : W(99), perTd = lam.td > 0 && tdMean(st) > 0 ? TD.reduce((a, id) => a + W(id) * (S(id) || 0), 0) / tdMean(st) : W(105) || W(93);
  const skip = new Set([...PA_IDS, ...YA_IDS, ...SACK, ...INT, ...FR, ...TD, 120, 127]);
  let other = 0;
  for (const id of Object.keys(w)) if (!skip.has(Number(id)) && S(id) != null) other += W(id) * S(id);
  const toCome = frac * (lam.sack * perSack + lam.int * W(95) + lam.fr * W(96) + lam.td * perTd + other);
  const mean = banked + ePa + eYa + toCome;

  const rand = rng(hash(String(o.name || 'dst') + '|live')), out = new Float64Array(N_SIMS);
  const qPa = qOf(cdfOf(pm)), qs = [qOf(poisCdf(lam.sack * frac)), qOf(poisCdf(lam.int * frac)), qOf(poisCdf(lam.fr * frac)), qOf(poisCdf(lam.td * frac))], unit = [perSack, W(95), W(96), perTd];
  for (let s = 0; s < N_SIMS; s++) {
    let pts = banked + frac * other + paAt(paNow + qPa(rand()));
    for (let i = 0; i < 4; i++) pts += unit[i] * qs[i](rand());
    if (yaOn) { const u1 = Math.max(1e-12, rand()), u2 = rand(); pts += W(yaTierOf(Math.max(0, ydMu + ydSd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)))[0]); }
    out[s] = pts;
  }
  out.sort();
  const q = f => out[Math.min(N_SIMS - 1, Math.floor(f * N_SIMS))];
  const floor = r1(q(0.1)), ceil = r1(q(0.9));
  return { mean: r1(mean), floor, ceil, p10: floor, p90: ceil, live: true, oppNow: o.oppNow == null ? null : Number(o.oppNow), oppPts: r1(paNow + meanOf(pm)), oppSrc: viaMkt ? 'market' : 'espn',
    banked: r1(banked), pa: r1(ePa), ya: r1(eYa), toCome: r1(toCome) };
}

// ESPN's own D/ST touchdown expectation, for splitting the game's D/ST-touchdown market between the two defenses.
const tdMean = st => (st ? (Number(st[105]) || 0) || ((Number(st[93]) || 0) + (Number(st[101]) || 0) + (Number(st[102]) || 0) + (Number(st[103]) || 0) + (Number(st[104]) || 0)) || (Number(st[94]) || 0) : 0);

module.exports = { project, projectLive, weights, marketsFrom, pmfFromLadder, pmfFromMean, pmfRemaining, tdMean, PA_TIERS, YA_TIERS };
