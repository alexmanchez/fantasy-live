'use strict';
// Loads ../../main.js under plain node with electron mocked and fetch stubbed (same technique as test/main-r2.test.js, written independently).
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const net = require(path.join(root, 'net'));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-r3-'));
const st = { cookies: [] }; const handlers = {}; const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { st.ready = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: () => Promise.resolve(st.cookies), on: noop }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(root, 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { buildSnapshot, kickAll, loadCfg, saveCfg, resetLeagueData, LOOPS, propsForGame, propsCached, propCache, feed, feedChange, ringAdd, ringUpdate, matchPlay, tdRole, playRing,
  getCfg: () => ({ ...cfg }), hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null }); curSwid = null; feedPrimed = true; feedWeek = null; feed.length = 0; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports; Module.prototype.require = orig; st.ready(); M.stop();
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = (status, ra) => ({ ok: false, status, headers: { get: h => (h === 'retry-after' ? ra : null) }, json: async () => ({}) });
const mode = { fantasy: null, kalshi: { events: [] }, nfl: { events: [] } };
globalThis.fetch = async url => {
  if (/site\.api\.espn\.com/.test(url)) return ok(mode.nfl);
  if (/kalshi\.com/.test(url)) return typeof mode.kalshi === 'function' ? mode.kalshi(url) : ok(mode.kalshi);
  if (/lm-api-reads/.test(url)) {   // mocked: no real ESPN Fantasy call is ever made
    const f = mode.fantasy, lid = (/leagues\/(\d+)/.exec(url) || [])[1], L = f && (f[lid] || f.default || f);
    if (!L) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: [] } });
    if (/scoringPeriodId=/.test(url)) return ok(L.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(L.status);
  }
  return bad(404);
};
function league({ owners, pts = 5 }) {
  const player = (tid, id) => ({ lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: 'Pat P' + id, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: pts }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: pts, rosterForCurrentScoringPeriod: { entries: [player(tid, 1000 + tid)] } });
  const teams = owners.map((o, i) => ({ id: i + 1, name: 'Team ' + (i + 1), abbrev: 'T' + (i + 1), logo: '', owners: o, record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90 } } }));
  const schedule = []; for (let i = 1; i + 1 <= teams.length; i += 2) schedule.push({ matchupPeriodId: 5, home: side(i), away: side(i + 1) });
  return { status: { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name: 'L', scheduleSettings: { playoffTeamCount: 4 }, scoringSettings: { scoringItems: [] } }, teams }, score: { schedule } };
}
const ck = swid => [{ name: 'espn_s2', value: 'secret-s2', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const api = {
  M, net, mode, handlers, userData, ok, bad, league, ck, st,
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  fresh(f, swid) { net.reset(); M.hardReset(); mode.fantasy = f; mode.kalshi = { events: [] }; st.cookies = swid ? ck(swid) : []; },
  async load() { await M.kickAll(); return M.buildSnapshot(); },
  async as(f, swid) { api.fresh(f, swid); await M.buildSnapshot(); },
  set: c => handlers['cfg:set']({}, c), get: () => handlers['cfg:get'](),
  cfgFile: () => path.join(userData, 'config.json')
};
module.exports = api;
