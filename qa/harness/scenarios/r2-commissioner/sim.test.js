'use strict';
// R2 Commissioner: seasonsim.js maths under plain node.  usage: node qa/harness/scenarios/r2-commissioner/sim.test.js
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SIM = require(path.join(ROOT, 'seasonsim.js'));
const f2 = x => (x == null ? '-' : x.toFixed(3));

// proMap: 32 pro teams, all play weeks 1..18 except a bye week
const proMap = {}; for (let t = 1; t <= 34; t++) { proMap[t] = { ab: 'T' + t, games: {} }; for (let w = 1; w <= 18; w++) if (w !== 5 + (t % 8)) proMap[t].games[w] = [{ homeProTeamId: t, awayProTeamId: t % 30 + 1, date: 0 }]; }

// league builder
function mk({ n = 12, regN = 14, cur = 10, nPO = 6, slots, ties = false, roundLen = 1, post = null, rule, strength = i => 20 + i, injured = null, extraPos = null, poWeeks = 3 }) {
  const teams = [], sched = [];
  for (let i = 1; i <= n; i++) {
    const roster = [];
    const add = (pos, k, ros, extra = {}) => roster.push({ lineupSlotId: pos === 5 ? 17 : 20, playerPoolEntry: { player: { id: i * 100 + k, defaultPositionId: pos, proTeamId: 1 + ((i + k) % 30), injuryStatus: 'ACTIVE', stats: [{ seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, appliedTotal: ros * (18 - cur + 1) }], ...extra } } });
    add(1, 0, strength(i)); add(1, 1, 12); add(2, 2, 14); add(2, 3, 11); add(2, 4, 9); add(3, 5, 13); add(3, 6, 12); add(3, 7, 10); add(4, 8, 8); add(5, 9, 7); add(16, 10, 7);
    if (injured && i === injured.team) roster[injured.idx].playerPoolEntry.player.injuryStatus = injured.status;
    // wins so far: team i has about (i/n) of cur-1 wins
    const gp = cur - 1, w = Math.round(gp * i / (n + 1)), t = ties ? 1 : 0;
    teams.push({ id: i, name: 'T' + i, abbrev: 'T' + i, logo: '', record: { overall: { wins: w, losses: gp - w - t, ties: t, pointsFor: 100 * gp + i * 7, pointsAgainst: 90 * gp, gamesBack: 0, streakType: 'WIN', streakLength: 1 } }, roster: { entries: roster }, playoffSeed: post ? i : 0 });
  }
  const pairs = wk => { const out = []; const arr = Array.from({ length: n }, (_, i) => i + 1); const r = arr.slice(1); for (let k = 0; k < (wk % (n - 1)); k++) r.push(r.shift()); const L = [arr[0], ...r]; for (let j = 0; j < Math.floor(n / 2); j++) out.push([L[j], L[n - 1 - j]]); return out; };
  for (let wk = 1; wk <= regN; wk++) for (const [h, a] of pairs(wk)) sched.push({ matchupPeriodId: wk, home: { teamId: h, totalPoints: wk < cur ? 100 + (h * 3 + wk) % 40 : 0, winProbability: .5 }, away: { teamId: a, totalPoints: wk < cur ? 100 + (a * 5 + wk) % 40 : 0 } });
  // playoffs in schedule: real round(s) if post
  if (post) {
    const R = Math.log2(2 ** Math.ceil(Math.log2(nPO)));
    for (let r = 0; r < post.rounds; r++) { const wk = regN + 1 + r; sched.push({ matchupPeriodId: wk, playoffTierType: 'WINNERS_BRACKET', home: { teamId: 3, totalPoints: 120 }, away: { teamId: 6, totalPoints: 110 }, winner: 'HOME' }); sched.push({ matchupPeriodId: wk, playoffTierType: 'WINNERS_BRACKET', home: { teamId: 4, totalPoints: 100 }, away: { teamId: 5, totalPoints: 130 }, winner: 'AWAY' }); }
  }
  const mpsObj = {}; for (let r = 0; r < poWeeks; r++) mpsObj[regN + 1 + r * roundLen] = Array.from({ length: roundLen }, (_, k) => cur + (regN + 1 + r * roundLen - cur) + k);
  return { d: { seasonId: 2026, scoringPeriodId: cur, status: { currentMatchupPeriod: cur, finalScoringPeriod: 18 }, settings: { scheduleSettings: { matchupPeriodCount: regN, playoffTeamCount: nPO, playoffMatchupPeriodLength: roundLen, playoffSeedingRule: rule, matchupPeriods: mpsObj }, rosterSettings: { lineupSlotCounts: slots || { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1, 20: 6 } } }, teams, schedule: sched }, proMap };
}
const run = (o, extra = {}) => { const { d, proMap: pm } = mk(o); return SIM.simulate({ d, liveMs: [], proMap: pm, log: () => {}, ...extra }); };
const sum = (z, k) => z.standings.reduce((a, r) => a + r[k], 0);

console.log('=== 1. playoff sizes 2..12 (12 teams, regN 14, cur 10): sums must be: po=nPO, bye=B-nPO (when nPO not power of 2), fin=2, title=1');
for (let nPO = 1; nPO <= 12; nPO++) {
  const z = run({ nPO });
  const B = nPO >= 2 ? 2 ** Math.ceil(Math.log2(nPO)) : 0;
  console.log(`nPO cfg=${nPO} used=${z.nPO} bracket=${z.bracket ? 'yes' : 'no'}  sum po=${f2(sum(z, 'po'))} bye=${f2(sum(z, 'bye'))} (exp ${B ? B - Math.min(nPO, 12) : 0}) fin=${f2(sum(z, 'fin'))} title=${f2(sum(z, 'champ'))}  rounds=${z.bracket ? z.bracket.rounds.map(r => r.name + '[' + r.games.length + ']').join(' / ') : '-'}  byes=${z.bracket ? z.bracket.byes.length : '-'}`);
}
console.log('nPO=0 in settings (no playoffs):'); { const z = run({ nPO: 0 }); console.log('  nPO used', z.nPO, 'title sum', f2(sum(z, 'champ'))); }
console.log('nPO > teams (14 in a 12-team league):'); { const z = run({ nPO: 14 }); console.log('  nPO used', z.nPO, 'po sum', f2(sum(z, 'po')), 'title sum', f2(sum(z, 'champ'))); }
console.log('small league n=6, nPO=6 / n=4 nPO=4:'); { const z = run({ n: 6, nPO: 6, regN: 10, cur: 6 }); console.log('  n6', z.nPO, 'title', f2(sum(z, 'champ')), 'po', f2(sum(z, 'po'))); const y = run({ n: 4, nPO: 4, regN: 10, cur: 6 }); console.log('  n4', y.nPO, 'title', f2(sum(y, 'champ'))); }

console.log('\n=== 2. odd team count (11 teams): byes each week');
{ const z = run({ n: 11, nPO: 6 }); console.log('  title sum', f2(sum(z, 'champ')), 'projW+projL per team (expect same total games):', z.standings.slice(0, 3).map(r => f2(r.projW + r.projL + r.projT)).join(' '), 'unequal games?', new Set(z.standings.map(r => (r.projW + r.projL + r.projT).toFixed(1))).size > 1); }

console.log('\n=== 3. ties: team record with 1 tie counted; projT in output');
{ const z = run({ ties: true }); const r = z.standings[0]; console.log('  t', r.t, 'projT', f2(r.projT), 'projW+projL+projT', f2(r.projW + r.projL + r.projT), 'regN', z.regN); }

console.log('\n=== 4. multi-week playoff rounds (roundLen 2): weeks, lastWk, poSd scale');
{ const z = run({ nPO: 6, roundLen: 2, regN: 14, cur: 10, poWeeks: 3 }); console.log('  roundLen', z.roundLen, 'lastWk', z.lastWk, 'rounds', z.bracket.rounds.map(r => r.name).join(' | ')); }
{ const z = run({ nPO: 6, roundLen: 1 }); console.log('  roundLen 1: lastWk', z.lastWk, 'rounds', z.bracket.rounds.map(r => r.name).join(' | ')); }
console.log('  no matchupPeriods map (fallback poBase = sp + regN+1-cur):'); { const o = mk({ nPO: 6 }); delete o.d.settings.scheduleSettings.matchupPeriods; const z = SIM.simulate({ d: o.d, liveMs: [], proMap: o.proMap, log: () => {} }); console.log('  ', z.bracket.rounds.map(r => r.name).join(' | ')); }

console.log('\n=== 5. real playoff results after the regular season (cur 15, regN 14, 6-team): known winners fixed');
{ const z = run({ nPO: 6, cur: 15, post: { rounds: 1 } }); const r3 = z.standings.find(r => r.id === 3), r6 = z.standings.find(r => r.id === 6), r5 = z.standings.find(r => r.id === 5), r4 = z.standings.find(r => r.id === 4);
  console.log('  phase', z.phase, 'seed1..6 order:', z.standings.map(r => r.id).join(','), ' (3 beat 6, 5 beat 4)');
  console.log('  champ  t1', f2(z.standings.find(r => r.id === 1).champ), 't3', f2(r3.champ), 't6', f2(r6.champ), 't5', f2(r5.champ), 't4', f2(r4.champ), 'sum', f2(sum(z, 'champ')));
  console.log('  bracket rounds', z.bracket.rounds.map(r => r.name + ':' + r.games.map(g => g.done ? 'done' : 'pred').join(',')).join(' | '));
  console.log('  projW fields for playoff phase', f2(z.standings[0].projW), 'cur', z.cur, 'weeks', Object.keys(z.weeks).length); }
console.log('  playoffs where schedule is not yet loaded (round 1 not in d.schedule, cur 15):'); { const z = run({ nPO: 6, cur: 15 }); console.log('  sum title', f2(sum(z, 'champ')), 'seed ids', z.standings.map(r => r.id).join(',')); }
console.log('  Seed: playoffSeed absent (0) after regular season => falls back to seed0 = id order?'); { const z = run({ nPO: 6, cur: 15, post: null }); console.log('  top seeds by id order?', z.standings.slice(0, 6).map(r => r.id).join(','), ' (expected seeding by record)'); }

console.log('\n=== 6. lineup slots');
const base = run({ nPO: 6 });
const withSlots = s => run({ nPO: 6, slots: s });
const mean = (z) => Object.values(z.weeks)[0] ? Object.values(z.weeks)[0].slice(0, 3).map(f => f1(f.hm)).join(',') : 'n/a';
const f1 = x => x.toFixed(1);
const wm = z => { const wk = Math.min(...Object.keys(z.weeks).map(Number)); const g = z.weeks[wk]; return g.slice(0, 2).map(f => f1(f.hm) + '/' + f1(f.am)).join(' '); };
const pickWk = z => { const ks = Object.keys(z.weeks).map(Number).sort((a, b) => a - b); return z.weeks[ks[ks.length - 1]]; };
const wm2 = z => pickWk(z).slice(0, 2).map(f => f1(f.hm) + '/' + f1(f.am)).join(' ');
console.log('  default           last-week means (team1/team2 of first matchup(s)):', wm2(base));
console.log('  0 K, 0 D/ST      :', wm2(withSlots({ 0: 1, 2: 2, 4: 2, 6: 1, 23: 1 })));
console.log('  superflex (7)    :', wm2(withSlots({ 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1, 7: 1 })));
console.log('  2 QB             :', wm2(withSlots({ 0: 2, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1 })));
console.log('  unsupported IDP slot 10 (warn expected):'); { let warned = null; const o = mk({ nPO: 6, slots: { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1, 10: 2 } }); SIM.simulate({ d: o.d, liveMs: [], proMap: o.proMap, log: m => { warned = m; } }); console.log('   log:', warned); }
console.log('  slotPlan({}) / slotPlan(undefined) fall back to DEFAULT_SLOTS (a league with all slots 0 would never happen).');
console.log('  FLEX priority check: slots {2:1,4:1,23:2} pool RB 20,15,10 WR 18,9:', SIM.lineupSum([{ pos: 2, v: 20 }, { pos: 2, v: 15 }, { pos: 2, v: 10 }, { pos: 3, v: 18 }, { pos: 3, v: 9 }], SIM.slotPlan({ 2: 1, 4: 1, 23: 2 })), '(optimal 20+18+15+10=63)');
console.log('  Greedy trap: slots {3:1 (RB/WR), 5:1 (WR/TE)} pool RB 10, TE 9, WR 8 -> ', SIM.lineupSum([{ pos: 2, v: 10 }, { pos: 4, v: 9 }, { pos: 3, v: 8 }], SIM.slotPlan({ 3: 1, 5: 1 })), '(optimal 19)');

console.log('\n=== 7. injured players: OUT/IR/suspended removed from every future week');
{ const a = run({ nPO: 6 }); const b = run({ nPO: 6, injured: { team: 12, idx: 0, status: 'OUT' } }); const c = run({ nPO: 6, injured: { team: 12, idx: 0, status: 'QUESTIONABLE' } });
  const g = z => pickWk(z).find(f => f.h === 12 || f.a === 12); const mm = z => { const f = g(z); return f.h === 12 ? f.hm : f.am; };
  const g1 = z => { const ks = Object.keys(z.weeks).map(Number).sort((x, y) => x - y); const f = z.weeks[ks[ks.length - 1]].find(f => f.h === 12 || f.a === 12); return f.h === 12 ? f.hm : f.am; };
  console.log('  team12 last-week mean: healthy', f1(g1(a)), ' OUT', f1(g1(b)), ' questionable', f1(g1(c)), '=> a one-week OUT removes the QB1 from all remaining weeks'); }

console.log('\n=== 8. per-team SD and the seeded RNG');
{ const z = run({ nPO: 6, cur: 10 }); console.log('  cur 10 (9 weeks of scores): sd', z.sd, 'min', z.sdMin, 'max', z.sdMax, 'teams with own SD', z.sdTeams); const y = run({ nPO: 6, cur: 4 }); console.log('  cur 4 (3 weeks): sd', y.sd, y.sdMin, y.sdMax, y.sdTeams); }
{ const a = run({ nPO: 6 }), b = run({ nPO: 6 }); console.log('  same inputs twice: identical?', JSON.stringify(a.standings.map(r => [r.po, r.champ])) === JSON.stringify(b.standings.map(r => [r.po, r.champ]))); }
{ const o1 = mk({ nPO: 6 }); const o2 = mk({ nPO: 6 }); o2.d.teams[5].record.overall.pointsFor += 0.4; // tiny PF change (still rounds same)
  const z1 = SIM.simulate({ d: o1.d, liveMs: [], proMap: o1.proMap, log: () => {} }), z2 = SIM.simulate({ d: o2.d, liveMs: [], proMap: o2.proMap, log: () => {} });
  console.log('  PF +0.4 (sub-rounding): identical?', JSON.stringify(z1.standings.map(r => r.champ)) === JSON.stringify(z2.standings.map(r => r.champ)));
  o2.d.teams[5].record.overall.pointsFor += 1; const z3 = SIM.simulate({ d: o2.d, liveMs: [], proMap: o2.proMap, log: () => {} });
  let mx = 0; z1.standings.forEach((r, i) => { const r3 = z3.standings.find(q => q.id === r.id); mx = Math.max(mx, Math.abs(r.po - r3.po), Math.abs(r.champ - r3.champ)); });
  console.log('  PF +1.4 (one point of PF, real effect ~0): max |delta| in po/title across teams =', mx.toFixed(4), '(MC noise at 10k sims is ~0.005)'); }
{ // live matchup jitter: liveMs changes espnProj by 0.1
  const o = mk({ nPO: 6 }); const cur = o.d.status.currentMatchupPeriod; const m = o.d.schedule.find(x => x.matchupPeriodId === cur);
  const mkLive = dp => [{ h: { id: m.home.teamId, espnProj: 110 + dp, varr: 400, act: 40 }, a: { id: m.away.teamId, espnProj: 105, varr: 400, act: 30 } }];
  const a = SIM.simulate({ d: o.d, liveMs: mkLive(0), proMap: o.proMap, log: () => {} }), b = SIM.simulate({ d: o.d, liveMs: mkLive(0.1), proMap: o.proMap, log: () => {} });
  let mx = 0; a.standings.forEach(r => { const q = b.standings.find(x => x.id === r.id); mx = Math.max(mx, Math.abs(r.po - q.po), Math.abs(r.champ - q.champ)); });
  console.log('  live projection moves by 0.1 point: max |delta| po/title =', mx.toFixed(4), '(display rounds to whole %)'); }

console.log('\n=== 9. seedNote: tiebreak disclosure');
for (const rule of [undefined, 'TOTAL_POINTS_SCORED', 'H2H_RECORD', 'H2H_RECORD_THEN_POINTS']) { const z = run({ rule }); console.log('  playoffSeedingRule', String(rule).padEnd(24), 'seedNote =', JSON.stringify(z.seedNote)); }

console.log('\n=== 10. hasSchedule false => degraded stub');
{ const o = mk({}); const z = SIM.simulate({ d: o.d, liveMs: [], proMap: {}, log: () => {} }); console.log('  degraded', z.degraded, 'sims', z.sims, 'bracket', z.bracket, 'standings row has po?', 'po' in z.standings[0]); }

console.log('\n=== 11. liveStandings W-L-T and playoff-week behaviour');
{ const T = { 1: { name: 'A', w: 5, l: 4, t: 1, pf: 900, pa: 800 }, 2: { name: 'B', w: 5, l: 4, t: 0, pf: 950, pa: 800 }, 3: { name: 'C', w: 4, l: 5, t: 1, pf: 800, pa: 800 }, 4: { name: 'D', w: 4, l: 6, t: 0, pf: 700, pa: 800 } };
  const ms = [{ h: { id: 1, live: 100 }, a: { id: 2, live: 100 } }, { h: { id: 3, live: 120 }, a: { id: 4, live: 90 } }];
  const r = SIM.liveStandings(T, ms, { regN: 14, cur: 10 }, {}); console.log('  tie game:', r.rows.map(x => `${x.name} ${x.pw}-${x.pl}-${x.pt}`).join(' | '));
  const bye = SIM.liveStandings(T, [{ h: { id: 1, live: 100 }, a: null }, { h: { id: 3, live: 120 }, a: { id: 4, live: 90 } }], { regN: 14, cur: 10 }, {}); console.log('  team 1 on bye (a null):', bye.rows.map(x => `${x.name} ${x.pw}-${x.pl}-${x.pt}`).join(' | '));
  const po = SIM.liveStandings(T, ms, { regN: 14, cur: 15 }, {}); console.log('  playoff week: off', po.off, 'rows', po.rows.length);
  console.log('  season===null (sim not yet run) during a playoff week => off?', SIM.liveStandings(T, ms, null, null).off, '(widget would show regular-season-style standings and add playoff results as W/L)'); }
