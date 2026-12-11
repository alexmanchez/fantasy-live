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
// Pure module: no Electron, no network. Used by freeagents.js / main.js; tested by test/freeagents.test.js.
const { fair } = require('./mktprice');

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
// KXNFLTEAMTOTAL + KXNFLDSTTD markets -> { totals: { TEAMCODE: [{ x, p }] } (P(team scores more than x)), td: { p, src, wide } | null }
function marketsFrom(totalMs, tdMs) {
  const totals = {};
  for (const m of totalMs || []) {
    const team = (String(m.ticker).split('-').pop().match(/^[A-Z]+/) || [''])[0], x = num(m.floor_strike);
    if (!team || x == null) continue;
    let p = null;
    if (m.status === 'finalized' || m.status === 'settled' || m.status === 'determined') p = m.result === 'yes' ? 1 : m.result === 'no' ? 0 : null;
    if (p == null) p = fair({ bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars), last: num(m.last_price_dollars) }).p;
    if (p == null) continue;
    (totals[team] || (totals[team] = [])).push({ x, p });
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
  let lo = 1; for (const r of rs) { lo = Math.min(lo, r.p); r.p = lo; }   // survival can only fall as the strike rises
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
function pmfFromMean(mu) {
  if (mu == null || !isFinite(mu)) return null;
  mu = clamp(mu, 3, 50);
  const at = c => norm(Array.from({ length: MAXS + 1 }, (_, k) => prior(k) * Math.exp(-Math.pow(k - c, 2) / (2 * SD_SCORE * SD_SCORE))));
  let a = mu - 15, b = mu + 15;
  for (let i = 0; i < 40; i++) { const c = (a + b) / 2, pm = at(c); if (!pm || meanOf(pm) < mu) a = c; else b = c; }
  return at((a + b) / 2);
}
const tierOf = k => PA_TIERS.find(t => k >= t[1] && k <= t[2]);
const tierLabel = t => (t[1] === t[2] ? String(t[1]) : t[2] === Infinity ? t[1] + '+' : `${t[1]}-${t[2]}`);

// ---------- sampling ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const erf = x => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); };
const Phi = z => 0.5 * (1 + erf(z / Math.SQRT2));
function cholesky(A) {
  const n = A.length, L = A.map(() => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (s <= 1e-9) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  return L;
}
const cdfOf = pm => { let c = 0; return pm.map(p => (c += p)); };
const qOf = cdf => u => { for (let k = 0; k < cdf.length; k++) if (u <= cdf[k]) return k; return cdf.length - 1; };
function poisCdf(mu) { const pm = [Math.exp(-mu)]; for (let k = 1; k <= 20; k++) pm.push(pm[k - 1] * mu / k); return cdfOf(norm(pm)); }

/**
 * @param o { name, st: ESPN projected stats by id (statSourceId 1) for this D/ST this week, espn: ESPN's projected league points (or null),
 *            w: weights(scoringItems), ladder: the OPPONENT's team-total ladder [{ x, p }] (optional), implied: opponent's implied score
 *            from spread/total (optional), td: { p } chance of a D/ST TD by either team (optional), otherTd: the other D/ST's ESPN TD mean }
 * @returns null when the league weights, ESPN's projected stats or any market view of the opponent's score are missing; else
 *   { mean, floor, ceil, p10, p90, src: 'team total' | 'spread/total', oppPts (expected opponent score), tdSrc: 'market' | 'espn',
 *     parts: [{ key, label, pts, n, src: 'market' | 'espn', espn (ESPN's points for the same part), espnN }], tiers: [{ label, p, pts, espn }], espn, ladder, implied }
 *   floor/ceil are the 10th/90th percentiles of the simulation, not bounds.
 */
function project(o) {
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

  const lamSack = S(99), lamInt = S(95), lamFr = S(96);
  const lamTd0 = S(105) || (S(93) + S(101) + S(102) + S(103) + S(104)) || S(94);
  const perSack = lamSack > 0 ? sum(SACK) / lamSack : 0, perInt = W(95), perFr = W(96), perTd = lamTd0 > 0 ? sum(TD) / lamTd0 : 0;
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
    { key: 'sack', label: 'Sacks', pts: lamSack * perSack, n: lamSack, src: 'espn' },
    { key: 'to', label: 'Takeaways', pts: lamInt * perInt + lamFr * perFr, n: lamInt + lamFr, src: 'espn' },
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
    parts: parts.map(p => ({ ...p, pts: Math.round(p.pts * 100) / 100, n: p.n == null ? null : Math.round(p.n * 100) / 100, espn: Math.round((p.espn == null ? p.pts : p.espn) * 100) / 100, espnN: p.espnN == null ? null : Math.round(p.espnN * 100) / 100 })), tiers, espn: r1(espn),
    // the prices the opponent-score distribution was read from: [{ x, p }] = Kalshi's chance the opponent scores more than x (team-total ladder only)
    ladder: fromLadder ? (o.ladder || []).filter(r => r && r.x != null && r.p != null).map(r => ({ x: r.x, p: Math.round(r.p * 1000) / 1000 })).sort((a, b) => a.x - b.x) : null,
    implied: !fromLadder && o.implied != null ? o.implied : null };
}

// ESPN's own D/ST touchdown expectation, for splitting the game's D/ST-touchdown market between the two defenses.
const tdMean = st => (st ? (Number(st[105]) || 0) || ((Number(st[93]) || 0) + (Number(st[101]) || 0) + (Number(st[102]) || 0) + (Number(st[103]) || 0) + (Number(st[104]) || 0)) || (Number(st[94]) || 0) : 0);

module.exports = { project, weights, marketsFrom, pmfFromLadder, pmfFromMean, tdMean, PA_TIERS };
