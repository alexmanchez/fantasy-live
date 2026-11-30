// Runs main.js functions in plain node with electron mocked and fetch stubbed (no network, no cookies).
// usage: node qa/harness/scenarios/commissioner/mainlogic.test.js
const Module = require('module'), fs = require('fs'), path = require('path');
const noop = () => {};
const electron = { app: { whenReady: () => new Promise(() => {}), on: noop, getPath: () => require('os').tmpdir() }, BrowserWindow: function () {}, ipcMain: { handle: noop }, session: {}, Notification: { isSupported: () => false }, shell: {}, Menu: {} };
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const src = fs.readFileSync('C:/Users/user/FantasyLive-preview/main.js', 'utf8') + '\nmodule.exports={seasonSim,breakdown,gameLog,__set:(n,v)=>{eval(n+"=v")}};';
const m = new Module('C:/Users/user/FantasyLive-preview/main.js'); m.filename = m.id; m.paths = Module._nodeModulePaths(path.dirname(m.filename)); m._compile(src, m.filename);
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

const GM={};for(let w=1;w<=18;w++)GM[w]=[{homeProTeamId:1,awayProTeamId:2,date:Date.now()}];
const PM={};for(let p=1;p<=34;p++)PM[p]={ab:'X'+p,games:GM};
(async()=>{
  const go=async(o,mut,pm=PM)=>{const L=league(o);if(mut)mut(L);globalThis.fetch=async()=>({ok:true,json:async()=>L});M.__set('lastH',{});M.__set('proMap',pm);return await M.seasonSim([]);};
  const pf=z=>z.standings.reduce((a,r)=>a+r.projPF,0).toFixed(0);
  const base=await go({});
  console.log('base projPF top',pf(base),'sd',base.sd);
  let z=await go({cur:16});
  console.log('cur16 projL sample', z.standings.slice(0,2).map(r=>r.w+'-'+r.l+' proj '+r.projW.toFixed(1)+'-'+r.projL.toFixed(1)).join(' | '));
  const noK=await go({},L=>{L.settings.rosterSettings.lineupSlotCounts={0:1,2:2,4:2,6:1,23:1,16:0,17:0};});
  console.log('slots K=0,DST=0: projPF',pf(noK),'vs base',pf(base),'(equal => phantom K/DST starters, 0||1 fallback)');
  const sf=await go({},L=>{L.settings.rosterSettings.lineupSlotCounts={0:1,2:2,4:2,6:1,23:1,7:1,16:1,17:1};});
  console.log('superflex OP slot 7 projPF',pf(sf),'vs base',pf(base));
  const tie=await go({},L=>{for(const t of L.teams)t.record.overall.ties=2;});
  console.log('ties field in standings row:',Object.keys(tie.standings[0]).includes('t'));
  const e=await go({},null,{});
  console.log('proMap {} (schedule fetch failed) projPF',pf(e),'projW spread',e.standings[0].projW.toFixed(2),e.standings[11].projW.toFixed(2));
  process.exit(0);
})();
