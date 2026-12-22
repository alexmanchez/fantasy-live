/* Pure helpers of the Players, Season, Free agents and Projections tabs: sorting, the cells read from props, which Free agents columns
   have data, the "Your path" rows of the Season tab and the grouping of the Projections tab's skip reasons. No DOM and no state:
   tested by test/tabs.test.js. */

import { pct } from './core.js';

const fin = x => typeof x === 'number' && isFinite(x);

/* Sort rows by key(row). dir 'desc' (default) or 'asc'. A row whose key is null or not a number (strings compare as text) goes last
   in both directions; ties keep the original order (stable). Returns a new array. */
export function sortRows(rows, key, dir = 'desc') {
  const sg = dir === 'asc' ? 1 : -1;
  const val = x => { const v = key(x); return v == null || (typeof v === 'number' && !isFinite(v)) ? null : v; };
  return rows.map((x, i) => [x, i, val(x)]).sort((a, b) => {
    if (a[2] == null || b[2] == null) return (a[2] == null) - (b[2] == null) || a[1] - b[1];
    const c = typeof a[2] === 'string' || typeof b[2] === 'string' ? String(a[2]).localeCompare(String(b[2])) : a[2] - b[2];
    return c * sg || a[1] - b[1];
  }).map(a => a[0]);
}

/* The next sort state when a header is chosen: a new column starts in its natural direction (numbers high to low, text A to Z);
   the same column flips once, then a third press returns to the default order (null). */
export function nextSort(cur, key, textKeys = []) {
  const first = textKeys.includes(key) ? 'asc' : 'desc';
  if (!cur || cur.key !== key) return { key, dir: first };
  if (cur.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' };
  return null;
}
/* aria-sort for a header */
export const ariaSort = (cur, key) => (cur && cur.key === key ? (cur.dir === 'asc' ? 'ascending' : 'descending') : 'none');

/* The fair price of a rung: p when present, the old last-trade field otherwise (markets.js fairOf, without the DOM). */
const fairP = r => { const p = r && (r.p !== undefined ? r.p : r.last); return fin(p) ? p : null; };

/* Chance of at least one touchdown from a player's prop items: the Kalshi "1+" rung of the TD ladder (strike 0.5), else the main rung
   when it is the 1+ line. Returns the rung (with its fair price) or null. A settled rung (hit) counts as 1. */
export function tdRung(items) {
  const it = (items || []).find(i => i && i.label === 'TD' && i.ser !== 'KXNFLFFPTS');
  if (!it) return null;
  const lad = it.ladder || [];
  const r = lad.find(x => x.strike === 0.5 && x.venue !== 'Polymarket') || lad.find(x => x.strike === 0.5) || (it.main && /^1\+/.test(it.main.line || '') ? it.main : null);
  if (!r) return null;
  if (r.hit) return { ...r, p: 1 };
  return fairP(r) == null ? null : r;
}
/* The main yards line of a player (TB-05): his position's main yardage stat (QB pass, RB rush, WR / TE receiving), else any other yards
   prop, with its line closest to 50%. yds: the yards that line stands for (strike + 0.5, so "60+" is 60), the value the column sorts by. */
const MAIN_YDS = { QB: 'Pass yds', RB: 'Rush yds', WR: 'Rec yds', TE: 'Rec yds' };
export function yardsItem(items, pos) {
  const ys = (items || []).filter(i => i && /yds/i.test(i.label || '') && i.main);
  const it = ys.find(i => i.label === MAIN_YDS[pos]) || ys[0];
  if (!it) return null;
  const m = it.main, k = fin(m.strike) ? m.strike + 0.5 : parseFloat(m.line);
  return { label: it.label, line: m.line, rung: m, yds: fin(k) ? k : null };
}

/* The likely range (P10 to P90) of a projection: { lo, hi, mean } or null. */
export function bandOf(m) {
  if (!m) return null;
  const lo = m.p10 ?? m.floor, hi = m.p90 ?? m.ceil;
  return fin(lo) && fin(hi) ? { lo, hi, mean: fin(m.mean) ? m.mean : null } : null;
}
/* Positions in percent of a shared scale 0..max for a range bar: { l, w, m } (m null without a mean). */
export function barPos(b, max) {
  if (!b || !(max > 0)) return null;
  const c = v => Math.max(0, Math.min(100, v / max * 100));
  return { l: +c(b.lo).toFixed(1), w: +Math.max(0, c(b.hi) - c(b.lo)).toFixed(1), m: b.mean == null ? null : +c(b.mean).toFixed(1) };
}

/* Game state of a board row, in words: a pill only while the game is on (ON FIELD when the player's team has the ball, LIVE otherwise),
   plain dim text before kickoff (the kickoff time), after it (Final) and on a bye.
   x: the roster player (x.g.state, x.g.kick, x.g.ab, x.pos, x.out); g: the game as games.js mg() reads it (state, sit.poss, home/away ids), or null. */
export function gameWord(x, g) {
  const st = x && x.g && x.g.state;
  if (st === 'BYE') return { t: 'Bye', cls: 'dim' };
  if (st === 'FINAL') return { t: 'Final', cls: 'dim' };
  if (st === 'PRE') return x.out ? { t: 'Out', cls: 'out', pill: true } : { t: x.g.kick || '', cls: 'dim' };
  if (st !== 'LIVE') return { t: '', cls: 'dim' };
  if (g && g.state === 'in' && !g.half && x.pos !== 'K') {
    const tid = g.home && g.home.ab === x.g.ab ? g.home.id : g.away && g.away.id, has = g.sit && g.sit.poss != null && g.sit.poss !== '';
    if (has) {
      const off = String(g.sit.poss) === String(tid);
      if (x.pos === 'D/ST' ? !off : off) return { t: g.sit.red && x.pos !== 'D/ST' ? 'Red zone' : 'On field', cls: g.sit.red && x.pos !== 'D/ST' ? 'rz' : 'field', pill: true };
    }
  }
  return { t: g && g.half ? 'Halftime' : 'Live', cls: 'live', pill: true };
}

/* Free agents: which optional columns have a value in at least one row on screen. cols: { name: row => value }. */
export function colsWithData(rows, cols) {
  const out = {};
  for (const [k, f] of Object.entries(cols)) out[k] = rows.some(r => { const v = f(r); return v != null && v !== '' && !(typeof v === 'number' && !isFinite(v)); });
  return out;
}
/* Roster share and its change this week as dim text: "43% (−8)", "43%" without a change, "–" without a share. */
export function ownTxt(own, chg) {
  if (!fin(own)) return '–';
  const c = fin(chg) ? Math.round(chg) : 0;
  return `${Math.round(own)}%${c ? ` (${c > 0 ? '+' : '−'}${Math.abs(c)})` : ''}`;
}

/* Season "Your path": my remaining regular-season games from the simulated schedule (weeks: { wk: [ { h, a, hm, am, p } ] },
   p = home win chance), each with the opponent, both projections and my win chance, in week order. */
export function myPath(weeks, myId, names = {}) {
  if (myId == null || !weeks) return [];
  return Object.keys(weeks).map(Number).sort((a, b) => a - b).flatMap(w => (weeks[w] || []).filter(f => f.h === myId || f.a === myId).map(f => {
    const home = f.h === myId;
    return { wk: w, opp: home ? f.a : f.h, oppName: names[home ? f.a : f.h] || '?', me: home ? f.hm : f.am, them: home ? f.am : f.hm, p: home ? f.p : 1 - f.p, act: home ? f.hact : f.aact, oppAct: home ? f.aact : f.hact, done: !!f.done };
  }));
}

/* Points for as a whole number with thousands separators ("1,480"), "–" when missing. */
export const pfInt = n => (fin(n) ? Math.round(n).toLocaleString('en-US') : '–');

/* Projections tab, "Not projected from markets": players grouped by their one reason, in first-seen order:
   [{ reason, names: [...], items: [the entries], labels: [every prop label of the group, once] }]. */
export function groupSkips(list) {
  const by = new Map();
  for (const x of list) { const r = x.reason || 'Too few Kalshi prices to project.'; if (!by.has(r)) by.set(r, []); by.get(r).push(x); }
  return [...by].map(([reason, items]) => ({ reason, names: items.map(x => x.n), items, labels: [...new Set(items.flatMap(x => x.labels || []))] }));
}

/* AC-04: a simulated chance in the app's one percent format (core.js pct). A 0 or 1 that is not settled (`sure`: the odds seasonsim.js
   lists in a standings row's `sure`) is only what none or all of the simulated seasons produced: "<1%" / ">99%", never "0%" / "100%". */
export function simPct(p, sure) {
  if (fin(p) && !sure) { if (p <= 0) return '<1%'; if (p >= 1) return '>99%'; }
  return pct(p);
}

/* The title-odds favourite of the simulated standings: { id, p } (null without odds). */
export function titleFav(st) {
  let b = null; for (const r of st || []) if (fin(r.champ) && (!b || r.champ > b.champ)) b = r;
  return b ? { id: b.id, p: b.champ } : null;
}

/* Season "Your path" in the playoffs (TB-03), from the bracket (season.bracket: rounds of games { a, b, am, bm, p (a's chance), done,
   live, as, bs }, the favourite advancing game by game). Rows, in round order up to the round after this one (Z.cur - Z.regN - 1):
     { kind: 'bye', round, wk, now }                                   a first-round bye
     { kind: 'game', round, wk, now, opp, me, them, p, act, oppAct, live, done, won }   my game (played, in progress or this round's)
     { kind: 'next', round, wk, opp, alt, altP, me, them, p }          the next round's likely opponent: the favourite of the game that
                                                                       feeds it (opp, its chance altP), else alt; p my chance if I advance
   (null when I am not the bracket's favourite to get there). A lost game ends the rows (out). live: { opp, p } my matchup's live
   chance from the snapshot (the scorebug model), used for this round's game against that opponent. missed: not in the playoff field. */
export function playoffPath(Z, myId, live) {
  const B = Z && Z.bracket;
  if (!B || myId == null) return null;
  if (!B.seeds.includes(myId)) return { missed: true, out: true, rows: [] };
  const rNow = Math.max(0, (Z.cur || 0) - (Z.regN || 0) - 1), rows = [], byes = B.byes || [];
  let slot = myId, out = false;
  const side = (g, id) => (g.a === id ? { me: g.am, them: g.bm, p: g.p, act: g.as, oppAct: g.bs } : { me: g.bm, them: g.am, p: 1 - g.p, act: g.bs, oppAct: g.as });
  for (let r = 0; r < B.rounds.length && r <= rNow + 1; r++) {
    const rd = B.rounds[r], [round, wk] = String(rd.name).split(' · ');
    if (r === 0 && byes.includes(myId)) { rows.push({ kind: 'bye', round, wk, now: r === rNow }); continue; }
    const g = rd.games.find(x => x.a === slot || x.b === slot);
    if (!g) break;
    const opp = g.a === slot ? g.b : g.a;
    if (r <= rNow && slot === myId) {
      const s = side(g, myId), won = !!g.done && s.p === 1;
      const lv = r === rNow && !g.done && live && live.opp === opp && fin(live.p) ? live.p : null;
      rows.push({ kind: 'game', round, wk, now: r === rNow, opp, me: s.me, them: s.them, p: lv != null ? lv : s.p, act: s.act, oppAct: s.oppAct, live: !!g.live, done: !!g.done, won });
      if (g.done && !won) { out = true; break; }
      // a game still open: the bracket advanced its favourite, so the next round is looked up from whoever holds my place
      slot = !g.done && s.p < 0.5 ? opp : myId;
      continue;
    }
    // the next round: the opponent the bracket expects, and who else may come out of the game that feeds that side
    const feed = r > 0 ? B.rounds[r - 1].games.find(x => x.a === opp || x.b === opp) : null;
    const alt = feed && !feed.done ? (feed.a === opp ? feed.b : feed.a) : null, altP = feed && !feed.done ? (feed.a === opp ? feed.p : 1 - feed.p) : null;
    const s = slot === myId ? side(g, myId) : { me: null, them: null, p: null };
    rows.push({ kind: 'next', round, wk, opp, alt, altP, me: s.me, them: s.them, p: s.p });
    break;
  }
  return { missed: false, out, rows };
}
