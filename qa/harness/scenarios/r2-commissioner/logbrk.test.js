'use strict';
// R2 Commissioner: game log rows and K / D-ST breakdown under plain node.  usage: node qa/harness/scenarios/r2-commissioner/logbrk.test.js
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SIM = require(path.join(ROOT, 'seasonsim.js'));
const MP = require(path.join(ROOT, 'mktproj.js'));
const J = x => JSON.stringify(x);

// ---------- game log ----------
const proMap = {}; for (let t = 1; t <= 4; t++) { proMap[t] = { ab: 'T' + t, games: {} }; for (let w = 1; w <= 18; w++) if (w !== 6 + t) proMap[t].games[w] = [{ homeProTeamId: w % 2 ? t : (t % 4) + 1, awayProTeamId: w % 2 ? (t % 4) + 1 : t }]; }
const stat = (wk, tot, extra = {}) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 0, statSplitTypeId: 1, appliedTotal: tot, stats: { 53: 5, 42: 60 }, ...extra });
const prj = (wk, tot) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 1, statSplitTypeId: 1, appliedTotal: tot });
const lr = (o) => SIM.logRows({ season: 2026, proId: 1, proMap, sp: 5, ...o });
console.log('== game log, sp=5 (weeks 1-4 past)');
{ const rows = lr({ stats: [stat(1, 12), stat(2, 0, { stats: {} }), stat(4, 8, { proTeamId: 3 }), prj(5, 11), prj(6, 10)] });
  for (const r of rows.slice(0, 9)) console.log(' ', J({ wk: r.wk, opp: r.opp, played: r.played, fpts: r.fpts, proj: r.proj }));
  console.log('  wk3 (past, no stats, team had a game):', rows[2].opp, ' wk 7 (team1 bye):', rows[6].opp, ' wk4 played for team 3 (traded):', rows[3].opp, ' (expected team 3 schedule)'); }
console.log('  proMap empty:', J(lr({ stats: [stat(1, 12)], proMap: {} }).slice(0, 3).map(r => r.opp)), '(expect "–" not BYE)');
console.log('  sp undefined (stCache not loaded):', J(lr({ stats: [stat(1, 12)], sp: undefined }).slice(0, 4).map(r => r.opp)));
console.log('  week > 18 league ends at 17: rows =', lr({ stats: [] }).length, '(always 18 rows)');
console.log('  K row: has K stat fields? keys:', Object.keys(lr({ stats: [stat(1, 12)] })[0]).join(','));

// ---------- breakdown ----------
const scoring = [
  { statId: 89, points: 5 }, { statId: 90, points: 4 }, { statId: 91, points: 3 }, { statId: 92, points: 1 }, { statId: 93, points: 6 }, { statId: 123, points: -1 }, { statId: 124, points: -3 }, { statId: 125, points: -5 }, { statId: 126, points: -7 },
  { statId: 95, points: 2 }, { statId: 96, points: 2 }, { statId: 97, points: 2 }, { statId: 98, points: 2 }, { statId: 99, points: 1 }, { statId: 101, points: 6 }, { statId: 103, points: 6 },
  { statId: 74, points: 5 }, { statId: 77, points: 4 }, { statId: 80, points: 3 }, { statId: 198, points: 5 }, { statId: 201, points: 6 }, { statId: 85, points: -1 }, { statId: 86, points: 1 }, { statId: 88, points: -1 }
];
const B = (pos, st, ap, tot, items = scoring) => { const r = SIM.breakdown(pos, { stats: st, appliedStats: ap, appliedTotal: tot }, items); return r ? r.items.map(i => i.text + ' ' + (i.pts >= 0 ? '+' : '') + (+i.pts.toFixed(2))).join(' | ') + '   [sum ' + (+r.items.reduce((a, i) => a + i.pts, 0).toFixed(2)) + ' vs total ' + tot + ']' : null; };
console.log('\n== breakdown');
console.log('D/ST 2 safeties, 3 sacks, 2 blocked kicks, PA 3 (tier 90 +4):'); console.log('  ', B('D/ST', { 120: 3, 127: 250, 98: 2, 99: 3, 97: 2 }, { 90: 4, 98: 4, 99: 3, 97: 4, 130: 1 }, 16));
console.log('D/ST PA 20 (tier 18-21 not mapped), league pays +1 for it, ESPN total includes it:'); console.log('  ', B('D/ST', { 120: 20, 127: 300 }, { 130: 2, 131: 0, 105: 0, 121: 1 }, 3));
console.log('D/ST unmapped id 105 (2pt ret) +2, 3 sacks:'); console.log('  ', B('D/ST', { 120: 10, 127: 350 }, { 91: 3, 105: 2, 99: 3 }, 8));
console.log('D/ST 2 INT, 2 fumble rec, 1 INT TD, 2 safeties, 1 KR TD, 2 blk kick:'); console.log('  ', B('D/ST', { 120: 0, 127: 150 }, { 89: 5, 95: 4, 96: 4, 103: 6, 98: 4, 101: 6, 97: 4 }, 33));
console.log('K 3 FG 40-49, 2 FG 0-39, 1 50+ (id 74):'); console.log('  ', B('K', { 83: 6, 84: 6, 86: 3, 87: 3, 77: 3, 80: 2, 74: 1 }, { 77: 12, 80: 6, 74: 5, 86: 3 }, 26));
console.log('K one 50-59 and one 60+ (198,201), st[74]=2:'); console.log('  ', B('K', { 74: 2, 83: 2, 84: 2 }, { 198: 5, 201: 6 }, 11));
console.log('K with scoringItems unknown (items=[]), 3 FG 40-49 (st 77=3):'); console.log('  ', B('K', { 77: 3, 83: 3, 84: 3 }, { 77: 12 }, 12, []));
console.log('K per-yard scoring, 2 FG 8.4 pts, id 83 unmapped:'); console.log('  ', B('K', { 83: 2 }, { 83: 8.4 }, 8.4));
console.log('K 2 missed FG, 2 missed PAT, 1 made PAT (negative items):'); console.log('  ', B('K', { 83: 0, 84: 2, 86: 1, 87: 3, 85: 2, 88: 2 }, { 85: -2, 88: -2, 86: 1 }, -3));
console.log('K override points per slot (pointsOverrides {17: 4} on id 77), 2 FGs:'); console.log('  ', B('K', { 77: 2 }, { 77: 8 }, 8, [{ statId: 77, points: 3, pointsOverrides: { 17: 4 } }]));
console.log('plural labels:'); for (const [id, n, lab] of [[98, 2, 'Safeties'], [95, 2, 'INTs'], [96, 2, 'Fum recs'], [97, 2, 'Blocked kicks'], [99, 3, 'Sacks'], [77, 3, 'FG 40-49']]) { const it = (id >= 74 && id <= 88 || id === 198 || id === 201) ? [{ statId: id, points: 4 }] : [{ statId: id, points: 2 }]; const r = SIM.breakdown(id >= 74 && id <= 88 ? 'K' : 'D/ST', { stats: {}, appliedStats: { [id]: it[0].points * n }, appliedTotal: it[0].points * n }, it); console.log('  ', id, n, '->', r.items.map(i => i.text).join('|')); }
console.log('K with FG 0 attempts only, no applied stats => items:', J(SIM.breakdown('K', { stats: { 83: 0, 84: 0 }, appliedStats: {}, appliedTotal: 0 }, scoring)));
console.log('D/ST no appliedTotal field (older payload) => other remainder skipped:', B('D/ST', { 120: 20 }, { 99: 3, 105: 2 }, undefined));
console.log('non K/DST pos => null:', J(SIM.breakdown('WR', { stats: {}, appliedStats: { 1: 1 } }, scoring)));

// ---------- market projections vs league scoring ----------
console.log('\n== market projections: weightsFrom');
const w1 = MP.weightsFrom({ scoringSettings: { scoringItems: [] } });
const w2 = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 0.5 }, { statId: 42, points: 0.1 }, { statId: 4, points: 6 }, { statId: 43, points: 6 }, { statId: 25, points: 6 }, { statId: 24, points: 0.1 }, { statId: 3, points: 0.04 }, { statId: 20, points: -2 }] } });
const w3 = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 0, pointsOverrides: { 2: 1, 4: 1 } }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }] } });
const w0 = MP.weightsFrom(undefined);
console.log('  empty scoringItems =>', J(w1));
console.log('  half-ppr 6pt TD   =>', J(w2));
console.log('  per-position override (rec 0 base, 1 for RB/TE) =>', J(w3));
console.log('  settings undefined =>', J(w0));
console.log('  exports:', Object.keys(MP).join(','));
