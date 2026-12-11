'use strict';
// Loads main.js under plain node with `electron` mocked and `fetch` stubbed (no network, no real cookies).
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-main-'));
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
module.exports = { ckDirty, espnBad, espnSettle, sweepCaches, sendSnap, FAIL, buildSnapshot, kickAll, loadCfg, resetLeagueData, SRC, faGo: () => LOOPS.fa.go(), faFlush: () => { faView = null; }, lineIdle: () => lineQ,
  focus: v => { focusTid = v; }, plain, readHist, histPath,
  // makes every current run of failures look sustained (old enough, enough runs): the next failing run then marks its source as failing
  age: (ms = 120000) => { for (const o of [...Object.values(SRC), ...Object.values(espnBad)]) if (o.failAt) { o.failAt -= ms; o.fails += 3; } },
  caches: () => ({ boxCache, driveCache, playRing, propCache, bioCache, logCache, setNfl: v => { nflC = v && { t: Date.now(), v }; } }),
  faIdle: () => LOOPS.fa.p,
  hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }); kalUse = 0; kalFails = 0; ckDirty(); curSwid = null; feedPrimed = true; },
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
  if (/site\.api\.espn\.com/.test(url)) return typeof mode.nfl === 'number' ? bad(mode.nfl) : ok(mode.nfl);
  if (/kalshi\.com/.test(url)) { if (typeof mode.kalshi === 'function') { const v = mode.kalshi(url); return v ? ok(v) : bad(404); } return typeof mode.kalshi === 'number' ? bad(mode.kalshi) : ok(mode.kalshi); }
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy;
    if (typeof f === 'number') return bad(f);
    if (!f) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: mode.pro || [] } });
    if (/view=kona_player_info/.test(url)) { mode.faCalls.push(JSON.parse(opt.headers['x-fantasy-filter'])); return typeof mode.fa === 'number' ? bad(mode.fa) : ok(mode.fa); }
    if (/scoringPeriodId=/.test(url)) return ok(f.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(f.status);
  }
  return bad(404);
};
function fresh(fantasy, swid = SWID) { net.reset(); M.hardReset(); mode.hang = false; mode.pro = null; mode.fantasy = fantasy; mode.nfl = { events: [] }; mode.kalshi = { events: [] }; cookies = swid ? ck(swid) : []; }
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
  fresh(401); let s = await load();
  assert.strictEqual(s.auth, 'notMember'); assert.strictEqual(s.needLogin, false); assert.ok(!s.league); assert.ok(s.errors.length);
  fresh(403); assert.strictEqual((await load()).auth, 'notMember');
  fresh(404); s = await load();
  assert.strictEqual(s.auth, 'leagueNotFound'); assert.ok(s.errors.some(e => /not found/.test(e)));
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

test('a team with no opponent is a bye', async () => {
  fresh(league({ bye: true }));
  const s = await load();
  assert.strictEqual(s.myId, 1); assert.strictEqual(s.bye, true); assert.ok(!s.me && !s.op);
  assert.strictEqual(s.league.length, 1);
});

test('feed: nothing on the first load, unmatched change is a correction, flip-flop merges away', async () => {
  fresh(league());
  let s = await load();
  assert.strictEqual(s.feed.length, 0);
  mode.fantasy = league({ pts: [0, 6, 6, 7, 8] }); s = await load();
  assert.strictEqual(s.feed.length, 1);
  assert.strictEqual(s.feed[0].corr, true); assert.strictEqual(s.feed[0].play, ''); assert.ok(!s.feed[0].td);
  mode.fantasy = league({ pts: [0, 5, 6, 7, 8] }); s = await load();
  assert.strictEqual(s.feed.length, 0, 'the opposite change within 60 s cancels the earlier item');
});

test('cfg:get never returns cookies; cfg:set validates and clamps', async () => {
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 1330096, espn_s2: 'legacy-secret', swid: '{LEGACY}' }));
  readyCb();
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

test('free agents: loaded by their own loop, in the snapshot with ESPN numbers when no market is open', async () => {
  const L0 = league(); L0.status.settings.rosterSettings = { lineupSlotCounts: { 0: 1, 2: 1, 20: 5, 21: 1 } };
  fresh(L0); mode.fa = faPool(); mode.faCalls = [];
  mode.pro = [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: { 5: [{ date: Date.now() + 86400000, homeProTeamId: 6, awayProTeamId: 28 }] } }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: {} }];
  let s = await load();
  assert.strictEqual(s.fa.loading, true); assert.deepStrictEqual(s.fa.rows, []);
  await M.faGo();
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
  handlers.faopen({}, null);
  assert.strictEqual((await M.buildSnapshot()).faPlayer, undefined);
});

test('free agents: a failing list keeps the last good rows, says so on the tab only, and never marks the league stale', async () => {
  fresh(league()); mode.fa = faPool();
  await load(); await M.faGo();
  mode.fa = 500;
  await M.faGo();
  let s = await M.buildSnapshot();
  assert.strictEqual(s.fa.rows.length, 1); assert.match(s.fa.err, /ESPN returned an error \(500\)/);
  assert.strictEqual(s.stale, false); assert.strictEqual(s.sources.espn.ok, true); assert.deepStrictEqual(s.errors, []);
  // a league or account change forgets the list
  M.hardReset(); mode.fantasy = league();
  s = await load();
  assert.strictEqual(s.fa.loading, true); assert.deepStrictEqual(s.fa.rows, []);
});

test('free agents: early in the week the D/ST model finds its Kalshi game from the pro schedule and uses the team-total ladder', async () => {
  const L = league();
  L.status.settings.scoringSettings.scoringItems = [[89, 5], [90, 4], [91, 3], [92, 1], [123, -1], [124, -3], [125, -5], [99, 1], [95, 2], [96, 2], [103, 6], [104, 6]].map(([statId, points]) => ({ statId, points }));
  fresh(L);
  const kick = Date.now() + 2 * 86400000;
  const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: '2-digit', month: 'short', day: '2-digit' }).formatToParts(new Date(kick)).reduce((a, p) => (a[p.type] = p.value, a), {});
  const suffix = `${et.year}${et.month.toUpperCase()}${et.day}WASDAL`;
  mode.pro = [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 6, awayProTeamId: 28 }] } }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: { 5: [{ date: kick, homeProTeamId: 6, awayProTeamId: 28 }] } }];
  const pool = faPool();
  pool.players[1].player.stats[0].stats = { 99: 2.5, 95: 0.6, 96: 0.4, 103: 0.05, 104: 0.03, 105: 0.1, 91: 0.2, 92: 0.2, 121: 0.2, 122: 0.2, 123: 0.2 };
  mode.fa = pool;
  const seen = [];
  mode.kalshi = url => {
    seen.push(url.replace(/^.*trade-api\/v2/, ''));
    if (/series_ticker=KXNFLGAME/.test(url)) return { events: [{ event_ticker: 'KXNFLGAME-' + suffix, markets: [] }] };
    if (url.includes('/events/KXNFLTEAMTOTAL-' + suffix)) return { event: { markets: [4, 8, 11, 15, 18, 21, 25, 29, 32, 36].map(n => ({ ticker: `KXNFLTEAMTOTAL-${suffix}-WAS${n}`, floor_strike: n - 0.5, yes_bid_dollars: String(Math.max(0.02, 0.97 - n * 0.03)), yes_ask_dollars: String(Math.max(0.04, 0.99 - n * 0.03)), status: 'active' })) } };
    return null;   // no D/ST touchdown market, no spread or total yet
  };
  await load(); await M.faGo();
  let s = await M.buildSnapshot();
  assert.strictEqual(s.fa.dst[0].src, 'espn', 'nothing read from Kalshi yet: ESPN, labelled as such');
  await M.lineIdle(); await new Promise(r => setTimeout(r, 50)); await M.lineIdle();
  M.faFlush();
  s = await M.buildSnapshot();
  const d = s.fa.dst[0];
  assert.ok(seen.some(u => u.includes('/events/KXNFLTEAMTOTAL-' + suffix)) && seen.some(u => u.includes('/events/KXNFLDSTTD-' + suffix)));
  assert.strictEqual(d.src, 'model'); assert.strictEqual(d.model.src, 'team total'); assert.strictEqual(d.model.opp, 'WSH'); assert.strictEqual(d.model.tdSrc, 'espn');
  assert.ok(d.model.oppPts > 12 && d.model.oppPts < 22, String(d.model.oppPts));
  assert.strictEqual(d.best, d.model.mean); assert.strictEqual(d.vs, 'vs WSH');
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
  await load(); await M.faGo();
  const n = mode.faCalls.length;
  await M.kickAll(); assert.strictEqual(mode.faCalls.length, n, 'same week: nothing to do');
  mode.fantasy = { ...mode.fantasy, status: { ...mode.fantasy.status, scoringPeriodId: 6 } };
  await M.kickAll(); await M.faIdle();
  assert.ok(mode.faCalls.length > n, 'the list for the new week was requested');
});
