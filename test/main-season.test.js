'use strict';
// Season over and playoff weeks through the real main.js (AL-01, TB-03, DC-07): electron mocked, fetch stubbed, synthetic
// "Team A".."Team F" league. The loader is the one in main-snapshot.test.js.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-main-'));
fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 1330096, season: 0 }));   // there is no default league (CO-04): the tests pick one
let readyCb = null; const handlers = {};
// The app reads the cookie jar once and again only after a cookie change (RL-12): assigning `cookies` here counts as that change.
let jar = [], ckReads = 0, ckChanged = null, sysOnline = true;
Object.defineProperty(globalThis, 'cookies', { configurable: true, get: () => jar, set: v => { jar = v; try { M.ckDirty(); } catch {} } });
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: async () => { ckReads++; return cookies; }, on: (ev, f) => { if (ev === 'changed') ckChanged = f; } }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }, net: { isOnline: () => sysOnline }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { ckDirty, espnBad, espnSettle, sweepCaches, sendSnap, FAIL, buildSnapshot, kickAll, loadCfg, resetLeagueData, SRC, faGo: () => LOOPS.fa.go(), faFlush: () => { faView = null; }, lineIdle: () => lineQ, propIdle: () => propQ,
  focus: v => { focusTid = v; }, plain, readHist, histPath,
  // makes every current run of failures look sustained (old enough, enough runs): the next failing run then marks its source as failing
  age: (ms = 120000) => { for (const o of [...Object.values(SRC), ...Object.values(espnBad)]) if (o.failAt) { o.failAt -= ms; o.fails += 3; } },
  caches: () => ({ boxCache, driveCache, playRing, propCache, bioCache, logCache, setNfl: v => { nflC = v && { t: Date.now(), v }; } }),
  faIdle: () => LOOPS.fa.p, faPace: v => { faPace = v; }, faWarmUp: (on = true) => { faSeen = on ? Date.now() : 0; faView = null; }, faOpenId: () => faOpenId,
  // a loop left busy by an earlier test (a hung request waiting out its timeout) is abandoned, so the next test does not wait for it
  hardReset: () => { for (const k in LOOPS) { const L = LOOPS[k]; clearTimeout(L.timer); L.busy = false; L.rerun = false; L.id++; } faSeen = 0; resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }); kalUse = 0; kalFails = 0; ckDirty(); curSwid = null; feedPrimed = true; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports;
Module.prototype.require = orig;

const ck = swid => [{ name: 'espn_s2', value: 'secret-s2', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const SWID = '{AAAA-1111}';
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = status => ({ ok: false, status, headers: { get: () => null }, json: async () => ({}) });

// Routes the stubbed fetch. mode.fantasy: object with status/score, or a number (HTTP status), or 'hang'.
const mode = { scoreUrls: [], fantasy: null, nfl: { events: [] }, kalshi: { events: [] }, hang: false, fa: 404, faCalls: [] };
globalThis.fetch = async (url, opt) => {
  if (mode.hang) return new Promise(() => {});
  if (/site\.api\.espn\.com/.test(url)) return typeof mode.nfl === 'number' ? bad(mode.nfl) : ok(mode.nfl);
  if (/kalshi\.com/.test(url)) { if (typeof mode.kalshi === 'function') { const v = mode.kalshi(url); return v ? ok(v) : bad(404); } return typeof mode.kalshi === 'number' ? bad(mode.kalshi) : ok(mode.kalshi); }
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy;
    if (typeof f === 'number') return bad(f);
    if (!f) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: mode.pro || [] } });
    if (/view=kona_player_info/.test(url)) { mode.faCalls.push(JSON.parse(opt.headers['x-fantasy-filter'])); if (mode.faGate) await mode.faGate; return typeof mode.fa === 'number' ? bad(mode.fa) : ok(mode.fa); }
    if (/scoringPeriodId=/.test(url)) { mode.scoreUrls.push(url); return ok(f.score); }
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(f.status);
  }
  return bad(404);
};
// The IPC handlers are registered once here, so every test can run on its own (the app's ready callback; the loops are stopped at once
// and each test drives them itself). Free-agent requests are not paced in tests.
readyCb(); M.stop(); M.faPace(0);
function fresh(fantasy, swid = SWID) { net.reset(); M.hardReset(); mode.hang = false; mode.pro = null; mode.faGate = null; mode.fa = 404; mode.faCalls = []; mode.scoreUrls = []; mode.fantasy = fantasy; mode.nfl = { events: [] }; mode.kalshi = { events: [] }; cookies = swid ? ck(swid) : []; }
const load = async () => { await M.kickAll(); return M.buildSnapshot(); };
const kickIn = days => Date.now() + days * 86400000;

const P = (slot, id, pos, { pts, proj = 10, sp }) => ({ lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: 'Pat Player' + id, defaultPositionId: pos, proTeamId: 6,
  stats: [...(pts != null ? [{ scoringPeriodId: sp, statSourceId: 0, appliedTotal: pts }] : []), { scoringPeriodId: sp, statSourceId: 1, appliedTotal: proj }] } } });
// Six teams, 14 regular-season weeks. games: [[home, away, tier, ptsHome, ptsAway]] of matchup period mp, played in NFL week `wk`
// (stats on that week). status: ESPN's scoring period, current matchup period and final scoring period.
function league({ sp, mp, wk = sp, fin, nPO = 4, games }) {
  const teams = [1, 2, 3, 4, 5, 6].map(id => ({ id, name: 'Team ' + 'ABCDEF'[id - 1], abbrev: 'T' + id, logo: '', owners: [id === 1 ? SWID : '{OTHER-' + id + '}'], playoffSeed: id,
    record: { overall: { wins: 10 - id, losses: 4 + id, ties: 0, pointsFor: 1500 - id, pointsAgainst: 1400, streakType: 'WIN', streakLength: 1 } } }));
  const ents = (tid, pts) => [P(0, tid * 100 + 1, 1, { sp: wk, pts: pts == null ? null : pts * 0.6, proj: 18 }), P(2, tid * 100 + 2, 2, { sp: wk, pts: pts == null ? null : pts * 0.4, proj: 12 })];
  const side = (tid, pts) => ({ teamId: tid, ...(pts != null ? { totalPoints: pts } : {}), rosterForCurrentScoringPeriod: { entries: ents(tid, pts) } });
  const schedule = games.map(([h, a, tier, hp, ap]) => ({ matchupPeriodId: mp, playoffTierType: tier, home: side(h, hp), away: side(a, ap) }));
  const status = { scoringPeriodId: sp, seasonId: 2026, status: { currentMatchupPeriod: mp, ...(fin ? { finalScoringPeriod: fin } : {}) },
    settings: { name: 'Test League', scheduleSettings: { matchupPeriodCount: 14, playoffTeamCount: nPO }, rosterSettings: { lineupSlotCounts: { 0: 1, 2: 1, 20: 1 } }, scoringSettings: { scoringItems: [] } }, teams };
  return { status, score: { schedule } };
}
const pro = (wk, daysAgo) => [6, 28].map(id => ({ id, abbrev: id === 6 ? 'DAL' : 'WSH', proGamesByScoringPeriod: { [wk]: [{ date: kickIn(-daysAgo), homeProTeamId: 6, awayProTeamId: 28 }], [wk + 1]: [{ date: kickIn(-daysAgo + 7), homeProTeamId: 6, awayProTeamId: 28 }] } }));

test('AL-01: past the league\'s last week the last matchup shows its real final score, never 0.0 to 0.0, and the season is over', async () => {
  // ESPN's scoring period is 17 (NFL week 17, the whole off-season after it), the league's final is week 16
  fresh(league({ sp: 17, mp: 16, wk: 16, fin: 16, games: [[1, 2, 'WINNERS_BRACKET', 120, 110], [3, 4, 'WINNERS_CONSOLATION_LADDER', 90, 95], [5, 6, 'LOSERS_CONSOLATION_LADDER', 80, 70]] }));
  mode.pro = pro(16, 3);
  const s = await load();
  assert.ok(mode.scoreUrls.length && mode.scoreUrls.every(u => /scoringPeriodId=16&/.test(u)), 'the matchup is asked for the league\'s final week');
  assert.strictEqual(s.week, 16); assert.strictEqual(s.matchupPeriod, 16);
  assert.strictEqual(s.seasonOver, true);
  assert.strictEqual(s.round, 'Championship');
  assert.ok(Math.abs(s.me.act - 120) < 1e-9 && Math.abs(s.op.act - 110) < 1e-9, `real final score, got ${s.me.act} to ${s.op.act}`);
  assert.ok(s.me.S.every(p => p.g.state === 'FINAL' && p.act > 0), 'every starter final with his points');
  assert.strictEqual(s.bye, false);
  // the last week itself, before ESPN moves on: not over yet, same game
  fresh(league({ sp: 16, mp: 16, fin: 16, games: [[1, 2, 'WINNERS_BRACKET', 120, 110]] })); mode.pro = pro(16, 3);
  const s2 = await load();
  assert.strictEqual(s2.seasonOver, false); assert.strictEqual(s2.week, 16); assert.strictEqual(s2.round, 'Championship');
});

test('TB-03 / DC-07: a playoff week names its round on the matchup (quarterfinal, consolation); the regular season names none', async () => {
  const g = [[4, 5, 'WINNERS_BRACKET'], [3, 6, 'WINNERS_BRACKET']];
  fresh(league({ sp: 15, mp: 15, nPO: 6, games: [[1, 2, 'NONE'], ...g] })); mode.pro = pro(15, 0);
  let s = await load();
  assert.strictEqual(s.round, 'Consolation', 'tier NONE in a playoff week whose other games are in ESPN\'s winners bracket');
  assert.strictEqual(s.standingsOff, true);
  M.focus(4); s = await M.buildSnapshot();
  assert.strictEqual(s.round, 'Quarterfinal');
  M.focus(null);
  fresh(league({ sp: 12, mp: 12, nPO: 6, games: [[1, 2, 'NONE'], [3, 4, 'NONE'], [5, 6, 'NONE']] })); mode.pro = pro(12, 0);
  s = await load();
  assert.strictEqual(s.round, null); assert.strictEqual(s.seasonOver, false);
});
