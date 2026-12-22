// Pure season logic for the main process (no Electron, no network): season Monte Carlo, live standings,
// the player game-log rows and the K / D/ST scoring breakdown. main.js fetches the data and calls these.
'use strict';

const PHI_ERF = x => { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); };
const phi = z => 0.5 * (1 + PHI_ERF(z / Math.SQRT2));

// ---------- lineup slots ----------
// The slot table and its eligibility are freeagents.js (SLOTS, ELIG, canPlay): one table for the whole app. A player carrying ESPN's
// eligibleSlots is matched through them (that is how IDP, P and HC slots fill); otherwise by position id. 20 bench and 21 IR never score.
const { ELIG: SLOT_ELIG, SLOTS, canPlay } = require('./freeagents');
// dedicated slots first, then flex slots from narrowest to widest
const FILL_ORDER = [0, 1, 2, 4, 6, 8, 9, 10, 12, 13, 17, 16, 18, 19, 3, 5, 11, 14, 23, 15, 7];
const NON_SCORING = new Set([20, 21]);
const DEFAULT_SLOTS = { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1 };
const warned = new Set(), liveLogged = new Set();
function slotPlan(counts, log) {
  const c = counts && Object.keys(counts).length ? counts : DEFAULT_SLOTS;
  for (const k of Object.keys(c)) if (Number(c[k]) > 0 && !SLOTS[k] && !NON_SCORING.has(Number(k)) && !warned.has(k)) { warned.add(k); if (log) log('season: lineup slot id ' + k + ' is not supported and is ignored'); }
  return FILL_ORDER.filter(id => Number(c[id]) > 0).map(id => [SLOT_ELIG[id] || [], Number(c[id]), id]);
}
// Best lineup total from pool values {pos, v, slots?}, filling the plan greedily (slots: the player's ESPN eligibleSlots).
function lineupSum(pool, plan) {
  pool = pool.slice().sort((a, b) => b.v - a.v);
  const used = new Array(pool.length).fill(false); let sum = 0;
  const fits = (x, elig, id) => id != null ? canPlay(id, x.pos, x.slots) : elig.includes(x.pos);
  for (const [elig, n, id] of plan) for (let i = 0; i < n; i++) { const j = pool.findIndex((x, k) => !used[k] && fits(x, elig, id)); if (j >= 0) { used[j] = true; sum += pool[j].v; } }
  return sum;
}

// ---------- bracket ----------
const nextPow2 = n => { let b = 2; while (b < n) b *= 2; return b; };
// Fixed (non-reseeded) single-elimination bracket for B slots, the usual layout: order(2) = [1,2]; order(2n) puts seed s next to 2n+1-s.
// B = 8: 1v8, 4v5 | 2v7, 3v6, then the winners of the first two meet and the winners of the last two meet, then the final.
// A seed above the team count N is empty, so its opponent has a bye: N=6 -> seeds 1 and 2; N=5 -> 1-3; N=7 -> 1; N=3 -> 1; N=4, 8 -> none.
function bracketOrder(B) { let o = [1, 2]; while (o.length < B) { const m = o.length * 2; o = o.flatMap(s => [s, m + 1 - s]); } return o; }
const roundName = teams => teams <= 2 ? 'Final' : teams === 4 ? 'Semifinal' : teams === 8 ? 'Quarterfinal' : `Round of ${teams}`;
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function mulberry32(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Out for every remaining week (IR, suspension) versus out for the current week only (OUT, doubtful: he may be back next week).
const OUT_STATUS = new Set(['INJURY_RESERVE', 'SUSPENSION']);
const OUT_WEEK = new Set(['OUT', 'DOUBTFUL']);
const ASSUMPTIONS = 'A player listed out or doubtful is left out of this week only; players on IR or suspended are left out of every remaining week.';
const hasSchedule = proMap => !!proMap && Object.values(proMap).some(t => t && t.games && Object.keys(t.games).length);
const norm = (w, l, t) => (w + 0.5 * t) / Math.max(1, w + l + t);
const prettyRule = r => String(r).toLowerCase().replace(/_/g, ' ');

function simulate({ d, liveMs, proMap, log, rng, sims, weekly }) {
  const ss = d.settings.scheduleSettings || {}, regN = ss.matchupPeriodCount, N = sims || 10000;
  const cur = (d.status && d.status.currentMatchupPeriod) || d.scoringPeriodId, sp = d.scoringPeriodId;
  const season = d.seasonId || (d.status && d.status.seasonId);
  const postSeason = cur > regN;
  const teams = {};
  for (const t of d.teams) {
    const o = t.record.overall;
    teams[t.id] = { id: t.id, name: (t.name || `${t.location || ''} ${t.nickname || ''}`).trim(), logo: t.logo || '', w: o.wins, l: o.losses, t: o.ties || 0, pf: o.pointsFor, pa: o.pointsAgainst, gb: o.gamesBack, seedNo: t.playoffSeed || 0, div: t.divisionId,
      streak: o.streakType ? (o.streakType === 'WIN' ? 'W' : o.streakType === 'LOSS' ? 'L' : 'T') + o.streakLength : '', players: [], scores: [] };
  }
  const ids = Object.keys(teams).map(Number), n = ids.length, ix = {}; ids.forEach((id, i) => { ix[id] = i; });
  // playoffTeamCount 0 is a league without playoffs: no bracket, no cut line, the title goes to the best record. Only a missing count is 6.
  const nPO = Math.min(typeof ss.playoffTeamCount === 'number' ? Math.max(0, ss.playoffTeamCount) : 6, n);
  // Divisions (scheduleSettings.divisions, team.divisionId): each division's winner is seeded ahead of every wild card, as ESPN does.
  // Only with two or more divisions, every team in one, and at least as many playoff spots as divisions.
  const divList = Array.isArray(ss.divisions) ? ss.divisions : [];
  const divOn = divList.length > 1 && nPO >= divList.length && ids.every(id => teams[id].div != null);
  const divs = divOn ? Object.fromEntries(ids.map(id => [id, teams[id].div])) : null;
  const names = Object.fromEntries(ids.map(id => [id, teams[id].name])), logos = Object.fromEntries(ids.map(id => [id, teams[id].logo]));
  const rule = ss.playoffSeedingRule;
  const base = { t: Date.now(), cur, regN, nPO, reseed: !!ss.playoffReseed, names, logos, ...(divs ? { divs } : {}), seedNote: rule && !/POINT/i.test(rule) ? prettyRule(rule) : null, phase: postSeason ? 'playoffs' : 'regular' };
  if (!hasSchedule(proMap)) {
    const standings = ids.map(id => ({ id, name: teams[id].name, logo: teams[id].logo, w: teams[id].w, l: teams[id].l, t: teams[id].t, pf: teams[id].pf, pa: teams[id].pa, gb: teams[id].gb, streak: teams[id].streak, projW: null }));
    return { ...base, degraded: 'no NFL schedule', sims: 0, sd: null, standings, weeks: {}, bracket: null };
  }
  const byeIn = (proId, wk) => { const t = proMap[proId], g = t && t.games && (t.games[wk] || t.games[String(wk)]); return !(g && g.length); };

  // per-team weekly SD from the regular-season scores so far (at least 6 weeks), else 24
  for (const m of d.schedule) {
    if (!m.home || !m.away || m.matchupPeriodId >= cur || m.matchupPeriodId > regN) continue;
    if (typeof m.home.totalPoints === 'number' && typeof m.away.totalPoints === 'number' && teams[m.home.teamId] && teams[m.away.teamId]) { teams[m.home.teamId].scores.push(m.home.totalPoints); teams[m.away.teamId].scores.push(m.away.totalPoints); }
  }
  const sdOf = new Array(n).fill(24);
  ids.forEach((id, i) => { const s = teams[id].scores; if (s.length >= 6) { const mu = s.reduce((a, b) => a + b, 0) / s.length; sdOf[i] = Math.sqrt(s.reduce((a, b) => a + (b - mu) * (b - mu), 0) / (s.length - 1)); } });
  const sdKnown = ids.filter((id, i) => teams[id].scores.length >= 6).length;
  // A dozen scores say little about one team's own spread (real leagues hit both ends of the 15-35 clamp from noise alone), and the
  // spread decides upset odds. Each team's sd is pulled halfway to the league's pooled sd before the clamp.
  if (sdKnown) {
    const known = ids.map((id, i) => i).filter(i => teams[ids[i]].scores.length >= 6), pooled = Math.sqrt(known.reduce((a, i) => a + sdOf[i] * sdOf[i], 0) / known.length);
    for (const i of known) sdOf[i] = Math.min(35, Math.max(15, (sdOf[i] + pooled) / 2));
  }

  // weeks: scoring periods of each playoff round. matchupPeriods maps a matchup period id to its scoring periods, so rounds may differ
  // in length; a round it does not list takes the league's playoffMatchupPeriodLength after the previous round.
  const roundLen = Math.max(1, ss.playoffMatchupPeriodLength || 1);
  const mps = ss.matchupPeriods || {};
  const B = nPO >= 2 ? nextPow2(nPO) : 0, R = B ? Math.log2(B) : 0;
  // The winners bracket as ESPN lists it; round r is its r-th matchup period. A game is decided by ESPN's winner, or by the scores of a
  // period already past. The season is complete once the last round's game is decided: then every bracket game is a real result.
  const wb = postSeason ? d.schedule.filter(m => m.playoffTierType === 'WINNERS_BRACKET' && m.home && m.away && teams[m.home.teamId] && teams[m.away.teamId]) : [];
  const periods = [...new Set(wb.map(m => m.matchupPeriodId))].sort((a, b) => a - b);
  const decided = m => m.winner === 'HOME' || m.winner === 'AWAY' || (m.matchupPeriodId < cur && typeof m.home.totalPoints === 'number' && typeof m.away.totalPoints === 'number' && m.home.totalPoints !== m.away.totalPoints);
  const complete = !!R && periods.length >= R && wb.some(m => m.matchupPeriodId === periods[R - 1] && decided(m));
  // the first playoff round's first week: from matchupPeriods, else this week's offset between scoring and matchup periods. Once the
  // season is over ESPN's scoring period runs on past the last round, so a finished season without matchupPeriods counts weeks as periods.
  const poBase = mps[regN + 1] && mps[regN + 1][0] != null ? Number(mps[regN + 1][0]) : complete ? regN + 1 : sp + (regN + 1 - cur);
  const rwCache = [];
  const roundWeeks = r => {
    if (rwCache[r]) return rwCache[r];
    const own = mps[regN + 1 + r];
    if (Array.isArray(own) && own.length) return (rwCache[r] = own.map(Number));
    const from = r ? roundWeeks(r - 1)[roundWeeks(r - 1).length - 1] + 1 : poBase;
    return (rwCache[r] = Array.from({ length: roundLen }, (_, k) => from + k));
  };
  const lastWk = (d.status && d.status.finalScoringPeriod) || (R ? roundWeeks(R - 1)[roundWeeks(R - 1).length - 1] : poBase - 1);

  const plan = slotPlan(d.settings.rosterSettings && d.settings.rosterSettings.lineupSlotCounts, log);
  // ESPN's rest-of-season projection covers every NFL week left (through Week 18), not only the weeks the fantasy season uses, so the
  // per-game figure divides by the games left in the NFL schedule. Dividing by the fantasy weeks alone inflated every player, and most
  // of all a player whose bye is still to come.
  const rosEnd = Math.max(lastWk, ...Object.values(proMap).flatMap(t => Object.keys((t && t.games) || {}).filter(w => t.games[w] && t.games[w].length).map(Number)));
  let nWeekly = 0, nPlayers = 0;
  for (const t of d.teams) for (const e of (t.roster && t.roster.entries) || []) {
    const p = e.playerPoolEntry.player, st = p.stats || [];
    const ros = st.find(x => x.seasonId === Number(season || x.seasonId) && x.scoringPeriodId === 0 && x.statSourceId === 1 && x.statSplitTypeId === 0);
    let games = 0; for (let w = sp; w <= rosEnd; w++) if (!byeIn(p.proTeamId, w)) games++;
    // ESPN's own projection for each week still to come (league scoring), from the roster entry itself or from main.js (`weekly`:
    // { playerId: { week: points } }). A week that has one uses it, so a team's predicted score moves with the matchup of that week;
    // a week without one falls back to the rest-of-season figure per game.
    const wk = {};
    for (const x of st) if (x.seasonId === Number(season || x.seasonId) && x.statSourceId === 1 && x.statSplitTypeId === 1 && x.scoringPeriodId >= sp && typeof x.appliedTotal === 'number') wk[x.scoringPeriodId] = x.appliedTotal;
    Object.assign(wk, weekly && weekly[p.id]);
    if (Object.keys(wk).some(w => Number(w) > sp)) nWeekly++;
    nPlayers++;
    teams[t.id].players.push({ wk, pos: p.defaultPositionId, ...(Array.isArray(p.eligibleSlots) ? { slots: p.eligibleSlots } : {}), pro: p.proTeamId, per: ros && games ? ros.appliedTotal / games : 0, out: e.lineupSlotId === 21 || OUT_STATUS.has(p.injuryStatus), outNow: OUT_WEEK.has(p.injuryStatus) });
  }
  const weekMean = (id, wk) => lineupSum(teams[id].players.filter(x => !x.out && !(x.outNow && wk === sp)).map(x => ({ pos: x.pos, slots: x.slots, v: byeIn(x.pro, wk) ? 0 : typeof x.wk[wk] === 'number' ? x.wk[wk] : x.per })), plan);
  // a week no NFL team plays in (beyond the schedule ESPN published) is not a week of zeros: use the last week that has games and flag the result
  const noGames = wk => !Object.values(proMap).some(t => t && t.games && (t.games[wk] || t.games[String(wk)] || []).length);
  let beyond = false;
  const playWk = wk => { if (!noGames(wk)) return wk; beyond = true; let k = wk; while (k > 1 && noGames(k)) k--; return k; };

  // A live matchup (main.js side objects: act, live, varr, leftN/liveN/doneN) at its two ends:
  //   idle  no points scored and no uncertainty left on either side: the week has not started and its games are unknown, not a finished
  //         week. Treating it as decided made it a coin with one face; it is simulated like any future week instead.
  //   over  every starter on both sides is final (or on bye) and points were scored: the result is the score.
  // The mean of a matchup in progress is the app's one "projected" rule (side.live, liveproj.js), ESPN's number only when that is missing or 0.
  const projOf = s => (s.live > 0 ? s.live : s.espnProj != null ? s.espnProj : s.live);
  const isIdle = lm => !!lm && !(lm.h.act > 0) && !(lm.a.act > 0) && !(lm.h.varr > 0) && !(lm.a.varr > 0);
  const sideOver = s => (typeof s.leftN === 'number' && typeof s.liveN === 'number' ? s.leftN === 0 && s.liveN === 0 : !(s.varr > 0));
  const isOver = lm => !!lm && sideOver(lm.h) && sideOver(lm.a) && (lm.h.act > 0 || lm.a.act > 0);
  // a matchup period that spans several scoring periods is only over in its last one
  const lastWeekOf = mp => { const w = mps[mp]; return !(Array.isArray(w) && w.length) || Number(w[w.length - 1]) <= sp; };
  // A live side covers this NFL week only, unless main.js already added the weeks still to come of its matchup (side.restN): the weeks
  // after this one get their weekly means and one weekly variance each, so a two-week matchup or round is never decided after week one.
  // Returns [mean to add, variance to add].
  const restOf = (s, id, wks) => { const left = wks.filter(w => w > sp); if (!left.length || s.restN > 0) return [0, 0]; const v = sdOf[ix[id]] * sdOf[ix[id]]; return [left.reduce((t, w) => t + weekMean(id, playWk(w)), 0), v * left.length]; };
  // the NFL weeks of a regular-season matchup period still to be played (a two-week matchup sums two weekly means, sd x sqrt(2))
  const weeksLeftOf = mp => { const w = mps[mp]; return (Array.isArray(w) && w.length ? w.map(Number) : [sp + (mp - cur)]).filter(x => x >= sp); };
  const sumMean = (id, mp) => weeksLeftOf(mp).reduce((t, w) => t + weekMean(id, w), 0), sdFor = (id, mp) => sdOf[ix[id]] * Math.sqrt(Math.max(1, weeksLeftOf(mp).length));

  // remaining regular-season matchups (none once the regular season is over)
  const future = [];
  if (!postSeason) for (const m of d.schedule) {
    if (!m.home || !m.away || m.matchupPeriodId > regN || m.matchupPeriodId < cur || m.playoffTierType && m.playoffTierType !== 'NONE') continue;
    const h = m.home.teamId, a = m.away.teamId;
    if (m.matchupPeriodId === cur) {
      const lm = liveMs && liveMs.find(x => x.h && x.a && x.h.id === h && x.a.id === a);
      // A live matchup with no points scored and no uncertainty left is a week that has not started with its games unknown, not a
      // finished one: treating it as decided made the last week a coin with one face. Such a week is simulated like any future week.
      const idle = isIdle(lm);
      // The other end: every starter's game is final, so the week is decided by the scores even though ESPN has not rolled the week
      // over yet. Simulating it (the sd is floored at 1) made a 0.4-point win a 61% chance and un-clinched a clinched team until Tuesday.
      if (lm && !idle && isOver(lm) && lastWeekOf(cur)) {
        future.push({ wk: cur, h, a, hm: lm.h.act, am: lm.a.act, hsd: 0, asd: 0, hact: lm.h.act, aact: lm.a.act, espnWP: m.home.winProbability, done: true });
        continue;
      }
      const wl = weeksLeftOf(cur);
      const mean = (s, id) => { const v = projOf(s); return idle && !(v > 0) ? sumMean(id, cur) : v + restOf(s, id, wl)[0]; };
      const sd = (s, id) => idle ? sdFor(id, cur) : Math.max(1, Math.sqrt(s.varr + restOf(s, id, wl)[1]));
      future.push({ wk: cur, h, a, hm: lm ? mean(lm.h, h) : sumMean(h, cur), am: lm ? mean(lm.a, a) : sumMean(a, cur), hsd: lm ? sd(lm.h, h) : sdFor(h, cur), asd: lm ? sd(lm.a, a) : sdFor(a, cur), hact: lm ? lm.h.act : 0, aact: lm ? lm.a.act : 0, espnWP: m.home.winProbability });
    } else {
      future.push({ wk: m.matchupPeriodId, h, a, hm: sumMean(h, m.matchupPeriodId), am: sumMean(a, m.matchupPeriodId), hsd: sdFor(h, m.matchupPeriodId), asd: sdFor(a, m.matchupPeriodId) });
    }
  }
  for (const f of future) f.p = f.done ? (f.hm > f.am ? 1 : f.hm < f.am ? 0 : 0.5) : phi((f.hm - f.am) / Math.sqrt(f.hsd * f.hsd + f.asd * f.asd));

  // playoff round means and SDs per team (a multi-week round sums the weekly means and scales the SD by sqrt(weeks))
  // (a complete season needs no projection: every game is a real result, and weeks past the NFL schedule must not flag it)
  const poMean = ids.map(id => Array.from({ length: R }, (_, r) => complete ? 0 : roundWeeks(r).reduce((s, w) => s + weekMean(id, playWk(w)), 0)));
  const poSd = (i, r) => sdOf[i] * Math.sqrt(roundWeeks(r).length);

  // real playoff results: rounds already played are fixed, the round in progress uses live scores
  // score: the real points of a decided game, or the points so far of the game in progress (the bracket shows them, CO-08)
  const known = Array.from({ length: R }, () => new Map()), live = Array.from({ length: R }, () => new Map()), score = Array.from({ length: R }, () => new Map());
  const key = (a, b) => a < b ? a * 64 + b : b * 64 + a;
  // The live matchup of two teams, whichever of them ESPN lists at home (AS-04): { h, a } with h the side of team `hId`.
  const liveOf = (hId, aId) => { const x = liveMs && liveMs.find(y => y.h && y.a && ((y.h.id === hId && y.a.id === aId) || (y.h.id === aId && y.a.id === hId))); return !x ? null : x.h.id === hId ? x : { h: x.a, a: x.h }; };
  // A game in progress: its points so far, its result once every starter is done in the round's last week, else the live mean and sd
  // (the scorebug model's projection and spread: liveproj.js plus the weeks of the round still to come). false for an idle matchup.
  const applyLive = (r, hId, aId, lm) => {
    // The same two ends as a regular-season week. An idle round (no points, nothing known) keeps the round's own projection: with
    // zero means and the floor sd it was a silent coin flip, and the bracket then advanced whichever team was listed first.
    if (!lm || isIdle(lm)) return false;
    const a = ix[hId], b = ix[aId];
    score[r].set(key(a, b), { [a]: lm.h.act, [b]: lm.a.act });
    const rw = roundWeeks(r);
    if (isOver(lm) && lm.h.act !== lm.a.act && rw[rw.length - 1] <= sp) { known[r].set(key(a, b), lm.h.act > lm.a.act ? a : b); return true; }
    const ra = restOf(lm.h, hId, rw), rb = restOf(lm.a, aId, rw);
    live[r].set(key(a, b), { [a]: [projOf(lm.h) + ra[0], Math.max(1, Math.sqrt(lm.h.varr + ra[1]))], [b]: [projOf(lm.a) + rb[0], Math.max(1, Math.sqrt(lm.a.varr + rb[1]))] });
    return true;
  };
  // the round in progress: the playoff round whose matchup period is this one
  const rNow = postSeason && R && cur - regN - 1 >= 0 && cur - regN - 1 < R ? cur - regN - 1 : -1;
  let viaWb = 0;
  if (postSeason && R) {
    for (const m of wb) {
      const r = periods.indexOf(m.matchupPeriodId); if (r >= R) continue;
      const a = ix[m.home.teamId], b = ix[m.away.teamId], hp = m.home.totalPoints, ap = m.away.totalPoints;
      let win = m.winner === 'HOME' ? a : m.winner === 'AWAY' ? b : -1;
      if (win < 0 && decided(m)) win = hp > ap ? a : b;
      const lm = liveOf(m.home.teamId, m.away.teamId);
      if (win >= 0) {
        known[r].set(key(a, b), win);
        if (typeof hp === 'number' && typeof ap === 'number' && (hp > 0 || ap > 0)) score[r].set(key(a, b), { [a]: hp, [b]: ap });
        else if (lm && (lm.h.act > 0 || lm.a.act > 0)) score[r].set(key(a, b), { [a]: lm.h.act, [b]: lm.a.act });
        continue;
      }
      if (applyLive(r, m.home.teamId, m.away.teamId, lm) && r === rNow) viaWb++;
    }
  }

  const w0 = ids.map(id => teams[id].w), l0 = ids.map(id => teams[id].l), t0 = ids.map(id => teams[id].t), pf0 = ids.map(id => teams[id].pf);
  // seeding: win percentage (a tie is half a win), then points for; with divisions each division's best team first (divFirst).
  // Head-to-head and division tiebreaks are not modelled.
  const divFirst = order => { if (!divs) return order; const seen = new Set(), top = [], rest = []; for (const i of order) { const v = divs[ids[i]]; if (seen.has(v)) rest.push(i); else { seen.add(v); top.push(i); } } return top.concat(rest); };
  const seed0 = (() => {
    const order = ids.map((id, i) => i);
    if (postSeason) {
      const real = order.filter(i => teams[ids[i]].seedNo > 0);
      if (real.length === n && new Set(real.map(i => teams[ids[i]].seedNo)).size === n) return order.sort((a, b) => teams[ids[a]].seedNo - teams[ids[b]].seedNo);
      // no playoffSeed for every team: seed the way the regular season does (record, then points for), never by team id
      return divFirst(order.sort((a, b) => norm(w0[b], l0[b], t0[b]) - norm(w0[a], l0[a], t0[a]) || pf0[b] - pf0[a]));
    }
    return order;
  })();

  // AS-04: the round in progress uses the live matchups even when ESPN's winners-bracket entry for a game is missing or names the teams
  // the other way round (a real playoff week showed pre-game numbers while the scorebug had the game in its third quarter). Every live
  // matchup of this period between two playoff teams that has no result or live entry yet is taken as their bracket game: the bracket
  // only ever looks it up for two teams it pairs in this round.
  let viaLive = 0;
  if (rNow >= 0) {
    const field = new Set(seed0.slice(0, nPO));
    for (const x of liveMs || []) {
      if (!x.h || !x.a || ix[x.h.id] == null || ix[x.a.id] == null || !field.has(ix[x.h.id]) || !field.has(ix[x.a.id])) continue;
      const k = key(ix[x.h.id], ix[x.a.id]);
      if (known[rNow].has(k) || live[rNow].has(k)) continue;
      if (applyLive(rNow, x.h.id, x.a.id, x)) viaLive++;
    }
  }

  // One seed per league and week (records only, not the live projections): every rerun during the games draws the same random numbers,
  // so the odds move only when the inputs do. Seeding from the rounded projections made playoff odds wobble a point or two with no news.
  const rand = rng || mulberry32(hashStr([cur, ...ids.map(id => `${id}:${teams[id].w}-${teams[id].l}-${teams[id].t}`)].join('|')));
  let spare = null;
  const randn = () => { if (spare !== null) { const s = spare; spare = null; return s; } let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); const r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * v); return r * Math.cos(2 * Math.PI * v); };

  const acc = ids.map(() => ({ w: 0, l: 0, t: 0, pf: 0, po: 0, bye: 0, fin: 0, champ: 0, seedSum: 0, seeds: new Array(n).fill(0), cwN: 0, poW: 0, poL: 0 }));
  // this week's matchup per simulated season: 1 won, 0 lost or tied, -1 no matchup this week. It splits the playoff odds into "with a win"
  // and "with a loss" (standings row `now`), which is what explains a team below the cut line beside a better-looking record.
  const cw = new Int8Array(n).fill(-1);
  const order = bracketOrder(B || 2);
  // Leagues that reseed re-pair the survivors after every round, best remaining seed against the worst. rank(t) is the team's seed position.
  const reseed = !!ss.playoffReseed;
  const repair = (alive, rank) => { const s = alive.slice().sort((x, y) => rank(x) - rank(y)), o = []; for (let i = 0; i < s.length / 2; i++) o.push(s[i], s[s.length - 1 - i]); return o; };
  const rk = new Int32Array(n);
  const game = (a, b, r) => {
    const k = key(a, b), fx = known[r].get(k); if (fx !== undefined) return fx;
    const lv = live[r].get(k);
    const [ma, sa] = lv ? lv[a] : [poMean[a][r], poSd(a, r)], [mb, sb] = lv ? lv[b] : [poMean[b][r], poSd(b, r)];
    return ma + sa * randn() >= mb + sb * randn() ? a : b;
  };
  const W = new Float64Array(n), L = new Float64Array(n), T = new Float64Array(n), PF = new Float64Array(n);
  const cmp = (a, b) => norm(W[b], L[b], T[b]) - norm(W[a], L[a], T[a]) || PF[b] - PF[a];
  for (let it = 0; it < N; it++) {
    for (let i = 0; i < n; i++) { W[i] = w0[i]; L[i] = l0[i]; T[i] = t0[i]; PF[i] = pf0[i]; }
    for (const f of future) {
      const h = ix[f.h], a = ix[f.a], hs = f.hm + f.hsd * randn(), as = f.am + f.asd * randn();
      PF[h] += hs; PF[a] += as;
      if (hs > as) { W[h]++; L[a]++; } else if (hs < as) { W[a]++; L[h]++; } else { T[h]++; T[a]++; }
      if (f.wk === cur) { cw[h] = hs > as ? 1 : 0; cw[a] = as > hs ? 1 : 0; }
    }
    const seeds = postSeason ? seed0 : divFirst(ids.map((id, i) => i).sort(cmp));
    for (let i = 0; i < n; i++) { const a = acc[i]; a.w += W[i]; a.l += L[i]; a.t += T[i]; a.pf += PF[i]; }
    seeds.forEach((tm, i) => { acc[tm].seeds[i]++; acc[tm].seedSum += i + 1; });
    if (!R) { if (nPO === 1) acc[seeds[0]].po++; acc[seeds[0]].champ++; continue; }   // no playoffs (or one team): the best record takes the title
    const P = seeds.slice(0, nPO);
    P.forEach(tm => { acc[tm].po++; if (cw[tm] === 1) acc[tm].poW++; else if (cw[tm] === 0) acc[tm].poL++; });
    for (let i = 0; i < n; i++) if (cw[i] === 1) acc[i].cwN++;
    let cr = order.map(s => s <= nPO ? P[s - 1] : -1);
    if (reseed) P.forEach((tm, i) => { rk[tm] = i; });
    for (let r = 0; r < R; r++) {
      if (reseed && r) cr = repair(cr, t => rk[t]);
      const nx = [];
      for (let i = 0; i < cr.length; i += 2) {
        const a = cr[i], b = cr[i + 1];
        if (a < 0 || b < 0) { const w = a < 0 ? b : a; if (r === 0) acc[w].bye++; nx.push(w); continue; }
        if (r === R - 1) { acc[a].fin++; acc[b].fin++; }
        nx.push(game(a, b, r));
      }
      cr = nx;
    }
    acc[cr[0]].champ++;
  }
  // AC-04: a simulated chance is printed as exactly 0% or 100% only when it is settled; `sure` lists the odds of a row that are: the seeds
  // of a postseason (playoffs, byes), every team in the field, no byes in the bracket, a team out of the field or beaten in a played game
  // (final, title), a team through to the final by played games (final), a complete season. Any other 0 or 1 is only what none (or all)
  // of the simulated seasons produced: the renderer prints it "<1%" / ">99%" (boards.js simPct).
  const field = new Set(postSeason ? seed0.slice(0, nPO) : []), wonIn = known.map(mp => new Set(mp.values())), lost = new Set();
  for (const mp of known) for (const [k, w] of mp) { const x = Math.floor(k / 64), y = k % 64; lost.add(w === x ? y : x); }
  const byeSeeds = new Set(postSeason ? order.map((sd, j) => (sd <= nPO && order[j ^ 1] > nPO ? seed0[sd - 1] : -1)).filter(x => x >= 0) : []);
  const inFinal = i => R > 0 && field.has(i) && Array.from({ length: R - 1 }, (_, r) => r).every(r => (r === 0 && byeSeeds.has(i)) || wonIn[r].has(i));
  const sureOf = i => { const out = postSeason && (!field.has(i) || lost.has(i)), k = [];
    if (postSeason || nPO >= n) k.push('po'); if (postSeason || B === nPO) k.push('bye');
    if (out || complete || (postSeason && inFinal(i))) k.push('fin'); if (out || complete) k.push('champ');
    return k; };
  const standings = ids.map((id, i) => { const a = acc[i];
    return { id, name: teams[id].name, logo: teams[id].logo, w: teams[id].w, l: teams[id].l, t: teams[id].t, pf: teams[id].pf, pa: teams[id].pa, gb: teams[id].gb, streak: teams[id].streak,
    projW: a.w / N, projL: a.l / N, projT: a.t / N, projPF: a.pf / N, po: a.po / N, bye: a.bye / N, fin: a.fin / N, champ: a.champ / N, sure: sureOf(i), seed: a.seedSum / N, seedDist: a.seeds.map(x => x / N),
    // `now`: this week's matchup while the regular season runs. p = chance to win it, poW / poL = chance to make the playoffs with a win /
    // with a loss (null when that side never happened in the simulation, as in a decided game).
    ...(!postSeason && R && cw[i] >= 0 ? { now: { p: a.cwN / N, poW: a.cwN ? a.poW / a.cwN : null, poL: N - a.cwN ? a.poL / (N - a.cwN) : null } } : {}) }; })
    // ordered by average simulated seed, the same rule the simulation seeds by (record, then points for, inside each simulated season).
    // Ordering by the average record instead put a team the simulation almost always seeds in the field below the cut line, and the
    // bracket then took a different six teams than the playoff column.
    .sort((a, b) => a.seed - b.seed || b.po - a.po || norm(b.projW, b.projL, b.projT) - norm(a.projW, a.projL, a.projT) || b.projPF - a.projPF);

  // most-likely bracket: the top seeds by average simulated seed (the standings order above), the favourite advances (a finished game advances its real winner)
  let bracket = null;
  if (R) {
    const S0 = standings.slice(0, nPO).map(x => x.id);
    const pm = (a, b, r) => {
      const ia = ix[a], ib = ix[b], k = key(ia, ib), fx = known[r].get(k), lv = live[r].get(k), sc = score[r].get(k);
      const [ma, sa] = lv ? lv[ia] : [poMean[ia][r], poSd(ia, r)], [mb, sb] = lv ? lv[ib] : [poMean[ib][r], poSd(ib, r)];
      // a decided game carries its real score (as, bs; done), a game in progress its points so far (as, bs; live) beside the projection
      return { a, b, am: ma, bm: mb, p: fx !== undefined ? (fx === ia ? 1 : 0) : phi((ma - mb) / Math.sqrt(sa * sa + sb * sb)), ...(fx !== undefined ? { done: true } : lv ? { live: true } : {}), ...(sc ? { as: sc[ia], bs: sc[ib] } : {}) };
    };
    let cr = order.map(s => s <= nPO ? S0[s - 1] : null);
    const byes = []; const rounds = [];
    for (let r = 0; r < R; r++) {
      if (reseed && r) cr = repair(cr, id => S0.indexOf(id));
      const nx = [], games = [];
      for (let i = 0; i < cr.length; i += 2) {
        const a = cr[i], b = cr[i + 1];
        if (a == null || b == null) { const w = a == null ? b : a; if (r === 0) byes.push(w); nx.push(w); continue; }
        const g = pm(a, b, r); games.push(g); nx.push(g.p >= 0.5 ? a : b);
      }
      const wks = roundWeeks(r);
      rounds.push({ name: `${roundName(cr.length)} · ${wks.length > 1 ? `Weeks ${wks[0]}-${wks[wks.length - 1]}` : `Week ${wks[0]}`}`, games });
      cr = nx;
    }
    bracket = { seeds: S0, byes, rounds, champ: cr[0] };
    // One count-only line per season and period (no names) when a game of the round in progress did not come from ESPN's winners
    // bracket entry: the owner's main.log then says which shape the real data has.
    const inPlay = rNow >= 0 && rounds[rNow] ? rounds[rNow].games.filter(g => !g.done) : [];
    const miss = inPlay.filter(g => !g.live).length, lk = `${season}|${cur}`;
    if (log && (miss || viaLive) && !liveLogged.has(lk)) {
      liveLogged.add(lk);
      log(`season: playoff period ${cur}: ${inPlay.length} bracket games not decided, ${viaWb} live through ESPN's winners bracket, ${viaLive} through the live matchups, ${miss} without a live matchup (winners-bracket entries ${wb.length}, live matchups ${(liveMs || []).length})`);
    }
  }
  const weeks = {}; for (const f of future) (weeks[f.wk] = weeks[f.wk] || []).push(f);
  const sdv = ids.map((id, i) => sdOf[i]);
  return { ...base, ...(beyond ? { degraded: 'playoff weeks beyond the NFL schedule' } : {}), ...(complete && bracket ? { complete: true } : {}), assumptions: ASSUMPTIONS, mktN: (liveMs || []).reduce((t, m) => t + ((m.h && m.h.mktN) || 0) + ((m.a && m.a.mktN) || 0), 0), weekly: nPlayers > 0 && nWeekly >= nPlayers / 2, sims: N, sd: Math.round(sdv.reduce((a, b) => a + b, 0) / n), sdMin: Math.round(Math.min(...sdv)), sdMax: Math.round(Math.max(...sdv)), sdTeams: sdKnown, roundLen, lastWk, standings, weeks, bracket };
}

// "Standings if this week plays out": W-L-T of every team after the live matchups finish as projected. Only regular-season weeks.
function liveStandings(T, ms, season, ties) {
  const off = !!(season && season.regN && season.cur > season.regN);
  if (off) return { off, rows: [] };
  const rec = {};
  for (const id in T) rec[id] = { id: Number(id), name: T[id].name, w: T[id].w, l: T[id].l, t: T[id].t != null ? T[id].t : (ties && ties[id]) || 0, pf: T[id].pf, pa: T[id].pa || 0, pw: 0, pl: 0, pt: 0 };
  for (const id in rec) { rec[id].pw = rec[id].w; rec[id].pl = rec[id].l; rec[id].pt = rec[id].t; }
  for (const m of ms) {
    if (!m.h || !m.a || !rec[m.h.id] || !rec[m.a.id]) continue;
    const h = rec[m.h.id], a = rec[m.a.id];
    if (m.h.live > m.a.live) { h.pw++; a.pl++; } else if (m.h.live < m.a.live) { a.pw++; h.pl++; } else { h.pt++; a.pt++; }
    h.pf += m.h.live; a.pf += m.a.live; h.pa += m.a.live; a.pa += m.h.live;
  }
  let rows = Object.values(rec).map(r => ({ ...r, xw: r.pw + 0.5 * r.pt })).sort((a, b) => norm(b.pw, b.pl, b.pt) - norm(a.pw, a.pl, a.pt) || b.pf - a.pf);
  // with divisions (season.divs from simulate) each division's best team is listed first, so the cut line counts its automatic berth
  const dv = season && season.divs;
  if (dv) { const seen = new Set(), top = [], rest = []; for (const r of rows) { const v = dv[r.id]; if (v == null || seen.has(v)) rest.push(r); else { seen.add(v); top.push({ ...r, divWin: true }); } } rows = top.concat(rest); }
  return { off, rows };
}

// ---------- player game log rows ----------
// stats: the player's kona_playercard stat entries. A past week with stats takes its opponent from the team recorded on that entry
// (proTeamId, falling back to the player's current team); a past week without stats is DNP (BYE when his team had no game); future weeks
// show the upcoming opponent or BYE; with no NFL schedule loaded nothing is called a bye ("–").
function logRows({ stats, season, proId, proMap, sp, weeks = 18, pos, scoringItems }) {
  const known = hasSchedule(proMap);
  const gameOf = (tid, wk) => { const t = proMap && proMap[tid], g = t && t.games && (t.games[wk] || t.games[String(wk)]); return g && g[0] || null; };
  const oppOf = (tid, wk) => {
    const g = gameOf(tid, wk); if (!g) return null;
    const home = g.homeProTeamId === tid, o = proMap[home ? g.awayProTeamId : g.homeProTeamId];
    return (home ? '' : '@') + (o ? o.ab : '?');
  };
  const rows = [];
  for (let wk = 1; wk <= weeks; wk++) {
    const a = stats.find(x => x.seasonId === Number(season) && x.scoringPeriodId === wk && x.statSourceId === 0 && x.statSplitTypeId === 1);
    const pr = stats.find(x => x.seasonId === Number(season) && x.scoringPeriodId === wk && x.statSourceId === 1 && x.statSplitTypeId === 1);
    let opp;
    if (!known) opp = '–';
    else if (a) opp = oppOf(a.proTeamId || proId, wk) || '–';
    else if (sp && wk < sp) opp = gameOf(proId, wk) ? 'DNP' : 'BYE';
    else opp = oppOf(proId, wk) || 'BYE';
    const st = (a && a.stats) || {};
    const g = k => st[k] != null ? st[k] : null;
    rows.push({ wk, opp, played: !!a, fpts: a ? a.appliedTotal : null, proj: pr ? pr.appliedTotal : null,
      cmp: g(1), att: g(0), passYds: g(3), passTd: g(4), int: g(20), car: g(23), rushYds: g(24), rushTd: g(25), rec: g(53), recYds: g(42), recTd: g(43), tgt: g(58),
      ...(a && a.appliedStats && (pos === 'K' || pos === 'D/ST') ? { brk: breakdown(pos, a, scoringItems) } : {}) });
  }
  return rows;
}

// ---------- K and D/ST scoring breakdown ----------
// stat id -> [singular label, plural label, tier]. A tier item (points allowed / yards allowed bracket) has no count. Labels that are
// abbreviations or already read as plural keep one form.
const BRK = { 89: ['PA 0', null, 1], 90: ['PA 1-6', null, 1], 91: ['PA 7-13', null, 1], 92: ['PA 14-17', null, 1], 121: ['PA 18-21', null, 1], 122: ['PA 22-27', null, 1], 123: ['PA 28-34', null, 1], 124: ['PA 35-45', null, 1], 125: ['PA 46+', null, 1],
  128: ['YA <100', null, 1], 129: ['YA 100-199', null, 1], 130: ['YA 200-299', null, 1], 131: ['YA 300-349', null, 1], 132: ['YA 350-399', null, 1], 133: ['YA 400-449', null, 1], 134: ['YA 450-499', null, 1], 135: ['YA 500-549', null, 1], 136: ['YA 550+', null, 1],
  99: ['Sack', 'Sacks'], 95: ['INT', 'INTs'], 96: ['Fum rec', 'Fum recs'], 97: ['Blocked kick', 'Blocked kicks'], 98: ['Safety', 'Safeties'], 93: ['Blk kick TD', 'Blk kick TDs'], 94: ['Def TD', 'Def TDs'], 101: ['KR TD', 'KR TDs'], 102: ['PR TD', 'PR TDs'], 103: ['INT TD', 'INT TDs'], 104: ['Fum ret TD', 'Fum ret TDs'],
  198: ['FG 50-59'], 201: ['FG 60+'], 74: ['FG 50+'], 77: ['FG 40-49'], 80: ['FG 0-39'], 85: ['Missed FG'], 86: ['PAT'], 88: ['Missed PAT'] };
// stat id -> count stat of that exact bucket, used only when the league's points per item are unknown. 198 and 201 are not mapped to 74
// (the 50+ total) any more: that counted every 50+ kick in both buckets.
const CNT = { 74: 74, 77: 77, 80: 80, 85: 85, 86: 86, 88: 88 };
const SLOT_OF_POS = { K: 17, 'D/ST': 16 };
function breakdown(pos, a, scoringItems) {
  if (!a || !['K', 'D/ST'].includes(pos)) return null;
  const st = a.stats || {}, ap = a.appliedStats || {};
  const unit = id => {
    const it = (scoringItems || []).find(x => x.statId === id); if (!it) return 0;
    const ov = it.pointsOverrides && it.pointsOverrides[SLOT_OF_POS[pos]];
    return ov != null ? ov : it.points || 0;
  };
  const items = []; let known = 0, other = 0;
  for (const [k, pts] of Object.entries(ap)) {
    const id = Number(k), lab = BRK[id];
    if (!pts) continue;
    if (!lab) { other += pts; continue; }
    known += pts;
    if (lab[2]) { items.push({ l: lab[0], n: null, pts, text: lab[0] }); continue; }
    const u = unit(id), q = u ? pts / u : 0;
    let n = u && Math.abs(q - Math.round(q)) < 0.01 && Math.round(q) >= 1 ? Math.round(q) : CNT[id] && st[CNT[id]] > 0 ? st[CNT[id]] : u ? null : 1;
    items.push({ l: lab[0], n, pts, text: n > 1 ? `${n} ${lab[1] || lab[0]}` : lab[0] });
  }
  // parts must add up to the player's points: unknown scoring items and any rounding gap go to "Other"
  if (typeof a.appliedTotal === 'number') other = a.appliedTotal - known;
  if (Math.abs(other) >= 0.05) items.push({ l: 'Other', n: null, pts: other, text: 'Other' });
  let head = '';
  if (pos === 'D/ST') {
    head = `${st[120] ?? 0} PA · ${st[127] ?? 0} YDS allowed`;
    if (!items.some(i => /^PA/.test(i.l))) items.unshift({ l: `PA ${st[120] ?? 0}`, n: null, pts: 0, text: `PA ${st[120] ?? 0}` });
    if (!items.some(i => /^YA/.test(i.l))) items.splice(1, 0, { l: `YA ${st[127] ?? 0}`, n: null, pts: 0, text: `YA ${st[127] ?? 0}` });
  } else head = `FG ${st[83] || 0}/${st[84] || 0} · PAT ${st[86] || 0}/${st[87] || 0}`;
  return { head, items };
}

// ---------- the league's effective week (AL-01) ----------
// ESPN's scoring period keeps running past the league's last week (NFL week 18 for a league whose final is week 17, the whole off-season,
// any past season). Asked for that period, every player has no stats and the title game read 0.0 to 0.0, "Final, tied". The effective
// period is capped at status.finalScoringPeriod, and the matchup period is the one that holds it (scheduleSettings.matchupPeriods, else
// the last matchup period of the league: the regular season plus one per playoff round). `over`: ESPN has moved past the last week.
function capPeriod(v) {
  const st = (v && v.status) || {}, raw = v && v.scoringPeriodId, fin = Number(st.finalScoringPeriod) || 0;
  const over = fin > 0 && typeof raw === 'number' && raw > fin;
  const sp = over ? fin : raw;
  let mp = st.currentMatchupPeriod || sp;
  if (over) {
    const ss = (v.settings && v.settings.scheduleSettings) || {}, mps = ss.matchupPeriods || {};
    const k = Object.keys(mps).find(id => Array.isArray(mps[id]) && mps[id].map(Number).includes(sp));
    if (k != null) mp = Number(k);
    else if (typeof ss.matchupPeriodCount === 'number') {
      const nPO = typeof ss.playoffTeamCount === 'number' ? ss.playoffTeamCount : 6, R = nPO >= 2 ? Math.log2(nextPow2(nPO)) : 0;
      mp = Math.min(mp, ss.matchupPeriodCount + R);
    }
  }
  return { sp, mp, over, raw };
}

// ---------- the playoff round of a matchup (scorebug title, "Your path") ----------
// mp: the matchup period; regN: regular-season matchup periods; nPO: playoff teams; tier: ESPN's playoffTierType of the matchup (may be
// missing); pair: [teamA, teamB]; bracket: season.bracket (the round's games list the real pairs). A winners-bracket game is named by the
// round ('Quarterfinal', 'Semifinal', 'Championship', 'Round of 16'), any other playoff game is 'Consolation'. null in the regular season
// and when nothing says which kind of game it is. A tier of NONE (or none at all) is not trusted on its own: the bracket decides.
function roundOf({ mp, regN, nPO, tier, pair, bracket }) {
  if (!(mp > regN) || !(nPO >= 2)) return null;
  const B = nextPow2(nPO), R = Math.log2(B), r = mp - regN - 1;
  if (r >= R) return null;
  const nm = roundName(B >> r), name = nm === 'Final' ? 'Championship' : nm;
  if (tier === 'WINNERS_BRACKET') return name;
  const rd = bracket && bracket.rounds && bracket.rounds[r];
  if (rd && pair && rd.games.some(g => (g.a === pair[0] && g.b === pair[1]) || (g.a === pair[1] && g.b === pair[0]))) return name;
  if ((tier && tier !== 'NONE') || rd) return 'Consolation';
  return null;
}

// ---------- ESPN's weekly projections (main.js `weeklyProj`) ----------
// The x-fantasy-filter of the kona_player_info request: the rostered players and, by id, the projection entry of every week from this
// one to the end of the NFL season. A stat entry's id is statSourceId, statSplitTypeId, season, week, the week not padded ("11202615",
// "1120269"). Without the ids a league answers with the current week only. `value: 1` keeps ESPN's one latest actual entry (0 answers
// with an empty body).
const NFL_WEEKS = 18;
function weeklyFilter(ids, season, sp, last = NFL_WEEKS) {
  const add = []; for (let w = Math.max(1, Number(sp) || 1); w <= last; w++) add.push(`11${season}${w}`);
  return { players: { filterIds: { value: ids }, filterStatsForTopScoringPeriodIds: { value: 1, additionalValue: add } } };
}
// The answer as { playerId: { week: points } } (league scoring, this week and later, this season only).
// The week switcher: the fantasy week after the one ESPN is on, as { sp, mp } (its NFL week and the matchup period that holds it), or
// null when there is none to look at (the league's last week, a season that is over, a week that is not the next one). `v` is the
// league as fetchFantasyMeta keeps it (already capped by capPeriod). The matchup period comes from scheduleSettings.matchupPeriods
// (a two-week round keeps its period in its second week), else it is the next period.
function viewPeriod(v, week) {
  const st = (v && v.status) || {}, sp = v && v.scoringPeriodId, fin = Number(st.finalScoringPeriod) || 0;
  if (!Number.isInteger(sp) || !Number.isInteger(week) || week !== sp + 1 || (fin > 0 && week > fin) || week > 18) return null;
  const cur = st.currentMatchupPeriod || sp, mps = (v.settings && v.settings.scheduleSettings && v.settings.scheduleSettings.matchupPeriods) || {};
  const k = Object.keys(mps).find(id => Array.isArray(mps[id]) && mps[id].map(Number).includes(week));
  return { sp: week, mp: k != null ? Number(k) : cur + 1 };
}
function weeklyParse(r, season, sp) {
  const v = {};
  for (const p of (r && r.players) || []) {
    const pl = p.player || {}, m = {};
    for (const x of pl.stats || []) if (x.seasonId === Number(season) && x.statSourceId === 1 && x.statSplitTypeId === 1 && x.scoringPeriodId >= sp && typeof x.appliedTotal === 'number') m[x.scoringPeriodId] = x.appliedTotal;
    if (Object.keys(m).length) v[pl.id != null ? pl.id : p.id] = m;
  }
  return v;
}

module.exports = { ASSUMPTIONS, simulate, liveStandings, logRows, breakdown, slotPlan, lineupSum, bracketOrder, hasSchedule, weeklyFilter, weeklyParse, roundName, capPeriod, viewPeriod, roundOf, phi, BRK, CNT };
