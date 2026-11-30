'use strict';
// R2 Commissioner: who is "me"? Loads main.js under node (electron mocked, fetch stubbed). usage: node qa/harness/scenarios/r2-commissioner/identity.test.js
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const net = require(path.join(ROOT, 'net'));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-r2c-'));
let cookies = [], readyCb = null; const handlers = {};
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: async () => cookies, on: noop }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(ROOT, 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { buildSnapshot, kickAll, SRC, autoSeason, getCfg: () => ({ ...cfg }),
  focus: v => { focusTid = v; }, hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null }); curSwid = null; feedPrimed = true; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports; Module.prototype.require = orig;
const ck = swid => [{ name: 'espn_s2', value: 'x', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = status => ({ ok: false, status, headers: { get: () => null }, json: async () => ({}) });
function league({ owners, nTeams }) {
  nTeams = nTeams || owners.length;
  const player = (tid, id) => ({ lineupSlotId: 0, playerPoolEntry: { player: { id, fullName: 'Pat P' + id, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: 5 }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: 5, rosterForCurrentScoringPeriod: { entries: [player(tid, 1000 + tid)] } });
  const teams = Array.from({ length: nTeams }, (_, i) => i + 1).map(id => ({ id, name: 'Team ' + id, abbrev: 'T' + id, logo: '', owners: owners[id - 1] || [], record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90 } } }));
  const sch = []; for (let i = 1; i + 1 <= nTeams; i += 2) sch.push({ matchupPeriodId: 5, home: side(i), away: side(i + 1) });
  return { status: { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name: 'L', scheduleSettings: { playoffTeamCount: 4 }, scoringSettings: { scoringItems: [] } }, teams }, score: { schedule: sch } };
}
const mode = { fantasy: null };
globalThis.fetch = async url => {
  if (/site\.api\.espn\.com|kalshi\.com/.test(url)) return ok({ events: [] });
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy; if (typeof f === 'number') return bad(f); if (!f) return bad(404);
    const lid = (/leagues\/(\d+)/.exec(url) || [])[1]; const L = f[lid] || f.default; if (typeof L === 'number') return bad(L); if (!L) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: [] } }); if (/scoringPeriodId=/.test(url)) return ok(L.score); return ok(L.status);
  }
  return bad(404);
};
const load = async () => { await M.kickAll(); return M.buildSnapshot(); };
const set = c => handlers['cfg:set']({}, c);
const show = (label, s) => console.log(label.padEnd(66), 'myId=' + s.myId, 'needTeam=' + s.needTeam, 'auth=' + s.auth, 'bye=' + s.bye, 'meName=' + (s.me ? s.me.name : '-'), 'focus=' + s.focusId);
const A = '{AAAA}', B = '{BBBB}';
(async () => {
  readyCb(); M.stop();
  const reset = (f, swid) => { net.reset(); M.hardReset(); mode.fantasy = f; cookies = swid ? ck(swid) : []; };
  const L100 = league({ owners: [[A], [B], ['{C}'], ['{D}']] });
  const L200 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}'], [A], ['{v}']] });
  const L300 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}']] });
  const F = { 100: L100, 200: L200, 300: L300, default: L100 };

  console.log('--- 1. SWID only (cfg.teamId 0)');
  set({ leagueId: 100, teamId: 0 }); reset(F, A); show('A in league 100', await load());

  console.log('--- 2. teamId left over from previous league, league changed with only {leagueId} (welcome-panel Save)');
  set({ leagueId: 100, teamId: 3 }); reset(F, A); show('league 100, cfg.teamId=3 picked earlier', await load());
  set({ leagueId: 200 }); show('after cfg:set {leagueId:200}', await load());
  console.log('   expected myId=5 (A owns 5 in league 200) or null. cfg.teamId now', M.getCfg().teamId);

  console.log('--- 3. signed-in account owns nothing in the new league');
  set({ leagueId: 100, teamId: 3 }); reset(F, B); await load();
  set({ leagueId: 300 }); show('B in league 300 (owns none), leftover teamId 3', await load());

  console.log('--- 4. account switch on the same machine (A -> B), cfg.teamId picked by A');
  set({ leagueId: 100, teamId: 1 }); reset(F, A); show('A, teamId=1', await load());
  cookies = ck(B); show('B signs in (first snapshot, cache just reset)', await load()); show('B signs in (second snapshot)', await load());

  console.log('--- 5. configured team that does not exist');
  set({ leagueId: 100, teamId: 9 }); reset(F, A); show('teamId=9 (not in league), SWID owner A', await load());
  reset(F, '{NOBODY}'); show('teamId=9, SWID owns nothing', await load());

  console.log('--- 6. co-owner / two teams owned by same account');
  set({ leagueId: 100, teamId: 0 });
  const LCO = league({ owners: [[A], ['{o}'], [A, B], ['{p}']] });
  reset({ default: LCO }, A); show('A owns teams 1 and 3', await load());
  reset({ default: LCO }, B); show('B co-owns team 3 only', await load());
  reset({ default: LCO }, '%7Baaaa%7D'); show('SWID url-encoded lowercase', await load());

  console.log('--- 7. cfg:set validation (what comes back)');
  for (const c of [{ teamId: 77 }, { teamId: 'abc' }, { teamId: 1.5 }, { leagueId: 1e20 }, { leagueId: '12abc' }, { season: 2017 }, { season: 2099 }, { season: '2025' }]) { const r = set(c); console.log(JSON.stringify(c).padEnd(24), '->', JSON.stringify({ leagueId: r.leagueId, season: r.season, teamId: r.teamId })); }
  set({ leagueId: 100, teamId: 0, season: 0 });

  console.log('--- 8. season auto-detect by date');
  const RD = Date;
  for (const iso of ['2026-12-31T12:00:00', '2027-01-01T12:00:00', '2027-01-20T12:00:00', '2027-02-14T12:00:00', '2027-05-31T12:00:00', '2027-06-01T12:00:00', '2027-08-15T12:00:00', '2027-09-09T12:00:00']) {
    global.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(iso); } static now() { return new RD(iso).getTime(); } };
    console.log(iso.slice(0, 10), '-> season', M.autoSeason()); global.Date = RD;
  }
  console.log('--- 9. 404 for the new season (ESPN not yet rolled over)');
  set({ leagueId: 100 }); reset({ default: 404 }, A); const s9 = await load(); console.log('auth', s9.auth, 'errors', JSON.stringify(s9.errors), 'seasonYear', s9.seasonYear, 'sources.espn.err', s9.sources.espn.err);
  console.log('--- 10. 403 in one league, change to a good one');
  reset({ 100: 403, 200: L200, default: L200 }, A); let s10 = await load(); console.log('league100 403 ->', s10.auth, JSON.stringify(s10.errors));
  set({ leagueId: 200, teamId: 0 }); s10 = await load(); console.log('after leagueId=200 ->', s10.auth, 'myId', s10.myId);
  console.log('--- 11. bye team: viewing another matchup, then Back (focus = myId)');
  const LB = league({ owners: [[A], ['{o}'], ['{p}'], ['{q}'], ['{r}']] }); // 5 teams: team 5 has no pairing
  set({ leagueId: 100, teamId: 5 }); reset({ default: LB }, A); show('team 5 on bye (cfg.teamId=5)', await load());
  handlers.focus({}, 3); let sb = await load(); show('focus team 3 (viewing other)', sb);
  handlers.focus({}, 5); sb = await load(); show('Back: focus = my bye team', sb); console.log('   snap.bye', sb.bye, 'me present', !!sb.me, 'league games', (sb.league || []).length);
  handlers.focus({}, 0);
  console.log('--- 12. focus a team id that does not exist / a team with no game');
  handlers.focus({}, 99); sb = await load(); show('focus 99', sb);
  process.exit(0);
})().catch(e => { console.log('ERR', e); process.exit(1); });
