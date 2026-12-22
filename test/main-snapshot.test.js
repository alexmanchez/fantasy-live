'use strict';
// Loads main.js under plain node with `electron` mocked and `fetch` stubbed (no network, no real cookies).
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-main-'));
// a user of the app's league (there is no default league since 1.1, CO-04)
fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 1330096, season: 0 }));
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
module.exports = { checkUpdate, ckDirty, espnBad, espnSettle, sweepCaches, sendSnap, FAIL, buildSnapshot, kickAll, loadCfg, resetLeagueData, SRC, faGo: () => LOOPS.fa.go(), faFlush: () => { faView = null; }, lineIdle: () => lineQ, propIdle: () => propQ,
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

// A 4-team league; team 1 is owned by SWID. pts: points per player (index = team id), bye: team 1 has no opponent.
function league({ pts = [0, 5, 6, 7, 8], bye = false } = {}) {
  const player = (tid, i, id, name) => ({ lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: name, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: pts[tid] }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: pts[tid], rosterForCurrentScoringPeriod: { entries: [player(tid, 0, 1000 + tid, `Pat Player${tid}`)] } });
  const teams = [1, 2, 3, 4].map(id => ({ id, name: 'Team ' + id, abbrev: 'T' + id, logo: '', owners: [id === 1 ? SWID : '{OTHER-' + id + '}'], record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90, streakType: 'WIN', streakLength: 1 } } }));
  const status = { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name: 'Test League', scheduleSettings: { playoffTeamCount: 4 }, scoringSettings: { scoringItems: [] } }, teams };
  const schedule = bye ? [{ matchupPeriodId: 5, home: side(1) }, { matchupPeriodId: 5, home: side(2), away: side(3) }] : [{ matchupPeriodId: 5, home: side(1), away: side(2) }, { matchupPeriodId: 5, home: side(3), away: side(4) }];
  return { status, score: { schedule } };
}
// Routes the stubbed fetch. mode.fantasy: object with status/score, or a number (HTTP status), or 'hang'.
const mode = { fantasy: null, nfl: { events: [] }, kalshi: { events: [] }, hang: false, fa: 404, faCalls: [] };
globalThis.fetch = async (url, opt) => {
  if (mode.hang) return new Promise(() => {});
  if (/api\.github\.com/.test(url)) return typeof mode.gh === 'number' ? bad(mode.gh) : mode.gh ? ok(mode.gh) : bad(404);
  if (/site\.api\.espn\.com/.test(url)) return typeof mode.nfl === 'number' ? bad(mode.nfl) : ok(mode.nfl);
  if (/kalshi\.com/.test(url)) { if (typeof mode.kalshi === 'function') { const v = mode.kalshi(url); return v ? ok(v) : bad(404); } return typeof mode.kalshi === 'number' ? bad(mode.kalshi) : ok(mode.kalshi); }
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy;
    if (typeof f === 'number') return bad(f);
    if (!f) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: mode.pro || [] } });
    if (/view=kona_player_info/.test(url)) { mode.faCalls.push(JSON.parse(opt.headers['x-fantasy-filter'])); if (mode.faGate) await mode.faGate; return typeof mode.fa === 'number' ? bad(mode.fa) : ok(mode.fa); }
    if (/scoringPeriodId=/.test(url)) return ok(f.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(f.status);
  }
  return bad(404);
};
// The IPC handlers are registered once here, so every test can run on its own (the app's ready callback; the loops are stopped at once
// and each test drives them itself). Free-agent requests are not paced in tests.
readyCb(); M.stop(); M.faPace(0);
function fresh(fantasy, swid = SWID) { net.reset(); M.hardReset(); mode.hang = false; mode.pro = null; mode.faGate = null; mode.fa = 404; mode.faCalls = []; mode.fantasy = fantasy; mode.nfl = { events: [] }; mode.kalshi = { events: [] }; cookies = swid ? ck(swid) : []; }
const load = async () => { await M.kickAll(); return M.buildSnapshot(); };

test('good load: my team from the SWID, teams, sources, seq, no default team', async () => {
  fresh(league());
  const s = await load();
  assert.strictEqual(s.auth, 'ok'); assert.strictEqual(s.needLogin, false); assert.strictEqual(s.stale, false);
  assert.strictEqual(s.myId, 1); assert.strictEqual(s.needTeam, false); assert.strictEqual(s.bye, false);
  assert.ok(s.me && s.op && s.league.length === 2 && s.teams.length === 4);
  assert.deepStrictEqual(Object.keys(s.teams[0]).sort(), ['abbrev', 'id', 'logo', 'name']);
  assert.deepStrictEqual(Object.keys(s.sources).sort(), ['espn', 'kalshi', 'nfl', 'pm']);
  for (const k in s.sources) assert.deepStrictEqual(Object.keys(s.sources[k]).sort(), ['backoff', 'err', 'lastOk', 'ok']);
  assert.ok(s.sources.espn.ok && s.sources.espn.lastOk);
  assert.ok(!('extra' in s)); assert.strictEqual(s.leagueId, 1330096); assert.ok(s.seasonYear >= 2025);
  const s2 = await M.buildSnapshot(); assert.ok(s2.seq > s.seq);
});

test('ESPN failing after one good load keeps me/op/league and marks the snapshot stale', async () => {
  fresh(league());
  await load();
  mode.fantasy = 500;
  let s = await load();
  // RL-01: one failed run (or a few in a short time) is silent
  assert.ok(s.me && s.op && s.league.length === 2);
  assert.strictEqual(s.stale, false, 'a single failure is not stale'); assert.strictEqual(s.sources.espn.ok, true); assert.strictEqual(s.sources.espn.err, null);
  assert.deepStrictEqual(s.errors, [], 'and shows no banner');
  for (let i = 0; i < 4; i++) s = await load();
  assert.strictEqual(s.stale, false, 'five failed runs within a second are still not a sustained failure');
  // sustained: three or more runs in a row AND 45 s since the first of them
  M.age(); s = await load();
  assert.ok(s.me && s.op && s.league.length === 2 && s.standings.length === 4 && s.teams.length === 4);
  assert.strictEqual(s.stale, true); assert.strictEqual(s.sources.espn.ok, false);
  assert.ok(s.sources.espn.lastOk > 0); assert.ok(/ESPN/.test(s.sources.espn.err) && !/http|lm-api/i.test(s.sources.espn.err));
  assert.strictEqual(s.auth, 'ok');
  assert.deepStrictEqual(s.errors, [s.sources.espn.err], 'the banner carries the reason once the failure is sustained');
  mode.fantasy = league(); const r = await load();
  assert.strictEqual(r.stale, false); assert.strictEqual(r.sources.espn.ok, true);
});

test('401 is notMember, 404 is leagueNotFound, other failure with no data is error', async () => {
  const NEW = '{NEVER-LOADED-THIS-LEAGUE}';
  fresh(401, NEW); let s = await load();
  assert.strictEqual(s.auth, 'notMember'); assert.strictEqual(s.needLogin, false); assert.ok(!s.league); assert.ok(s.errors.length);
  fresh(403, NEW); assert.strictEqual((await load()).auth, 'notMember');
  // CO-11: the same 401 for a league this account has loaded before is an expired sign-in, not "not a member"
  fresh(league()); await load(); fresh(401); s = await load();
  assert.strictEqual(s.auth, 'expired'); assert.ok(s.errors.includes('Your ESPN sign-in has expired'));
  // CO-12: season on auto, no league for the auto season: the previous season is tried before the league is called "not found"
  handlers['cfg:set']({}, { season: 0 }); M.stop();
  fresh(404); s = await load();
  assert.strictEqual(s.auth, 'ok', 'first 404: no error yet, the previous season is being tried'); assert.strictEqual(s.seasonBack, true); assert.strictEqual(s.seasonAuto, true);
  const auto = s.seasonYear + 1;
  s = await load();
  assert.strictEqual(s.auth, 'leagueNotFound'); assert.ok(s.errors.some(e => e.includes(`not found for season ${auto - 1} or ${auto}`)), JSON.stringify(s.errors));
  fresh(league()); s = await load();
  assert.strictEqual(s.auth, 'ok'); assert.strictEqual(s.seasonBack, true, 'last season loads and says so'); assert.ok(s.me);
  handlers['cfg:set']({}, { season: 0 }); M.stop();
  assert.strictEqual((await M.buildSnapshot()).seasonBack, false, 'saving the season again tries the current season');
  // a season picked by hand is not changed behind the user's back
  handlers['cfg:set']({}, { season: 2024 }); M.stop();
  fresh(404); s = await load(); s = await load();
  assert.strictEqual(s.auth, 'leagueNotFound'); assert.strictEqual(s.seasonBack, false); assert.strictEqual(s.seasonYear, 2024); assert.strictEqual(s.seasonAuto, false);
  handlers['cfg:set']({}, { season: 0 }); M.stop();
  fresh(500); assert.strictEqual((await load()).auth, 'ok', 'one failed first load is still loading, not an error');
  M.age(); assert.strictEqual((await load()).auth, 'error');
});

test('no cookies is signedOut and needLogin', async () => {
  fresh(league(), null);
  const s = await load();
  assert.strictEqual(s.auth, 'signedOut'); assert.strictEqual(s.needLogin, true); assert.ok(!s.league);
});

test('SWID that owns no team: needTeam, myId null, league still populated, strip focus works', async () => {
  fresh(league(), '{NOT-A-MEMBER}');
  let s = await load();
  assert.strictEqual(s.needTeam, true); assert.strictEqual(s.myId, null); assert.strictEqual(s.bye, false);
  assert.ok(!s.me && !s.op && !s.alerts && !s.props);
  assert.ok(s.league.length === 2 && s.standings.length === 4 && s.teams.length === 4 && Array.isArray(s.games));
  assert.ok(!s.focusId);
  M.focus(3);
  s = await M.buildSnapshot();
  assert.strictEqual(s.myId, null); assert.strictEqual(s.me.id, 3); assert.strictEqual(s.op.id, 4);
  M.focus(null);
});

test('NFL scoreboard still on last week: its finished games are not this week\'s games', async () => {
  const ev = wk => ({ events: [{ id: '9', date: '2026-10-04T17:00Z', week: { number: wk }, season: { type: 2 }, status: { type: { state: 'post', shortDetail: 'Final', name: 'STATUS_FINAL', description: 'Final' } },
    competitions: [{ competitors: [{ homeAway: 'home', team: { id: '6', abbreviation: 'DAL' }, score: '20' }, { homeAway: 'away', team: { id: '2', abbreviation: 'BUF' }, score: '10' }] }] }] });
  fresh(league()); mode.nfl = ev(5);
  let s = await load();
  assert.strictEqual(s.me.S[0].g.state, 'FINAL'); assert.strictEqual(s.me.S[0].g.gid, '9');
  fresh(league()); mode.nfl = ev(4);
  s = await load();
  assert.notStrictEqual(s.me.S[0].g.state, 'FINAL'); assert.strictEqual(s.me.S[0].g.gid, null);
  assert.deepStrictEqual(s.byGame || {}, {});
});

test('RL-13: a postponed game is not final: its players keep their projection; a cancelled one is final', async () => {
  const ev = (name, desc) => ({ events: [{ id: '9', date: '2026-10-04T17:00Z', week: { number: 5 }, season: { type: 2 }, status: { type: { state: 'post', shortDetail: desc, name, description: desc } },
    competitions: [{ competitors: [{ homeAway: 'home', team: { id: '6', abbreviation: 'DAL' }, score: '0' }, { homeAway: 'away', team: { id: '2', abbreviation: 'BUF' }, score: '0' }] }] }] });
  const L = league(); for (const m of L.score.schedule) for (const sd of [m.home, m.away]) for (const e of sd.rosterForCurrentScoringPeriod.entries) e.playerPoolEntry.player.stats = [{ scoringPeriodId: 5, statSourceId: 1, appliedTotal: 14 }];
  for (const m of L.score.schedule) for (const sd of [m.home, m.away]) sd.totalPointsLive = 0;
  fresh(L); mode.nfl = ev('STATUS_POSTPONED', 'Postponed');
  let s = await load(), p = s.me.S[0];
  assert.strictEqual(p.g.state, 'PRE'); assert.strictEqual(p.g.ppd, true); assert.strictEqual(p.live, 14, 'the projection stays'); assert.strictEqual(p.liveSrc, 'espn');
  fresh(L); mode.nfl = ev('STATUS_CANCELED', 'Canceled');
  s = await load(); p = s.me.S[0];
  assert.strictEqual(p.g.state, 'FINAL'); assert.strictEqual(p.live, 0);
});

test('a team with no opponent is a bye', async () => {
  fresh(league({ bye: true }));
  const s = await load();
  assert.strictEqual(s.myId, 1); assert.strictEqual(s.bye, true); assert.ok(!s.me && !s.op);
  assert.strictEqual(s.league.length, 1);
});

test('feed: nothing on the first load, an unmatched gain waits for its play, flip-flop merges away', async () => {
  fresh(league());
  let s = await load();
  assert.strictEqual(s.feed.length, 0);
  mode.fantasy = league({ pts: [0, 6, 6, 7, 8] }); s = await load();
  assert.strictEqual(s.feed.length, 1);
  assert.ok(s.feed[0].unmatched === true && !s.feed[0].corr, 'no stat correction label while its play may still arrive'); assert.strictEqual(s.feed[0].play, ''); assert.ok(!s.feed[0].td);
  mode.fantasy = league({ pts: [0, 5, 6, 7, 8] }); s = await load();
  assert.strictEqual(s.feed.length, 0, 'the opposite change within 60 s cancels the earlier item');
});

test('cfg:get never returns cookies; cfg:set validates and clamps', async () => {
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 1330096, espn_s2: 'legacy-secret', swid: '{LEGACY}' }));
  readyCb();   // again: the settings file written above is read by the ready callback
  M.stop();
  const get = () => handlers['cfg:get']();
  const set = c => handlers['cfg:set']({}, c);
  const g = get();
  assert.ok(!('espn_s2' in g) && !('swid' in g)); assert.ok(!JSON.stringify(g).includes('secret'));
  assert.strictEqual(set({ refresh: 10 }).refresh, 10);
  assert.strictEqual(set({ refresh: 9999 }).refresh, 60);
  assert.strictEqual(set({ refresh: 0 }).refresh, 1);
  assert.strictEqual(set({ refresh: -5 }).refresh, 1);
  assert.strictEqual(set({ refresh: 'abc' }).refresh, 1);
  const r = set({ leagueId: 'x', teamId: -3, notify: 'yes', espn_s2: 'evil', swid: 'evil', hax: 1, season: 1999 });
  assert.strictEqual(r.leagueId, 1330096); assert.strictEqual(r.teamId, 0); assert.strictEqual(r.notify, true);
  assert.ok(!('espn_s2' in r) && !('swid' in r) && !('hax' in r));
  assert.strictEqual(r.season, 0);
  assert.strictEqual(set({ season: 2024 }).season, 2024);
  assert.strictEqual(set({ season: 0 }).season, 0);
  assert.ok(get().seasonEffective >= 2025);
  assert.strictEqual(set({ leagueId: '4242', teamId: '3' }).leagueId, 4242);
  await new Promise(r => setTimeout(r, 200));
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  assert.strictEqual(saved.season, 0);
  set({ leagueId: 1330096, teamId: 0 });
  M.stop();
});

test('changing the league drops last-good data', async () => {
  fresh(league());
  await load();
  handlers['cfg:set']({}, { leagueId: 777 });
  M.stop();
  mode.hang = true;
  const s = await M.buildSnapshot();
  assert.ok(!s.league && !s.me && !s.feed);
  handlers['cfg:set']({}, { leagueId: 1330096 });
  M.stop();
});

test('Kalshi rejecting forever does not block or blank the rest', async () => {
  fresh(league());
  mode.kalshi = 429;
  let s = await load();
  assert.ok(s.me && s.league.length === 2);
  assert.strictEqual(s.sources.kalshi.ok, true, 'not failing yet'); assert.strictEqual(s.sources.kalshi.backoff, true);
  M.age(); s = await load();
  assert.ok(s.me && s.league.length === 2);
  assert.strictEqual(s.sources.kalshi.ok, false); assert.strictEqual(s.sources.kalshi.backoff, true);
  assert.ok(/Kalshi is limiting requests/.test(s.sources.kalshi.err)); assert.strictEqual(s.sources.espn.ok, true);
});

test('every source hanging does not delay snapshot building', async () => {
  fresh(league());
  mode.hang = true;
  M.kickAll();
  const t = Date.now();
  const s = await M.buildSnapshot();
  const ms = Date.now() - t;
  assert.ok(ms < 3000, `buildSnapshot took ${ms} ms`);   // every request hangs for ever, so any answer proves it did not wait; the bound is loose for CI
  assert.ok(s.sources && s.seq > 0);
});


// ---------- free agents ----------
const faPool = () => ({ players: [
  { status: 'FREEAGENT', onTeamId: 0, player: { id: 501, fullName: 'Free Agent', defaultPositionId: 2, proTeamId: 6, injuryStatus: 'ACTIVE', ownership: { percentOwned: 31.2, percentChange: 4 }, stats: [{ seasonId: 2026, scoringPeriodId: 5, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 9.4, stats: {} }] } },
  { status: 'ONTEAM', onTeamId: 2, player: { id: -16006, fullName: 'Cowboys D/ST', defaultPositionId: 16, proTeamId: 6, stats: [{ seasonId: 2026, scoringPeriodId: 5, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 6.1, stats: { 99: 2.5 } }] } }] });
const FULL_LINEUP = { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 5, 21: 1 };
// holds every free-agent answer back until release() is called, so a test can look at the snapshot while the list is still loading
const gate = () => { let release; mode.faGate = new Promise(r => { release = () => { mode.faGate = null; r(); }; }); return release; };
const kickIn = days => Date.now() + days * 86400000;
const suffixOf = (kick, pair) => { const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: '2-digit', month: 'short', day: '2-digit' }).formatToParts(new Date(kick)).reduce((a, p) => (a[p.type] = p.value, a), {}); return `${et.year}${et.month.toUpperCase()}${et.day}${pair}`; };
const DAL_WSH = kick => [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 6, awayProTeamId: 28 }] } }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 6, awayProTeamId: 28 }] } }];

test('free agents: fetched as soon as the league has loaded (CO-07), in the snapshot with ESPN numbers when no market is open; a page opens and closes over IPC', async () => {
  const L0 = league(); L0.status.settings.rosterSettings = { lineupSlotCounts: FULL_LINEUP };
  fresh(L0); mode.fa = faPool();
  mode.pro = [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: { 5: [{ date: kickIn(1), homeProTeamId: 6, awayProTeamId: 28 }] } }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: {} }];
  const release = gate();
  let s = await load();
  assert.strictEqual(s.fa.loading, true); assert.deepStrictEqual(s.fa.rows, []);
  assert.deepStrictEqual(s.fa.pos, ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']);
  release(); await M.faIdle();   // nobody called the loop: the league's first load started it
  assert.strictEqual(mode.faCalls.length, 6, 'five position groups and every D/ST');
  assert.deepStrictEqual(mode.faCalls[0].players.filterStatus.value, ['FREEAGENT', 'WAIVERS']);
  assert.strictEqual(mode.faCalls[5].players.filterStatus, undefined); assert.deepStrictEqual(mode.faCalls[5].players.filterSlotIds.value, [16]);
  s = await M.buildSnapshot();
  assert.strictEqual(s.fa.loading, false); assert.strictEqual(s.fa.week, 5); assert.strictEqual(s.fa.err, null);
  assert.strictEqual(s.fa.rows.length, 1);
  const r = s.fa.rows[0];
  assert.strictEqual(r.full, 'Free Agent'); assert.strictEqual(r.src, 'espn'); assert.strictEqual(r.best, 9.4); assert.strictEqual(r.status, 'FA'); assert.strictEqual(r.own, 31.2);
  assert.deepStrictEqual(r.up, { d: 9.4, n: '', slot: 'RB', val: 0, empty: true }, 'the league has an RB slot nobody is in');
  assert.strictEqual(s.fa.dst.length, 1); assert.strictEqual(s.fa.dst[0].status, 'T'); assert.strictEqual(s.fa.dst[0].owner, 'T2');
  assert.ok(!JSON.stringify(s.fa).includes('secret-s2'));
  // opening his page (IPC faopen) adds him to the snapshot as a full player; closing it takes him out again
  assert.strictEqual(s.faPlayer, undefined);
  handlers.faopen({}, r.id);
  s = await M.buildSnapshot();
  assert.strictEqual(s.faPlayer.id, r.id); assert.strictEqual(s.faPlayer.full, 'Free Agent'); assert.strictEqual(s.faPlayer.proj, 9.4); assert.strictEqual(s.faPlayer.g.state, 'PRE'); assert.deepStrictEqual(s.faPlayer.fa, { status: 'FA', owner: '' });
  handlers.faopen({}, -16006);
  s = await M.buildSnapshot();
  assert.strictEqual(s.faPlayer.pos, 'D/ST'); assert.strictEqual(s.faPlayer.fa.status, 'T');
  // FT-06: he drops off the list while his page is open: the snapshot says so (the page keeps its last data), it does not go silent
  handlers.faopen({}, r.id);
  mode.fa = { players: faPool().players.slice(1) };
  await M.faGo(); M.faFlush();
  s = await M.buildSnapshot();
  assert.deepStrictEqual(s.faPlayer, { id: r.id, gone: true });
  handlers.faopen({}, null);
  assert.strictEqual((await M.buildSnapshot()).faPlayer, undefined);
  assert.strictEqual(M.faOpenId(), null);
});

test('free agents: a failing list keeps the last good rows, says so on the tab only, and never marks the league stale', async () => {
  fresh(league()); mode.fa = faPool();
  await load(); await M.faIdle();
  mode.fa = 500;
  await M.faGo();
  let s = await M.buildSnapshot();
  assert.strictEqual(s.fa.rows.length, 1); assert.match(s.fa.err, /ESPN returned an error \(500\)/);
  assert.strictEqual(s.stale, false); assert.strictEqual(s.sources.espn.ok, true); assert.deepStrictEqual(s.errors, []);
  // a league or account change forgets the list
  M.hardReset(); mode.fantasy = league();
  const release = gate();
  s = await load();
  assert.strictEqual(s.fa.loading, true); assert.deepStrictEqual(s.fa.rows, []);
  release(); await M.faIdle();
});

test('CO-07: after a league switch the new league\'s list is fetched at once, without waiting for the loop\'s next turn', async () => {
  fresh(league()); mode.fa = faPool();
  await load(); await M.faIdle();
  const n = mode.faCalls.length;
  assert.strictEqual((await M.buildSnapshot()).fa.rows.length, 1);
  handlers['cfg:set']({}, { leagueId: 777 }); M.stop();
  assert.strictEqual((await M.buildSnapshot()).fa, undefined, 'the old league\'s list is gone with the league');
  await M.kickAll(); await M.faIdle();
  assert.ok(mode.faCalls.length > n, 'requested again for the new league');
  const s = await M.buildSnapshot();
  assert.strictEqual(s.fa.loading, false); assert.strictEqual(s.fa.rows.length, 1);
  handlers['cfg:set']({}, { leagueId: 1330096 }); M.stop();
});

test('CO-13: a league without kicker and D/ST slots asks ESPN for neither and lists neither', async () => {
  const L0 = league(); L0.status.settings.rosterSettings = { lineupSlotCounts: { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 0, 17: 0, 20: 6, 21: 1 } };
  fresh(L0); mode.fa = faPool();
  const s0 = await load(); await M.faIdle();
  assert.deepStrictEqual(s0.fa.pos, ['QB', 'RB', 'WR', 'TE']);
  assert.deepStrictEqual(mode.faCalls.map(c => c.players.filterSlotIds.value[0]), [0, 2, 4, 6]);
});

test('free agents: early in the week the D/ST model finds its Kalshi game from the pro schedule and uses the team-total ladder; nothing is asked of Kalshi until the tab is opened (FT-10)', async () => {
  const L = league();
  L.status.settings.scoringSettings.scoringItems = [[89, 5], [90, 4], [91, 3], [92, 1], [123, -1], [124, -3], [125, -5], [99, 1], [95, 2], [96, 2], [103, 6], [104, 6]].map(([statId, points]) => ({ statId, points }));
  fresh(L);
  const kick = kickIn(2), suffix = suffixOf(kick, 'LVKC');
  // the rostered players' team (Dallas) has no game: Chiefs at home to the Raiders is a game only free agents play in
  mode.pro = [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: {} }, { id: 12, abbrev: 'KC', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 12, awayProTeamId: 13 }] } }, { id: 13, abbrev: 'LV', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 12, awayProTeamId: 13 }] } }];
  const pool = faPool(); for (const e of pool.players) e.player.proTeamId = 12;
  pool.players[1].player.stats[0].stats = { 99: 2.5, 95: 0.6, 96: 0.4, 103: 0.05, 104: 0.03, 105: 0.1, 91: 0.2, 92: 0.2, 121: 0.2, 122: 0.2, 123: 0.2 };
  mode.fa = pool;
  const seen = [];
  mode.kalshi = url => {
    seen.push(url.replace(/^.*trade-api\/v2/, ''));
    if (/series_ticker=KXNFLGAME/.test(url)) return { events: [{ event_ticker: 'KXNFLGAME-' + suffix, markets: [] }] };
    if (url.includes('/events/KXNFLTEAMTOTAL-' + suffix)) return { event: { markets: [4, 8, 11, 15, 18, 21, 25, 29, 32, 36].map(n => ({ ticker: `KXNFLTEAMTOTAL-${suffix}-LV${n}`, floor_strike: n - 0.5, yes_bid_dollars: String(Math.max(0.02, 0.97 - n * 0.03)), yes_ask_dollars: String(Math.max(0.04, 0.99 - n * 0.03)), status: 'active' })) } };
    return null;   // no D/ST touchdown market, no spread or total yet
  };
  const perGame = () => seen.filter(u => u.includes('/events/'));
  await load(); await M.faIdle();
  let s = await M.buildSnapshot();
  assert.strictEqual(s.fa.dst[0].src, 'espn', 'nothing read from Kalshi yet: ESPN, labelled as such');
  // the tab has never been opened: builds go on, and no request is made for a game only free agents play in
  for (let i = 0; i < 3; i++) { M.faFlush(); await M.buildSnapshot(); }
  await M.lineIdle(); await M.propIdle();
  assert.deepStrictEqual(perGame(), [], 'cold: no per-game Kalshi request');
  // the renderer says the tab is up (IPC faview): now the game's markets are read
  handlers.faview({});
  s = await M.buildSnapshot();
  await M.lineIdle(); await new Promise(r => setTimeout(r, 50)); await M.lineIdle();
  M.faFlush();
  s = await M.buildSnapshot();
  const d = s.fa.dst[0];
  assert.ok(seen.some(u => u.includes('/events/KXNFLTEAMTOTAL-' + suffix)) && seen.some(u => u.includes('/events/KXNFLDSTTD-' + suffix)));
  assert.strictEqual(d.src, 'model'); assert.strictEqual(d.model.src, 'team total'); assert.strictEqual(d.model.opp, 'LV'); assert.strictEqual(d.model.tdSrc, 'espn');
  assert.ok(d.model.oppPts > 12 && d.model.oppPts < 22, String(d.model.oppPts));
  assert.strictEqual(d.best, d.model.mean); assert.strictEqual(d.vs, 'vs LV');
  assert.strictEqual(d.model.parts, undefined, 'list rows carry the short model'); assert.strictEqual(d.model.ladder, undefined);
  // the full model, with each ladder price's source, travels only with the open page
  handlers.faopen({}, d.id);
  s = await M.buildSnapshot();
  assert.strictEqual(s.faPlayer.model.mean, d.model.mean); assert.ok(s.faPlayer.model.parts.length >= 4 && s.faPlayer.model.tiers.length);
  assert.deepStrictEqual(Object.keys(s.faPlayer.model.ladder[0]), ['x', 'p', 'src', 'wide']); assert.strictEqual(s.faPlayer.model.ladder[0].src, 'mid');
  handlers.faopen({}, null);
  // the tab was left long ago: the view goes cold again and stops asking
  await M.propIdle(); await M.lineIdle();
  M.faWarmUp(false); const n = perGame().length;
  for (let i = 0; i < 3; i++) { M.faFlush(); await M.buildSnapshot(); }
  await M.lineIdle(); await M.propIdle();
  assert.strictEqual(perGame().length, n, 'cold again: nothing more requested');
  assert.strictEqual((await M.buildSnapshot()).fa.dst[0].src, 'model', 'a recent cached price is still used');
});

// A league where every team starts one WR (slot 4) of the Cowboys, with ESPN projected stats, and Kalshi lists the same receiving ladders
// for my starter and for a free agent.
function propLeague() {
  const ITEMS = [{ statId: 42, points: 0.1 }, { statId: 53, points: 1 }, { statId: 43, points: 6 }];
  const wr = (id, name, proj, o = {}) => ({ id, fullName: name, defaultPositionId: 3, proTeamId: 6, injuryStatus: o.inj || 'ACTIVE', ownership: { percentOwned: 5 }, stats: [{ seasonId: 2026, scoringPeriodId: 5, statSourceId: 1, statSplitTypeId: 1, appliedTotal: proj, stats: { 42: proj * 6, 53: proj * 0.4 }, appliedStats: { 42: proj * 0.6, 53: proj * 0.4 } }] });
  const side = tid => ({ teamId: tid, totalPointsLive: 0, rosterForCurrentScoringPeriod: { entries: [{ lineupSlotId: 4, playerPoolEntry: { appliedStatTotal: 0, player: wr(1000 + tid, 'Pat Player' + tid, 10) } }] } });
  const L = league();
  L.status.settings.scoringSettings.scoringItems = ITEMS; L.status.settings.rosterSettings = { lineupSlotCounts: { 4: 1, 20: 5 } };
  L.score.schedule = [{ matchupPeriodId: 5, home: side(1), away: side(2) }, { matchupPeriodId: 5, home: side(3), away: side(4) }];
  return { L, wr };
}
const propKalshi = (suffix, names, seen = []) => url => {
  seen.push(url.replace(/^.*trade-api\/v2/, ''));
  if (/series_ticker=KXNFLGAME/.test(url)) return { events: [{ event_ticker: 'KXNFLGAME-' + suffix, markets: [] }] };
  const lad = (name, seg, ser, pts) => pts.map(([t, p]) => ({ ticker: `${ser}-${suffix}-${seg}-${t}`, yes_sub_title: `${name}: ${t}+`, floor_strike: t - 0.5, yes_bid_dollars: (p - 0.02).toFixed(4), yes_ask_dollars: (p + 0.02).toFixed(4), last_price_dollars: p.toFixed(4), status: 'active' }));
  const YD = [[40, 0.9], [60, 0.78], [80, 0.6], [100, 0.42], [120, 0.25], [150, 0.1]], RC = [[4, 0.85], [5, 0.7], [6, 0.52], [7, 0.33], [8, 0.18]];
  const mm = /events\/([A-Z]+)-/.exec(url), ser = mm && mm[1];
  if (ser === 'KXNFLRECYDS' || ser === 'KXNFLREC') return { event: { markets: names.flatMap(([name, seg]) => lad(name, seg, ser, ser === 'KXNFLREC' ? RC : YD)) } };
  return null;
};
const settleProps = async () => { for (let i = 0; i < 3; i++) { await M.propIdle(); await M.lineIdle(); await new Promise(r => setTimeout(r, 20)); } };

test('FT-02: "vs your starter" values MY starter the same way whichever matchup is on screen', async () => {
  const { L, wr } = propLeague();
  fresh(L);
  const kick = kickIn(2), suffix = suffixOf(kick, 'WASDAL');
  mode.pro = DAL_WSH(kick);
  mode.fa = { players: [{ status: 'FREEAGENT', onTeamId: 0, player: wr(2001, 'Free Agent', 10) }] };
  mode.kalshi = propKalshi(suffix, [['Pat Player1', 'DALPPLAYER1'], ['Free Agent', 'DALFAGENT']]);
  await load(); await M.faIdle();
  handlers.faview({});
  await M.buildSnapshot(); await settleProps(); M.faFlush();
  let s = await M.buildSnapshot(); await settleProps(); M.faFlush();
  s = await M.buildSnapshot();
  assert.strictEqual(s.focusId, 1);
  const mine = s.me.S[0].mkt.mean, row = s.fa.rows[0];
  assert.ok(mine > 12, 'my starter has a market projection well above ESPN\'s 10: ' + mine);
  assert.strictEqual(row.src, 'market'); assert.strictEqual(row.best, mine, 'same ladders, same number');
  assert.deepStrictEqual(row.up, { d: 0, n: 'P. Player1', slot: 'WR', val: mine });
  // another matchup on screen: the roster objects of my team carry no market projection now, the comparison must not change
  M.focus(3); M.faFlush();
  s = await M.buildSnapshot();
  assert.strictEqual(s.focusId, 3); assert.strictEqual(s.me.id, 3);
  assert.deepStrictEqual(s.fa.rows[0].up, { d: 0, n: 'P. Player1', slot: 'WR', val: mine });
  M.focus(null);
});

test('SH-06: early in the week a rostered player gets his Kalshi props from the pro schedule too, and no box score from last week\'s game', async () => {
  const { L } = propLeague();
  fresh(L);
  const kick = kickIn(3), suffix = suffixOf(kick, 'WASDAL');
  mode.pro = DAL_WSH(kick);
  // the scoreboard still shows last week's finished Dallas game
  mode.nfl = { week: { number: 4 }, season: { type: 2 }, events: [{ id: '77', date: new Date(Date.now() - 2 * 86400000).toISOString(), week: { number: 4 }, season: { type: 2 }, status: { type: { state: 'post', shortDetail: 'Final', name: 'STATUS_FINAL', description: 'Final' } },
    competitions: [{ competitors: [{ homeAway: 'home', team: { id: '6', abbreviation: 'DAL' }, score: '20' }, { homeAway: 'away', team: { id: '19', abbreviation: 'NYG' }, score: '17' }] }] }] };
  const seen = [];
  mode.kalshi = propKalshi(suffix, [['Pat Player1', 'DALPPLAYER1']], seen);
  let s = await load();
  assert.strictEqual(s.me.S[0].g.state, 'PRE'); assert.strictEqual(s.me.S[0].g.gid, null, 'his game is known from the pro schedule only');
  await settleProps();
  s = await M.buildSnapshot();
  assert.ok(seen.some(u => u.includes('/events/KXNFLRECYDS-' + suffix)), 'props asked for the upcoming game');
  assert.ok(!seen.some(u => u.includes('summary')));
  const items = s.propsById[1001];
  assert.deepStrictEqual(items.map(i => i.label).sort(), ['Catches', 'Rec yds']);
  assert.ok(s.me.S[0].mkt && s.me.S[0].mkt.mean > 12, 'and a market projection');
  assert.strictEqual(s.me.S[0].box, undefined);
});

test('BR-02 / NF-03: lineup alerts cross IPC as data, never as HTML; a flex slot of any kind is covered', async () => {
  const NAME = 'Pat <img src=x onerror=alert(1)>';
  const L = league(), kick = kickIn(1);
  const pe = (slot, id, name, pos, proj, inj) => ({ lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: name, defaultPositionId: pos, proTeamId: 6, injuryStatus: inj || 'ACTIVE', stats: [{ scoringPeriodId: 5, statSourceId: 1, appliedTotal: proj }] } } });
  // my lineup: a WR who is out, an RB/WR flex (slot 3) with a weak RB, a questionable TE; a much better WR on the bench
  L.score.schedule[0].home.rosterForCurrentScoringPeriod.entries = [pe(4, 1, NAME, 3, 9, 'OUT'), pe(3, 2, 'Rob Back', 2, 4), pe(6, 3, 'Tim End', 4, 7, 'QUESTIONABLE'), pe(20, 4, 'Ben Bench', 3, 11)];
  fresh(L); mode.pro = DAL_WSH(kick);
  const s = await load();
  assert.ok(Array.isArray(s.alerts) && s.alerts.length === 3, JSON.stringify(s.alerts));
  assert.deepStrictEqual(s.alerts[0], { lvl: 'red', kind: 'out', n: 'P. <img src=x onerror=alert(1)>', slot: 'WR' });
  assert.deepStrictEqual(s.alerts[1], { lvl: 'warn', kind: 'swap', id: 4, overId: 1, n: 'B. Bench', pts: 11, over: 'P. <img src=x onerror=alert(1)>', overPts: 0, slot: 'WR', d: 11 });
  assert.deepStrictEqual(s.alerts[2], { lvl: 'warn', kind: 'inj', n: 'T. End', inj: 'QUESTIONABLE' });
  for (const a of s.alerts) assert.strictEqual(a.html, undefined);
  // the RB/WR slot (id 3) was missing from the table the swap advice used: with the out WR fixed, the bench WR goes to that slot
  L.score.schedule[0].home.rosterForCurrentScoringPeriod.entries[0] = pe(4, 1, 'Wes Wide', 3, 14);
  mode.fantasy = L;
  const s2 = await load();
  const sw = s2.alerts.find(a => a.kind === 'swap');
  assert.deepStrictEqual([sw.n, sw.pts, sw.over, sw.overPts, sw.d], ['B. Bench', 11, 'R. Back', 4, 7]);
});

test('MC-04: an empty starting slot is in the lineup data and a red lineup alert, with the bench player who may fill it', async () => {
  const L = league(), kick = kickIn(1);
  const pe = (slot, id, name, pos, proj) => ({ lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: name, defaultPositionId: pos, proTeamId: 6, injuryStatus: 'ACTIVE', stats: [{ scoringPeriodId: 5, statSourceId: 1, appliedTotal: proj }] } } });
  L.status.settings.rosterSettings = { lineupSlotCounts: { 0: 1, 4: 2, 6: 1, 20: 3, 21: 1 } };
  // two WR slots, one filled; the bench has a TE (cannot play WR) and a WR (can)
  L.score.schedule[0].home.rosterForCurrentScoringPeriod.entries = [pe(0, 1, 'Quin Back', 1, 18), pe(4, 2, 'Wes Wide', 3, 14), pe(6, 3, 'Tim End', 4, 9), pe(20, 4, 'Ty Bench', 4, 12), pe(20, 5, 'Will Bench', 3, 8)];
  fresh(L); mode.pro = DAL_WSH(kick);
  const s = await load();
  assert.deepStrictEqual(s.me.empty, [{ slot: 4, slotName: 'WR' }]);
  assert.deepStrictEqual(s.op.empty.map(e => e.slotName).sort(), ['TE', 'WR', 'WR'], 'the other side: its one player sits in the QB slot of the test league');
  assert.deepStrictEqual(s.alerts.filter(a => a.kind === 'empty'), [{ lvl: 'red', kind: 'empty', slot: 'WR', n: 'W. Bench', id: 5, pts: 8 }]);
  // nobody on the bench may fill it: the alert still names the slot
  L.score.schedule[0].home.rosterForCurrentScoringPeriod.entries.pop(); mode.fantasy = L;
  const s2 = await load();
  assert.deepStrictEqual(s2.alerts.filter(a => a.kind === 'empty'), [{ lvl: 'red', kind: 'empty', slot: 'WR' }]);
  // a full lineup: none
  L.score.schedule[0].home.rosterForCurrentScoringPeriod.entries.push(pe(4, 6, 'Wade Wide', 3, 11)); mode.fantasy = L;
  const s3 = await load();
  assert.deepStrictEqual(s3.me.empty, []); assert.ok(!s3.alerts.some(a => a.kind === 'empty'));
});

// ---------- package C: reliability ----------
test('RL-01: a failed league-meta request while scores keep refreshing is not stale; it only counts once it is sustained', async () => {
  fresh(league()); await load();
  const good = mode.fantasy;
  mode.fantasy = { status: { messages: ['maintenance'] }, score: good.score };   // meta fails (no teams), the scoreboard still answers
  await M.kickAll(); await M.kickAll();
  let s = await M.buildSnapshot();
  assert.strictEqual(s.stale, false); assert.strictEqual(s.sources.espn.ok, true); assert.deepStrictEqual(s.errors, []);
  assert.ok(Date.now() - s.sources.espn.lastOk < 2000, 'lastOk follows the scoreboard that is still answering');
  M.age(); s = await load();
  assert.strictEqual(s.stale, true, 'a league payload that stays bad is not hidden by a good scoreboard'); assert.strictEqual(s.sources.espn.err, 'ESPN returned incomplete data');
  mode.fantasy = good; s = await load();
  assert.strictEqual(s.stale, false); assert.strictEqual(s.sources.espn.ok, true);
});

test('RL-04: a failed connection is described by what is known, never as "No internet connection" while the system is online', () => {
  const e = code => ({ net: true, code });
  assert.strictEqual(M.plain('nfl', e('UND_ERR_CONNECT_TIMEOUT')), 'ESPN scores did not answer');
  assert.strictEqual(M.plain('espn', e('ENOTFOUND')), 'ESPN could not be found (DNS lookup failed)');
  assert.strictEqual(M.plain('kalshi', e('ECONNRESET')), 'The connection to Kalshi was dropped');
  assert.strictEqual(M.plain('kalshi', e('ECONNREFUSED')), 'Kalshi refused the connection');
  assert.strictEqual(M.plain('pm', e('UNKNOWN')), 'Could not connect to Polymarket');
  assert.strictEqual(M.plain('espn', { unreadable: true }), 'ESPN sent data that could not be read');
  assert.strictEqual(M.plain('nfl', { status: 403 }), 'ESPN scores blocked the request (403)');
  for (const n of ['espn', 'nfl', 'kalshi', 'pm']) assert.ok(!/internet/i.test(M.plain(n, e('ECONNRESET'))));
  sysOnline = false;
  try { assert.strictEqual(M.plain('espn', e('ENOTFOUND')), 'No internet connection', 'only when the system itself says it is offline'); } finally { sysOnline = true; }
});

test('RL-12: the cookie jar is read once, not on every build or loop run; a cookie change reads it again', async () => {
  fresh(league()); await load();
  const n = ckReads;
  for (let i = 0; i < 5; i++) await load();
  assert.strictEqual(ckReads, n, 'no further reads');
  assert.strictEqual(typeof ckChanged, 'function', 'the app listens for cookie changes');
  jar = ck('{NOT-A-MEMBER}');   // behind the app's back, then the event Electron would send
  assert.strictEqual((await load()).myId, 1, 'still the cached account');
  ckChanged({}, { name: 'SWID' }, 'explicit', false);
  await load(); const s = await load();   // the first build notices the new account and forgets the old league
  assert.strictEqual(ckReads, n + 1); assert.strictEqual(s.myId, null, 'the new account is picked up');
  ckChanged({}, { name: 'some_ad_cookie' }, 'explicit', false); await load();
  assert.strictEqual(ckReads, n + 1, 'other cookies do not matter');
});

test('BR2-07: a null or broken line in a history file is skipped', () => {
  const key = 'test-null-line';
  fs.mkdirSync(path.dirname(M.histPath(key)), { recursive: true });
  fs.writeFileSync(M.histPath(key), '{"t":1,"wp":0.5,"me":1,"op":2}\nnull\n7\n"x"\n{broken\n{"wp":0.4}\n{"t":2,"wp":0.6,"me":3,"op":2}\n');
  assert.deepStrictEqual(M.readHist(key).map(p => p.t), [1, 2]);
});

test('RL-11: caches are bounded (games off the scoreboard, idle market entries, opened players)', async () => {
  fresh(league());
  mode.nfl = { events: [] };
  const C = M.caches();
  C.boxCache.g1 = { t: Date.now(), v: {} }; C.driveCache.g1 = {}; C.playRing.g1 = [];
  C.propCache.old = { t: 1, tried: Date.now() - 7 * 3600000, v: [] }; C.propCache.cur = { t: 1, tried: Date.now(), v: [] };
  for (let i = 0; i < 400; i++) C.bioCache[i] = { t: Date.now() - i, v: {} };
  C.logCache.p = { t: Date.now() - 3600000, v: {} };
  M.sweepCaches();
  assert.ok(C.boxCache.g1, 'no scoreboard yet: nothing is known to be gone');
  C.setNfl([{ id: 'g2', state: 'pre' }]);
  M.sweepCaches();
  assert.ok(!C.boxCache.g1 && !C.driveCache.g1 && !C.playRing.g1, 'a game that left the scoreboard is dropped');
  assert.ok(!C.propCache.old && C.propCache.cur, 'idle market entries go, used ones stay');
  assert.strictEqual(Object.keys(C.bioCache).length, 300); assert.ok(C.bioCache[0] && !C.bioCache[399], 'the newest are kept');
  assert.ok(!C.logCache.p);
  C.setNfl(null); for (const k in C.bioCache) delete C.bioCache[k]; delete C.propCache.cur;
});

test('RL-09: when the fantasy week rolls over the free-agent list is fetched again at once', async () => {
  fresh(league()); mode.fa = faPool();
  await load(); await M.faIdle();
  const n = mode.faCalls.length;
  await M.kickAll(); assert.strictEqual(mode.faCalls.length, n, 'same week: nothing to do');
  mode.fantasy = { ...mode.fantasy, status: { ...mode.fantasy.status, scoringPeriodId: 6 } };
  await M.kickAll(); await M.faIdle();
  assert.ok(mode.faCalls.length > n, 'the list for the new week was requested');
});

test('RL-04 / CO-16: a newer GitHub release reaches the snapshot and cfg:get; a failed check changes nothing and is silent', async () => {
  fresh(league());
  const v = handlers['cfg:get']().version;
  assert.strictEqual(v, require('../package.json').version, 'Settings can show the app version');
  mode.gh = { tag_name: 'v99.0.0', html_url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v99.0.0' };
  await M.checkUpdate();
  let s = await load();
  assert.deepStrictEqual(s.update, { v: '99.0.0', url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v99.0.0' });
  assert.deepStrictEqual(handlers['cfg:get']().update, s.update);
  mode.gh = 503; await M.checkUpdate(); s = await load();
  assert.strictEqual(s.update.v, '99.0.0', 'a failed check keeps the last answer');
  assert.ok(!s.errors.length && !('github' in s.sources), 'and never reaches the banner or the source dots');
  net.reset(); mode.gh = { tag_name: 'v' + v }; await M.checkUpdate(); s = await load();   // (after the 503 net.js pauses GitHub for a while)
  assert.ok(!('update' in s), 'the same version: no notice');
  mode.gh = null;
});
