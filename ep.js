'use strict';
// Expected fantasy points ("EP"): what a player's workload was worth, next to what he scored.
//
// The numbers come from ffopportunity (ffverse), which publishes one row per player and week with his actual stats and the stats an
// average player would have produced from the same targets, carries and pass attempts (down, distance, field position, depth of
// target): https://github.com/ffverse/ffopportunity, data licensed CC BY-SA 4.0. Only the published file is read; none of its code is
// used. The file is updated a few days after each week, so the newest week is usually missing (`thru` says how far it goes), and it
// covers passing, rushing and receiving only: no kickers, no D/ST.
//
// Both sides are scored here with the league's own settings, from the same list of stats, so like is compared with like:
//   completions, incompletions, attempts, yards, touchdowns, two-point conversions, interceptions and first downs for passing,
//   carries, yards, touchdowns, two-point conversions and first downs for rushing, targets, catches, yards, touchdowns,
//   two-point conversions and first downs for receiving.
// Fumbles, return scores and yardage bonuses have no expected value in the file and are left out of BOTH numbers, so "actual" here can
// differ a little from the fantasy points ESPN shows. Volume (attempts, targets, carries) is the same on both sides by construction.
//
// summary() gives a player's season and recent (last RECENT games he had a chance in, within the last WINDOW weeks of data) points per
// game, actual and expected, and a flag:
//   'buy'  scoring clearly below a real workload lately: the volume is there, the points have not come
//   'hot'  scoring clearly above his workload lately: more touchdowns or long plays than his chances usually bring
// Model output from one public model over a handful of games: always labelled as such, never a guarantee.
//
// Pure module: no Electron, no network. main.js fetches the file (net.js, own slow timer) and keeps the parsed store; test/ep.test.js.

const url = season => `https://github.com/ffverse/ffopportunity/releases/download/latest-data/ep_weekly_${Number(season)}.csv`;
const CREDIT = 'ffopportunity (ffverse), CC BY-SA 4.0';

// One week of one player is [...actual, ...expected, ...volume]: STATS.length numbers twice, then VOL.length.
// STATS: [column of the actual stat, column of the expected stat, ESPN stat id].
const STATS = [
  ['pass_completions', 'pass_completions_exp', 1], ['pass_yards_gained', 'pass_yards_gained_exp', 3], ['pass_touchdown', 'pass_touchdown_exp', 4],
  ['pass_two_point_conv', 'pass_two_point_conv_exp', 19], ['pass_first_down', 'pass_first_down_exp', 211], ['pass_interception', 'pass_interception_exp', 20],
  ['receptions', 'receptions_exp', 53], ['rec_yards_gained', 'rec_yards_gained_exp', 42], ['rec_touchdown', 'rec_touchdown_exp', 43],
  ['rec_two_point_conv', 'rec_two_point_conv_exp', 44], ['rec_first_down', 'rec_first_down_exp', 213],
  ['rush_yards_gained', 'rush_yards_gained_exp', 24], ['rush_touchdown', 'rush_touchdown_exp', 25], ['rush_two_point_conv', 'rush_two_point_conv_exp', 26],
  ['rush_first_down', 'rush_first_down_exp', 212],
];
const VOL = [['pass_attempt', 0], ['rec_attempt', 58], ['rush_attempt', 23], ['rec_air_yards', null]];   // the same on both sides
const N = STATS.length, I_CMP = 0, I_TD = [2, 8, 12], V_ATT = 0, V_TGT = 1, V_CAR = 2, V_AIR = 3;
const INCOMPLETE = 2;   // ESPN stat id: attempts minus completions
const IDS = [...STATS.map(s => s[2]), ...VOL.map(v => v[1]).filter(x => x != null), INCOMPLETE];
const SLOT_OF = { QB: 0, RB: 2, WR: 4, TE: 6 };
const POSN = new Set(['QB', 'RB', 'WR', 'TE']);
// Full-PPR defaults, used only when the league's scoring items are unknown.
const DEF_W = { 3: 0.04, 4: 4, 19: 2, 20: -2, 24: 0.1, 25: 6, 26: 2, 42: 0.1, 43: 6, 44: 2, 53: 1 };

const RECENT = 4;        // games
const WINDOW = 6;        // ...within this many weeks of data, so a player who has been out for a month is not judged on September
const MIN_GAMES = 3;     // a flag needs at least this many recent games
const MIN_EXP = 7;       // ...and a real workload: expected points per game (league scoring)
const GAP = 2.5, GAP_SHARE = 0.25;   // ...and a gap of at least 2.5 points a game and a quarter of the expected number

const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;
const num = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

// "Amon-Ra St. Brown" and "Amon-Ra St Brown Jr." are one name: lower case, no accents, no punctuation, no generation suffix.
function normName(s) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
}
// Team codes differ between sources (nflverse LA, ESPN LAR, WSH / WAS, JAX / JAC ...): one spelling for comparing.
const TEAM = { LA: 'LAR', WSH: 'WAS', JAC: 'JAX', OAK: 'LV', LVR: 'LV', SD: 'LAC', STL: 'LAR', GNB: 'GB', KAN: 'KC', NWE: 'NE', NOR: 'NO', SFO: 'SF', TAM: 'TB', HST: 'HOU', BLT: 'BAL', CLV: 'CLE', ARZ: 'ARI' };
const normTeam = t => { const s = String(t || '').toUpperCase(); return TEAM[s] || s; };

// One CSV line -> fields (quotes and doubled quotes handled; the file has none today).
function splitLine(line) {
  if (line.indexOf('"') < 0) return line.split(',');
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * The published weekly file -> the store main.js keeps (and writes to ep.json):
 *   { season, thru: newest week in the file, t: 0, players: [{ id, n, k: normName, pos, tm, w: { week: [...actual, ...expected, ...volume] } }] }
 * Throws when the text is not that file (a column is missing, no row of this season).
 */
function parse(text, season) {
  const lines = String(text || '').split(/\r?\n/), head = splitLine(lines[0] || '').map(s => s.trim());
  const col = name => { const i = head.indexOf(name); if (i < 0) throw new Error(`expected-points file: column ${name} is missing`); return i; };
  const cS = col('season'), cW = col('week'), cId = col('player_id'), cN = col('full_name'), cP = col('position'), cT = col('posteam');
  const cA = STATS.map(s => col(s[0])), cE = STATS.map(s => col(s[1])), cV = VOL.map(v => col(v[0]));
  const by = new Map(); let thru = 0;
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = splitLine(lines[i]);
    if (Number(f[cS]) !== Number(season)) continue;
    const wk = Math.round(Number(f[cW])), id = f[cId], name = f[cN];
    if (!(wk >= 1 && wk <= 25) || !id || !name || name === 'NA') continue;
    let p = by.get(id);
    if (!p) by.set(id, p = { id, n: name, k: normName(name), pos: '', tm: '', w: {}, last: 0 });
    if (POSN.has(f[cP])) p.pos = f[cP];
    if (wk >= p.last) { p.last = wk; p.tm = normTeam(f[cT]); }
    p.w[wk] = [...cA.map(c => r2(num(f[c]))), ...cE.map(c => r2(num(f[c]))), ...cV.map(c => r2(num(f[c])))];
    if (wk > thru) thru = wk;
  }
  if (!by.size) throw new Error(`expected-points file: no rows for season ${season}`);
  return { season: Number(season), thru, t: 0, players: [...by.values()].map(({ last, ...p }) => p) };
}

// A store read back from disk: null unless it has the shape parse() writes.
function clean(s) {
  if (!s || typeof s !== 'object' || !Number.isFinite(s.season) || !Number.isFinite(s.thru) || !Array.isArray(s.players)) return null;
  const L = 2 * N + VOL.length;
  const players = s.players.filter(p => p && typeof p.k === 'string' && p.k && p.w && typeof p.w === 'object' && Object.values(p.w).every(v => Array.isArray(v) && v.length === L));
  return players.length ? { season: s.season, thru: s.thru, t: Number(s.t) || 0, players } : null;
}

// name -> players, built once per store
const IDX = new WeakMap();
function index(store) {
  let m = IDX.get(store);
  if (!m) { m = new Map(); for (const p of store.players) { const a = m.get(p.k); if (a) a.push(p); else m.set(p.k, [p]); } IDX.set(store, m); }
  return m;
}
/**
 * The store's player for an ESPN player, by name, then position, then team. Never a guess: two candidates that the position and
 * the team cannot tell apart give null, and so does a lone namesake at another position on another team.
 */
function find(store, { full, pos, ab }) {
  if (!store || !POSN.has(pos)) return null;
  const c = index(store).get(normName(full)); if (!c) return null;
  const tm = normTeam(ab), samePos = c.filter(p => p.pos === pos);
  if (samePos.length === 1) return samePos[0];
  if (samePos.length > 1) { const t = samePos.filter(p => p.tm === tm); return t.length === 1 ? t[0] : null; }
  const t = c.filter(p => p.tm === tm && !p.pos);   // the file gives some players no position: the team has to match then
  return t.length === 1 ? t[0] : null;
}

/**
 * The league's points per stat for one position (pointsOverrides of the position's own lineup slot applied), with `key` naming the
 * set so a caller can memoise on it. scoringItems absent: full-PPR defaults.
 */
function weights(scoringItems, pos) {
  const w = {};
  if (!Array.isArray(scoringItems) || !scoringItems.length) Object.assign(w, DEF_W);
  else {
    const slot = SLOT_OF[pos];
    for (const it of scoringItems) {
      if (!it || !IDS.includes(it.statId)) continue;
      const o = it.pointsOverrides && slot != null ? it.pointsOverrides[slot] : undefined;
      const pts = typeof o === 'number' ? o : typeof it.points === 'number' ? it.points : 0;
      if (pts) w[it.statId] = pts;
    }
  }
  w.key = IDS.map(id => w[id] || 0).join(',');
  return w;
}
// Fantasy points of one side of a week (off = 0 actual, N expected); the volume stats count the same on both sides.
function points(v, off, w) {
  let s = 0;
  for (let i = 0; i < N; i++) { const x = v[off + i]; if (x) s += x * (w[STATS[i][2]] || 0); }
  for (let j = 0; j < VOL.length; j++) { const id = VOL[j][1], x = v[2 * N + j]; if (id != null && x) s += x * (w[id] || 0); }
  const inc = v[2 * N + V_ATT] - v[off + I_CMP]; if (inc) s += inc * (w[INCOMPLETE] || 0);
  return s;
}
const tds = (v, off) => I_TD.reduce((s, i) => s + v[off + i], 0);

// Every week the player had a chance in: [{ wk, act, exp, tdA, tdE, att, tgt, car, air }], oldest first.
function weeks(p, w) {
  return Object.keys(p.w).map(Number).sort((a, b) => a - b).map(wk => {
    const v = p.w[wk];
    return { wk, act: r1(points(v, 0, w)), exp: r1(points(v, N, w)), tdA: tds(v, 0), tdE: r2(tds(v, N)), att: v[2 * N + V_ATT], tgt: v[2 * N + V_TGT], car: v[2 * N + V_CAR], air: v[2 * N + V_AIR] };
  });
}
const per = rows => {
  const g = rows.length, sum = k => rows.reduce((s, r) => s + r[k], 0);
  return g ? { g, act: r1(sum('act') / g), exp: r1(sum('exp') / g), d: r1((sum('act') - sum('exp')) / g), tdA: sum('tdA'), tdE: r1(sum('tdE')) } : null;
};
/**
 * @returns null when the player has no week; else
 *   { g, act, exp, d, tdA, tdE: season (act / exp / d are points per game, d = act - exp; tdA / tdE touchdown totals),
 *     l: the same for his last RECENT games within the last WINDOW weeks of data (+ from, to: weeks), or absent,
 *     flag: 'buy' | 'hot' (absent when the recent games do not carry one), thru: newest week of the file }
 */
function summary(p, w, thru) {
  const rows = weeks(p, w), all = per(rows);
  if (!all) return null;
  const rec = rows.filter(r => r.wk > thru - WINDOW).slice(-RECENT), l = per(rec);
  const out = { ...all, thru };
  if (l) {
    out.l = { ...l, from: rec[0].wk, to: rec[rec.length - 1].wk };
    const f = flagOf(l); if (f) out.flag = f;
  }
  return out;
}
function flagOf(l) {
  if (!l || l.g < MIN_GAMES || l.exp < MIN_EXP) return null;
  const need = Math.max(GAP, GAP_SHARE * l.exp);
  return l.d <= -need ? 'buy' : l.d >= need ? 'hot' : null;
}

module.exports = { url, CREDIT, parse, clean, find, weights, weeks, summary, flagOf, normName, normTeam, points, STATS, VOL, RECENT, WINDOW, MIN_GAMES, MIN_EXP, GAP, GAP_SHARE };
