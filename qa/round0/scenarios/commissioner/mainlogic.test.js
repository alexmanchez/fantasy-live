// Runs main.js functions in plain node with electron mocked and fetch stubbed (no network, no cookies).
// usage: node qa/harness/scenarios/commissioner/mainlogic.test.js
const Module = require('module'), fs = require('fs'), path = require('path');
const noop = () => {};
const electron = { app: { whenReady: () => new Promise(() => {}), on: noop, getPath: () => require('os').tmpdir() }, BrowserWindow: function () {}, ipcMain: { handle: noop }, session: {}, Notification: { isSupported: () => false }, shell: {}, Menu: {} };
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const src = fs.readFileSync(path.resolve(__dirname, '../../../../main.js'), 'utf8') + '\nmodule.exports={seasonSim,breakdown,gameLog,__set:(n,v)=>{eval(n+"=v")}};';
const m = new Module(path.resolve(__dirname, '../../../../main.js')); m.filename = m.id; m.paths = Module._nodeModulePaths(path.dirname(m.filename)); m._compile(src, m.filename);
const M = m.exports;

function league({ nTeams = 12, regN = 14, cur = 12, nPO = 6, tie = false, odd = false }) {
  const teams = [], schedule = [];
  const n = odd ? nTeams - 1 : nTeams;
  for (let i = 1; i <= nTeams; i++) {
    const roster = [];
    const mk = (pos, k, proj) => roster.push({ lineupSlotId: 0, playerPoolEntry: { player: { defaultPositionId: pos, proTeamId: 1 + ((i + k) % 30), stats: [{ seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, appliedTotal: proj * (regN >= cur ? 7 : 1) }] } } });
    mk(1, 0, 18 + i); mk(2, 1, 12 + i / 2); mk(2, 2, 11); mk(3, 3, 13); mk(3, 4, 12); mk(4, 5, 9); mk(16, 6, 8); mk(5, 7, 8); mk(2, 8, 7);
    teams.push({ id: i, name: 'T' + i, location: '', nickname: '', record: { overall: { wins: 6, losses: 5, pointsFor: 1300 + i * 10, pointsAgainst: 1200, gamesBack: 0, streakType: 'WIN', streakLength: 1 } }, roster: { entries: roster } });
  }
  for (let wk = 1; wk <= regN + 3; wk++) for (let j = 1; j + 1 <= n; j += 2) schedule.push({ matchupPeriodId: wk, home: { teamId: j, winProbability: .5 }, away: { teamId: j + 1 } });
  return { settings: { scheduleSettings: { matchupPeriodCount: regN, playoffTeamCount: nPO }, rosterSettings: { lineupSlotCounts: { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1 } } }, status: { currentMatchupPeriod: cur }, scoringPeriodId: cur, teams, schedule };
}
async function run(label, o) {
  const L = league(o);
  globalThis.fetch = async () => ({ ok: true, json: async () => L });
  M.__set('lastH', {}); M.__set('proMap', {});
  const z = await M.seasonSim([]);
  const sum = k => z.standings.reduce((a, r) => a + r[k], 0).toFixed(2);
  console.log(`\n== ${label}: cur=${z.cur} regN=${z.regN} nPO=${z.nPO} bracket=${z.bracket ? 'yes' : 'null'}`);
  console.log('sum po', sum('po'), 'sum bye', sum('bye'), 'sum fin', sum('fin'), 'sum title', sum('champ'), 'weeks', Object.keys(z.weeks).join(','));
  console.log('top row:', JSON.stringify(Object.fromEntries(['w', 'l', 'projW', 'projL', 'po', 'bye', 'fin', 'champ'].map(k => [k, +z.standings[0][k].toFixed(2)]))));
  console.log('seed1 team title:', z.standings.find(r => r.seed < 1.8)?.champ.toFixed(2), ' last row title', z.standings.at(-1).champ.toFixed(3));
  return z;
}
(async () => {
  await run('6-team baseline', {});
  await run('8-team playoffs', { nPO: 8 });
  await run('7-team playoffs', { nPO: 7 });
  await run('4-team playoffs', { nPO: 4 });
  await run('12-team playoffs (all)', { nPO: 12 });
  const z = await run('regular season over (cur 15 > regN 14)', { cur: 15 });
  console.log('projL for team 1 (record 6-5 => w+l=11):', z.standings.map(r => r.w + '-' + r.l + ' proj ' + r.projW.toFixed(1) + '-' + r.projL.toFixed(1)).slice(0, 3).join(' | '));
  const z2 = await run('last reg week (cur 14)', { cur: 14 });
  console.log(z2.standings.slice(0, 2).map(r => r.w + '-' + r.l + ' proj ' + r.projW.toFixed(1) + '-' + r.projL.toFixed(1)).join(' | '));
  await run('odd team count (11 teams, one bye each week)', { nTeams: 11 });
  // breakdown
  const B = (pos, st, ap) => JSON.stringify(M.breakdown(pos, { stats: st, appliedStats: ap }));
  console.log('\nD/ST PA 20 (tier 18-21 not mapped, league pays +1):', B('D/ST', { 120: 20, 127: 300 }, { 130: 2, 131: 0 }));
  console.log('D/ST 2 safeties, 3 sacks, 2 FG-block, PA 3:', B('D/ST', { 120: 3, 127: 250, 98: 2, 99: 3, 97: 2 }, { 90: 4, 98: 4, 99: 3, 97: 4, 130: 1 }));
  console.log('K 3 FG 40-49, 2 FG 0-39, 1 50+:', B('K', { 83: 6, 84: 6, 86: 3, 87: 3 }, { 77: 12, 80: 6, 74: 5, 86: 3 }));
  console.log('K 60+ and 50-59 both:', B('K', { 74: 2, 83: 2, 84: 2 }, { 198: 10, 201: 12 }));
  console.log('K per-yard FG scoring (ids 83 etc unmapped), pts 0.1/yd:', B('K', { 83: 2 }, { 83: 8.4 }));
  console.log('D/ST unmapped id 105 (2pt ret) +2:', B('D/ST', { 120: 10, 127: 350 }, { 91: 3, 105: 2 }));
})().catch(e => { console.log('ERR', e); });

// ---- gameLog ----
setTimeout(() => {
(async () => {
  const stat = (wk, tot, st = {}) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 0, statSplitTypeId: 1, appliedTotal: tot, stats: st });
  const proj = (wk, tot) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 1, statSplitTypeId: 1, appliedTotal: tot });
  const player = { defaultPositionId: 3, proTeamId: 6, stats: [stat(1, 12.3, { 53: 5, 42: 60, 58: 8 }), proj(1, 11), stat(3, 0, {}), proj(3, 10), proj(12, 14)] };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ players: [{ player }] }) });
  M.__set('lastH', {});
  const games = {}; for (let w = 1; w <= 18; w++) if (w !== 8) games[w] = [{ homeProTeamId: 6, awayProTeamId: 19, date: Date.now() }];
  M.__set('proMap', { 6: { ab: 'DAL', games }, 19: { ab: 'NYG', games: {} } });
  let L = await M.gameLog(111);
  console.log('\ngameLog wk1:', JSON.stringify(L.rows[0]), '\n wk3 (inactive/DNP, ESPN returned a 0 stat line):', JSON.stringify(L.rows[2]), '\n wk8:', L.rows[7].opp, 'wk2 (no stat entry, game played in past):', JSON.stringify(L.rows[1]));
  console.log(' season total fallback (no season row) :', L.total, 'avg:', L.avg, 'owned:', L.owned);
  M.__set('proMap', {});
  L = await M.gameLog(112);
  console.log(' proMap empty (schedule fetch failed): opp column =', [...new Set(L.rows.map(r => r.opp))].join(','));
})().catch(e => console.log("ERR2", e)); }, 4000);
