// R2 analyst: hand-check seasonsim.js on a 4-team league (cur = last regular week, 2 playoff spots) against exact enumeration.
const SIM = require('../../../../seasonsim.js');
const { proMap } = require('../../../../test/fixtures/s-league.js');
const phi = z => 0.5 * (1 + (function (x) { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); })(z / Math.SQRT2));
function mk({ means, pf, rec, sdScores, regN = 3, cur = 3, nPO = 2, slots = { 0: 1 }, sched3 }) {
  const ids = [1, 2, 3, 4];
  const teams = ids.map(id => ({ id, name: 'Team ' + id, logo: '', playoffSeed: 0, record: { overall: { wins: rec[id][0], losses: rec[id][1], ties: rec[id][2] || 0, pointsFor: pf[id], pointsAgainst: 0, gamesBack: 0, streakType: 'WIN', streakLength: 1 } },
    roster: { entries: [{ lineupSlotId: 0, playerPoolEntry: { player: { id: id * 10, defaultPositionId: 1, proTeamId: 1, injuryStatus: 'ACTIVE', stats: [{ seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, appliedTotal: means[id] * 2 }] } } }] } }));
  const schedule = [];
  for (let wk = 1; wk < cur; wk++) { // past weeks with scores
    const sc = sdScores || {};
    schedule.push({ matchupPeriodId: wk, playoffTierType: 'NONE', home: { teamId: 1, totalPoints: (sc[1] || [])[wk - 1] ?? 100 }, away: { teamId: 2, totalPoints: (sc[2] || [])[wk - 1] ?? 100 } });
    schedule.push({ matchupPeriodId: wk, playoffTierType: 'NONE', home: { teamId: 3, totalPoints: (sc[3] || [])[wk - 1] ?? 100 }, away: { teamId: 4, totalPoints: (sc[4] || [])[wk - 1] ?? 100 } });
  }
  for (let wk = cur; wk <= regN; wk++) {
    schedule.push({ matchupPeriodId: wk, playoffTierType: 'NONE', home: { teamId: 1 }, away: { teamId: 2 } });
    schedule.push({ matchupPeriodId: wk, playoffTierType: 'NONE', home: { teamId: 3 }, away: { teamId: 4 } });
  }
  return { scoringPeriodId: cur, seasonId: 2026, status: { currentMatchupPeriod: cur }, settings: { scheduleSettings: { matchupPeriodCount: regN, playoffTeamCount: nPO }, rosterSettings: { lineupSlotCounts: slots } }, teams, schedule };
}
// ---- Case 1: default SD 24, one week to play, PF gaps decide ties
const means = { 1: 120, 2: 110, 3: 110, 4: 100 };
const d = mk({ means, pf: { 1: 3000, 2: 2000, 3: 1000, 4: 0 }, rec: { 1: [2, 0], 2: [1, 1], 3: [1, 1], 4: [0, 2] } });
const r = SIM.simulate({ d, proMap: proMap(), sims: 200000 });
const p = phi(10 / (24 * Math.SQRT2)), q = 1 - p;
const exp = { A: 1, B: 1 - p * p, C: p * p, D: 0 };
console.log('sd reported', r.sd, 'sdTeams', r.sdTeams, ' nPO', r.nPO, ' phase', r.phase);
console.log('hand P(win) = ', p.toFixed(4), ' hand po: T1', exp.A.toFixed(4), 'T2', exp.B.toFixed(4), 'T3', exp.C.toFixed(4), 'T4', exp.D);
for (const s of r.standings) console.log(' sim team', s.id, 'po', s.po.toFixed(4), 'champ', s.champ.toFixed(4), 'fin', s.fin.toFixed(4), 'projW', s.projW.toFixed(3), 'seed', s.seed.toFixed(2));
// ---- hand champion: final week-4 means (ros/2 games = mean). P(champ|reach) by phi((ma-mb)/sd*sqrt2)
// ---- Case 2: exact ties (everyone same record & PF) -> tie handling
const d2 = mk({ means: { 1: 110, 2: 110, 3: 110, 4: 110 }, pf: { 1: 0, 2: 0, 3: 0, 4: 0 }, rec: { 1: [1, 1], 2: [1, 1], 3: [1, 1], 4: [1, 1] } });
const r2 = SIM.simulate({ d: d2, proMap: proMap(), sims: 100000 });
console.log('symmetric league (all equal): po per team', r2.standings.map(s => s.po.toFixed(3)).join(' '), ' (hand 0.500 each); champ', r2.standings.map(s => s.champ.toFixed(3)).join(' '), '(hand .25)');
// ---- Case 3: per-team SD from weekly scores (>=6 weeks): regN 8, cur 7, scores for 6 played weeks
const sc = { 1: [100, 140, 90, 150, 95, 145], 2: [120, 121, 119, 120, 121, 119], 3: [100, 100, 100, 100, 100, 100], 4: [60, 160, 60, 160, 60, 160] };
const sdh = a => { const m = a.reduce((x, y) => x + y) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
console.log('hand SD per team (raw):', Object.values(sc).map(a => sdh(a).toFixed(1)).join(' '), ' clamp [15,35]');
const d3 = mk({ means, pf: { 1: 600, 2: 700, 3: 500, 4: 400 }, rec: { 1: [3, 3], 2: [3, 3], 3: [3, 3], 4: [3, 3] }, regN: 8, cur: 7, sdScores: sc });
const r3 = SIM.simulate({ d: d3, proMap: proMap(), sims: 20000 });
console.log('sim sdMin', r3.sdMin, 'sdMax', r3.sdMax, 'avg', r3.sd, 'sdTeams', r3.sdTeams);
// ---- Case 4: determinism / seeded RNG: same inputs twice give same numbers; one score changes by 0.1 -> do odds jump?
const a1 = SIM.simulate({ d, proMap: proMap(), sims: 10000 }), a2 = SIM.simulate({ d, proMap: proMap(), sims: 10000 });
console.log('deterministic:', a1.standings.every((s, i) => s.po === a2.standings[i].po && s.champ === a2.standings[i].champ));
const dB = JSON.parse(JSON.stringify(d)); dB.teams[1].roster.entries[0].playerPoolEntry.player.stats[0].appliedTotal += 0.2; // +0.1/game for team 2
const a3 = SIM.simulate({ d: dB, proMap: proMap(), sims: 10000 });
console.log('team 2 mean +0.1: po', a1.standings[1].po.toFixed(4), '->', a3.standings[1].po.toFixed(4), '(MC noise from reseed; hand shift ~ +0.0008)');
