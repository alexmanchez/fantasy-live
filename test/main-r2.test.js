'use strict';
// Round 2 main-process fixes: team identity, feed matching, last-good market caches, Kalshi host fallback, ESPN shape checks,
// watchdogs and config durability. Loads main.js under plain node with `electron` mocked and `fetch` stubbed (no network, no real cookies).
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-r2-'));
let readyCb = null, cookieHang = false; const handlers = {}, sent = [];
const wcOn = {};   // the main window's webContents listeners, by event
// The app reads the cookie jar once and again only after a cookie change (RL-12): assigning `cookies` here counts as that change.
let jar = [], ckReads = 0, ckChanged = null;
Object.defineProperty(globalThis, 'cookies', { configurable: true, get: () => jar, set: v => { jar = v; try { M.ckDirty(); } catch {} } });
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: (ev, f) => { wcOn[ev] = f; }, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: () => { ckReads++; return cookieHang ? new Promise(() => {}) : Promise.resolve(cookies); }, on: (ev, f) => { if (ev === 'changed') ckChanged = f; } }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { cfgIdle: () => cfgIO, ckDirty, espnBad, espnSettle, sweepCaches, sendSnap, FAIL, buildSnapshot, kickAll, loadCfg, saveCfg, resetLeagueData, SRC, WD, mkLoop, tick, LOOPS, loadKalshi, propsForGame, propsCached, propCache, pmFor, pmCache, pmPropsCached, pmPropCache,
  tickReal: () => realTick(), feed, feedChange, feedSettle, ringAdd, ringUpdate, matchPlay, tdRole, playRing, ringSeen, ud, pickTeam,
  getCfg: () => ({ ...cfg }), mhSize: () => Object.keys(mhCache).length, marketHistory, state: () => ({ busy }), setWin: w => { win = w; }, hook: fn => { buildSnapshot = fn; }, unhook: () => { buildSnapshot = realBuild; },
  focus: v => { focusTid = v; }, nflHostSet: i => { nflHost = i; }, T_KAL, KAL_BUDGET_MS,
  // makes every current run of failures look sustained (old enough, enough runs): the next failing run then marks its source as failing
  age: (ms = 120000) => { for (const o of [...Object.values(SRC), ...Object.values(espnBad)]) if (o.failAt) { o.failAt -= ms; o.fails += 3; } },
  heartbeatDue: () => { sentAt -= HEARTBEAT_MS; },
  hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }); kalUse = 0; kalFails = 0; ckDirty(); curSwid = null; feedPrimed = true; feedWeek = null; feed.length = 0; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };
const realBuild = buildSnapshot, realTick = tick;`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports;
Module.prototype.require = orig;
readyCb();
M.stop();

const ck = swid => [{ name: 'espn_s2', value: 'secret-s2', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = (status, ra) => ({ ok: false, status, headers: { get: h => (h === 'retry-after' ? ra : null) }, json: async () => ({}) });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const A = '{AAAA-1111}', B = '{BBBB-2222}';

// A league with one pairing per two teams; owners[i] lists the SWIDs of team i+1.
function league({ owners, pts = 5 }) {
  const player = (tid, id) => ({ lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: 'Pat P' + id, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: pts }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: pts, rosterForCurrentScoringPeriod: { entries: [player(tid, 1000 + tid)] } });
  const teams = owners.map((o, i) => ({ id: i + 1, name: 'Team ' + (i + 1), abbrev: 'T' + (i + 1), logo: '', owners: o, record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90 } } }));
  const schedule = []; for (let i = 1; i + 1 <= teams.length; i += 2) schedule.push({ matchupPeriodId: 5, home: side(i), away: side(i + 1) });
  return { status: { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name: 'L', scheduleSettings: { playoffTeamCount: 4 }, scoringSettings: { scoringItems: [] } }, teams }, score: { schedule } };
}
const mode = { fantasy: null, kalshi: { events: [] }, nfl: { events: [] } };
globalThis.fetch = async url => {
  if (/site\.api\.espn\.com/.test(url)) return ok(mode.nfl);
  if (/kalshi\.com/.test(url)) return typeof mode.kalshi === 'function' ? mode.kalshi(url) : ok(mode.kalshi);
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy, lid = (/leagues\/(\d+)/.exec(url) || [])[1], L = f && (f[lid] || f.default || f);
    if (typeof L === 'number') return bad(L);
    if (!L) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: [] } });
    if (/scoringPeriodId=/.test(url)) return typeof L.score === 'function' ? L.score() : ok(L.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return typeof L.status === 'function' ? L.status() : ok(L.status);
  }
  return bad(404);
};
const fresh = (f, swid) => { net.reset(); M.hardReset(); mode.fantasy = f; mode.kalshi = { events: [] }; cookies = swid ? ck(swid) : []; cookieHang = false; };
const load = async () => { await M.kickAll(); return M.buildSnapshot(); };
// fresh() plus one snapshot so the app has seen this account's cookies (a pick is stored against the account signed in at that moment)
const as = async (f, swid) => { fresh(f, swid); await M.buildSnapshot(); };
const set = c => handlers['cfg:set']({}, c);
const get = () => handlers['cfg:get']();
const L100 = league({ owners: [[A], [B], ['{C}'], ['{D}']] });
const L200 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}'], [A], ['{v}']] });
const L300 = league({ owners: [['{x}'], ['{y}'], ['{z}'], ['{w}']] });
const F = { 100: L100, 200: L200, 300: L300, default: L100 };
const stubFetch = globalThis.fetch, restoreFetch = () => { globalThis.fetch = stubFetch; };

// ---------- CM2-01: team identity ----------
test('identity: the signed-in account\'s team, and no default', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  let s = await load(); assert.strictEqual(s.myId, 1); assert.strictEqual(s.needTeam, false);
  fresh(F, '{NOBODY}'); s = await load(); assert.strictEqual(s.myId, null); assert.strictEqual(s.needTeam, true);
  fresh(F, '%7Baaaa-1111%7D'); s = await load(); assert.strictEqual(s.myId, 1, 'url-encoded, lower-case SWID');
});

test('identity: an explicit pick is honoured only for the same league, season and account', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  assert.strictEqual(set({ leagueId: 100, teamId: 3 }).teamId, 3, 'cfg:get returns the pick');
  let s = await load(); assert.strictEqual(s.myId, 3, 'the pick beats the SWID owner');
  assert.deepStrictEqual(M.getCfg().pick, { leagueId: 100, season: M.getCfg().season, swid: (s => require('crypto').createHash('sha256').update(s).digest('hex').slice(0, 16))('{aaaa-1111}'), teamId: 3 });
  // CM2-01 case 2: the league changes with only {leagueId} (the welcome-panel Save): the old pick is never "yours"
  assert.strictEqual(set({ leagueId: 200 }).teamId, 0);
  s = await load(); assert.strictEqual(s.myId, 5, 'A owns team 5 in league 200');
  // back to league 100: the pick is valid again
  set({ leagueId: 100 }); s = await load(); assert.strictEqual(s.myId, 3);
  // CM2-01 case 3: an account that owns nothing in the new league gets needTeam, not the leftover team
  set({ leagueId: 300 }); s = await load(); assert.strictEqual(s.myId, null); assert.strictEqual(s.needTeam, true);
  set({ leagueId: 100, teamId: 0 });
});

test('identity: another account signing in, or a signed-out app, never shows the old pick', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  set({ teamId: 1 }); let s = await load(); assert.strictEqual(s.myId, 1);
  cookies = ck(B); await load(); s = await load(); assert.strictEqual(s.myId, 2, 'B owns team 2: A\'s pick of team 1 is ignored');
  assert.strictEqual(get().teamId, 0, 'cfg:get shows no pick for B');
  cookies = []; s = await M.buildSnapshot(); assert.strictEqual(s.auth, 'signedOut'); assert.strictEqual(s.myId, undefined);
  assert.strictEqual(get().teamId, 0);
  cookies = ck(A); await load(); s = await load(); assert.strictEqual(s.myId, 1);
  set({ teamId: 0 });
});

test('identity: a pick for a team that is not in the league is ignored; {teamId:0} clears it', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  set({ teamId: 9 }); let s = await load(); assert.strictEqual(s.myId, 1, 'team 9 does not exist: fall back to the SWID owner');
  await as(F, '{NOBODY}'); set({ teamId: 9 }); s = await load(); assert.strictEqual(s.myId, null);
  set({ teamId: 2 }); s = await load(); assert.strictEqual(s.myId, 2);
  assert.strictEqual(set({ teamId: 0 }).teamId, 0); assert.ok(!M.getCfg().pick);
  s = await load(); assert.strictEqual(s.myId, null, 'detect from my login: this account owns nothing');
});

test('identity: a pick made for one season is not valid in another', async () => {
  set({ leagueId: 100, teamId: 0, season: 0 }); await as(F, A);
  set({ teamId: 3 }); let s = await load(); assert.strictEqual(s.myId, 3);
  const eff = M.getCfg().season;
  set({ season: eff - 1 }); s = await load(); assert.strictEqual(s.myId, 1, 'other season: SWID owner');
  set({ season: 0 }); s = await load(); assert.strictEqual(s.myId, 3, 'back to the original season');
  set({ teamId: 0 });
});

test('identity: cfg:set {leagueId, teamId} together picks in the new league', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  set({ leagueId: 200, teamId: 2 }); const s = await load(); assert.strictEqual(s.myId, 2);
  assert.strictEqual(M.getCfg().pick.leagueId, 200);
  set({ leagueId: 100, teamId: 0 });
});

test('identity: a legacy bare teamId in config.json migrates once, only when this account owns no different team', async () => {
  const cfgPath = path.join(userData, 'config.json');
  // owns a different team: dropped
  await M.cfgIdle(); fs.writeFileSync(cfgPath, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); fresh(F, A);
  assert.strictEqual(M.getCfg().teamId, 3);
  let s = await load(); assert.strictEqual(s.myId, 1);
  assert.ok(!('teamId' in M.getCfg()) && !M.getCfg().pick, 'removed without becoming a pick');
  // owns nothing: the legacy id is dropped and the picker asks (a non-member must never inherit someone else's team)
  await M.cfgIdle(); fs.writeFileSync(cfgPath, JSON.stringify({ leagueId: 100, season: 0, teamId: 3 })); M.loadCfg(); fresh(F, '{NOBODY}');
  s = await load(); assert.strictEqual(s.myId, null); assert.strictEqual(s.needTeam, true);
  const k = M.getCfg(); assert.ok(!('teamId' in k) && !k.pick);
  await M.cfgIdle();   // the save is queued on cfgIO: wait for it, not for a fixed time
  const saved = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); assert.ok(!saved.pick && !('teamId' in saved));
  // owns the same team: migrated
  await M.cfgIdle(); fs.writeFileSync(cfgPath, JSON.stringify({ leagueId: 100, season: 0, teamId: 1 })); M.loadCfg(); fresh(F, A);
  s = await load(); assert.strictEqual(s.myId, 1); assert.strictEqual(M.getCfg().pick.teamId, 1);
  // a migrated pick follows the same rules afterwards
  set({ leagueId: 200 }); assert.strictEqual(get().teamId, 0);
  set({ leagueId: 100, teamId: 0 });
});

test('identity: cfg:get teamId is the valid pick or 0, and never a cookie', async () => {
  set({ leagueId: 100, teamId: 0 }); await as(F, A);
  assert.strictEqual(get().teamId, 0);
  set({ teamId: 4 }); await load(); assert.strictEqual(get().teamId, 4);
  assert.ok(!JSON.stringify(get()).includes('secret'));
  set({ teamId: 0 });
});

// ---------- SW2-03/04: touchdown flags and the play behind a change ----------
const BUF = { id: 'g1', home: { ab: 'BUF', name: 'Bills', loc: 'Buffalo' }, away: { ab: 'MIA', name: 'Dolphins', loc: 'Miami' } };
const mkp = (id, n, full, pos, act = 0) => ({ id, n, full, pos, act, head: '', g: { ab: 'BUF' } });
const COOK = mkp(1, 'J. Cook', 'James Cook', 'RB'), BASS = mkp(2, 'T. Bass', 'Tyler Bass', 'K'), ALLEN = mkp(3, 'J. Allen', 'Josh Allen', 'QB'), SHAKIR = mkp(4, 'K. Shakir', 'Khalil Shakir', 'WR');
const C = { tid: 1, team: 'Team 1', tot: 50, oppName: 'Team 2', oppTot: 40, mine: true, opp: false };
const TD_RUN = 'J.Cook up the middle for 5 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
const TD_PASS = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
const clearFeed = () => { M.feed.length = 0; for (const k in M.playRing) delete M.playRing[k]; for (const k in M.ringSeen) delete M.ringSeen[k]; };

test('feed: a touchdown credits the scorer only; the kicker is an extra point, the QB is flagged as passer', () => {
  clearFeed(); const now = 1e12;
  M.ringAdd('g1', TD_RUN, now);
  M.feedChange(COOK, 6.5, BUF, C, now + 5000);
  M.feedChange(BASS, 1, BUF, C, now + 5000);
  const [bass, cook] = M.feed;
  assert.ok(cook.td === true && cook.scorer === true && cook.play === TD_RUN && !cook.corr);
  assert.ok(!bass.td && bass.kind === 'xp' && !bass.corr, 'kicker +1.00 on a TD play is an extra point, never td');
  clearFeed(); M.ringAdd('g1', TD_PASS, now);
  M.feedChange(ALLEN, 4.4, BUF, C, now + 1000); M.feedChange(SHAKIR, 7.2, BUF, C, now + 1000);
  const [wr, qb] = M.feed;
  assert.ok(wr.td && wr.scorer === true); assert.ok(qb.td && qb.scorer === false, 'the QB item stays, as the passer');
});

test('feed: a change under 4 points on a touchdown play is not a touchdown', () => {
  clearFeed(); const now = 1e12;
  M.ringAdd('g1', TD_RUN, now); M.feedChange(COOK, 0.5, BUF, C, now + 1000);
  assert.ok(!M.feed[0].td && !M.feed[0].corr && M.feed[0].play === TD_RUN);
});

test('feed: the play is found from the ring after the last play moved on (3-minute window, newest first)', () => {
  clearFeed(); const now = 1e12;
  M.ringAdd('g1', TD_RUN, now); M.ringAdd('g1', 'J.Allen pass incomplete deep left to K.Shakir.', now + 20000); M.ringAdd('g1', 'Kickoff.', now + 40000);
  M.feedChange(COOK, 6, BUF, C, now + 100000);
  assert.ok(M.feed[0].td && M.feed[0].play === TD_RUN, 'matched two plays back');
  clearFeed(); M.ringAdd('g1', TD_RUN, now);
  M.feedChange(COOK, 6, BUF, C, now + 181000);
  assert.ok(!M.feed[0].td && M.feed[0].play === '', 'older than 3 minutes: no play');
  clearFeed(); M.ringAdd('g1', 'J.Cook rushed for 3 yards.', now); M.ringAdd('g1', 'J.Cook up the middle for 9 yards, TOUCHDOWN.', now + 60000);
  M.feedChange(COOK, 6, BUF, C, now + 90000);
  assert.strictEqual(M.feed[0].play, 'J.Cook up the middle for 9 yards, TOUCHDOWN.', 'the newest matching text wins');
});

test('feed: one touchdown flag per player per play: a later change updates the earlier item', () => {
  clearFeed(); const now = 1e12;
  M.ringAdd('g1', TD_RUN, now);
  M.feedChange(COOK, 6, BUF, C, now + 1000);
  M.feedChange(COOK, 0.5, BUF, { ...C, tot: 56.5 }, now + 30000);
  assert.strictEqual(M.feed.length, 1);
  assert.strictEqual(M.feed[0].d, 6.5); assert.strictEqual(M.feed[0].tot, 56.5); assert.strictEqual(M.feed[0].t, now + 1000, 'the item keeps its time (no second celebration)');
  M.feedChange(SHAKIR, 6, BUF, C, now + 31000);
  assert.strictEqual(M.feed.length, 2, 'another player on the same text is a different item');
});

test('feed: unmatched changes: 4+ points are "unmatched", not a stat correction; a small gain or a loss is one only after its play never came (MC-05)', () => {
  clearFeed(); const now = 1e12;
  M.feedChange(COOK, 8.5, BUF, C, now);
  assert.ok(M.feed[0].unmatched === true && !M.feed[0].corr && M.feed[0].play === '' && !M.feed[0].td);
  M.feedChange(SHAKIR, 1, BUF, C, now);
  assert.ok(M.feed[0].unmatched === true && !M.feed[0].corr, 'a small gain with no play yet says nothing');
  M.feedSettle(now + 60000); assert.ok(!M.feed[0].corr, 'still waiting for its play');
  M.feedSettle(now + 91000); assert.ok(M.feed[0].corr === true && !M.feed[0].unmatched, 'no play in 90 s: a stat correction');
  assert.ok(M.feed[1].unmatched === true && !M.feed[1].corr, 'the 8.5 stays unmatched');
  M.feedChange(ALLEN, -2, BUF, C, now);
  assert.ok(M.feed[0].unmatched === true && !M.feed[0].corr, 'a loss waits for its play too');
  M.feedSettle(now + 91000); assert.ok(M.feed[0].corr === true && !M.feed[0].unmatched);
  M.feedChange(BASS, 2, BUF, C, now);
  assert.ok(M.feed[0].unmatched === true && !M.feed[0].corr, 'two points with no play is neither a touchdown nor a tiny correction');
});

test('feed: points that land before the play text get the play when it arrives (one row per play)', () => {
  clearFeed(); const now = 1e12, CATCH = 'J.Allen pass short left to K.Shakir to BUF 40 for 5 yards (J.Holland).';
  M.feedChange(SHAKIR, 1.5, BUF, C, now);
  assert.ok(M.feed[0].unmatched === true && M.feed[0].play === '');
  M.ringAdd('g1', CATCH, now + 40000); M.feedSettle(now + 40000);
  assert.ok(M.feed[0].play === CATCH && !M.feed[0].unmatched && !M.feed[0].corr && M.feed[0].playKey, 'the row now names its play');
  M.feedChange(SHAKIR, 0.3, BUF, C, now + 45000);
  assert.strictEqual(M.feed.length, 1); assert.ok(Math.abs(M.feed[0].d - 1.8) < 1e-9, 'later points for that play join the row');
  M.feedSettle(now + 200000); assert.ok(!M.feed[0].corr);
  // a fair catch on a punt is not what gave a receiver points
  clearFeed(); M.ringAdd('g1', 'S.Martin punts 47 yards to BUF 17, Center-R.Ferguson, fair catch by K.Shakir.', now);
  M.feedChange(SHAKIR, 1.5, BUF, C, now + 1000); assert.ok(M.feed[0].play === '' && M.feed[0].unmatched === true);
});

test('feed: the ring keeps the last 12 distinct texts and fills from klive, the last play and scoring plays', () => {
  clearFeed(); const now = 1e12;
  for (let i = 0; i < 15; i++) M.ringAdd('g1', 'play ' + i, now + i);
  M.ringAdd('g1', 'play 14', now + 99);
  assert.strictEqual(M.playRing.g1.length, 12); assert.strictEqual(M.playRing.g1[0].text, 'play 3'); assert.strictEqual(M.playRing.g1[11].t, now + 14);
  const g = { id: 'g2', klive: { last: 'Kalshi text for J.Cook', lastTs: now - 5000 }, sit: { last: 'ESPN text J.Cook' } };
  M.ringUpdate(g, now);
  assert.deepStrictEqual(M.playRing.g2.map(x => x.text), ['Kalshi text for J.Cook', 'ESPN text J.Cook']);
  assert.strictEqual(M.playRing.g2[0].t, now - 5000, 'the Kalshi occurrence time is used when it has one');
  M.ringUpdate({ ...g, sit: { last: 'ESPN text J.Cook' } }, now + 1000); assert.strictEqual(M.playRing.g2.length, 2, 'unchanged texts are not added again');
});

test('feed: tdRole reads the passer and scorer of a pass play and never the kicker of the extra point', () => {
  assert.strictEqual(M.tdRole(COOK, TD_RUN, BUF), 'scorer'); assert.strictEqual(M.tdRole(BASS, TD_RUN, BUF), null);
  assert.strictEqual(M.tdRole(ALLEN, TD_PASS, BUF), 'passer'); assert.strictEqual(M.tdRole(SHAKIR, TD_PASS, BUF), 'scorer'); assert.strictEqual(M.tdRole(COOK, TD_PASS, BUF), null);
  assert.strictEqual(M.tdRole(COOK, 'J.Cook rushed for 3 yards.', BUF), null);
});

// ---------- SW2-02 / SH2-07 / SW2-05: last good market data survives failures ----------
const kalRow = (ser, name, line, strike, last = '0.5') => ({ ticker: `${ser}-26NOV30MIABUF-BUFJCOOK4-${strike}`, yes_sub_title: `${name}: ${line}`, floor_strike: strike, last_price_dollars: last, yes_bid_dollars: '0.40', yes_ask_dollars: '0.45', status: 'active', volume_fp: '10' });
const propFetch = fails => url => {
  const ser = (/events\/(KXNFL[A-Z]+)-/.exec(url) || [])[1];
  if (fails[ser]) return bad(fails[ser], '30');
  return ok({ event: { markets: [kalRow(ser, 'James Cook', '60+', 59.5)] } });
};

test('props: a 429 never replaces good rows; a failed series keeps its own time, the others refresh', async () => {
  net.reset(); delete M.propCache.S1;
  mode.kalshi = propFetch({});
  const v1 = await M.propsForGame('S1', 0);
  const n = v1.length; assert.ok(n >= 6, 'six series answered: ' + n);
  const t1 = M.propCache.S1.t; assert.ok(v1.every(r => r.asOf >= t1));
  await sleep(30); net.reset();
  mode.kalshi = propFetch({ KXNFLRECYDS: 429 });
  const v2 = await M.propsForGame('S1', 0);
  assert.strictEqual(v2.length, n, 'no row was lost');
  const c = M.propCache.S1, td = v2.find(r => r.ser === 'KXNFLTD'), rec = v2.find(r => r.ser === 'KXNFLRECYDS'), pass = v2.find(r => r.ser === 'KXNFLPASSYDS');
  assert.ok(td.asOf > t1, 'the series that answered refreshed');
  assert.strictEqual(rec.asOf, v1.find(r => r.ser === 'KXNFLRECYDS').asOf, 'the failed series keeps its rows and its own time');
  assert.strictEqual(pass.asOf, v1.find(r => r.ser === 'KXNFLPASSYDS').asOf, 'the series after the 429 were not asked: still the old ones');
  assert.strictEqual(c.t, Math.min(...Object.values(c.series).map(x => x.t)), 't is the oldest series time');
  assert.ok(c.retryAt > Date.now() + 1000, 'a retry is scheduled after the cooldown');
});

test('props: propsCached does not retry before the cooldown ends, then does', async () => {
  net.reset(); mode.kalshi = propFetch({ KXNFLTD: 429 }); let calls = 0;
  const base = mode.kalshi; mode.kalshi = url => { calls++; return base(url); };
  delete M.propCache.S2; M.propCache.S2 = { t: Date.now() - 100000, tried: Date.now() - 100000, retryAt: Date.now() + 60000, series: {}, v: [{ x: 1 }] };
  M.propsCached('S2', true); await sleep(60);
  assert.strictEqual(calls, 0, 'cooldown: no request');
  M.propCache.S2.retryAt = Date.now() - 1; M.propsCached('S2', true); await sleep(80);
  assert.ok(calls >= 1, 'after the cooldown it asks again');
  assert.strictEqual(M.propCache.S2.v.length, 1, 'and the failed refresh kept the old rows');
});

test('pmFor: a failure keeps the previous Polymarket value and its original time; no event is a real null', async () => {
  const g = { id: 'pm1', date: '2026-11-30T18:00:00Z', away: { ab: 'MIA', name: 'Dolphins', loc: 'Miami' }, home: { ab: 'BUF', name: 'Bills', loc: 'Buffalo' }, state: 'pre' };
  const prev = { away: 0.4, home: 0.6, slug: 'x' };
  M.pmCache.pm1 = { t: 1234, tried: 0, retryAt: 0, v: prev };
  net.reset(); globalThis.fetch = async () => bad(429, '30');
  const v = await M.pmFor(g);
  assert.strictEqual(v, prev); assert.strictEqual(M.pmCache.pm1.t, 1234, 'the value keeps its own time'); assert.ok(M.pmCache.pm1.tried > 0);
  M.pmCache.pm2 = undefined; const g2 = { ...g, id: 'pm2' };
  net.reset(); globalThis.fetch = async () => ok([]);
  assert.strictEqual(await M.pmFor(g2), null); assert.ok(M.pmCache.pm2.t > 0, 'an empty answer is a successful "no market"');
  restoreFetch();
});

test('pmPropsCached: a failed refresh keeps the quotes and their time and waits before the next try', async () => {
  const q = { cook: { bid: 0.4, ask: 0.45, vol: 3 } };
  M.pmPropCache['slug-a'] = { t: 777, tried: 0, retryAt: 0, v: q };
  net.reset(); let calls = 0; globalThis.fetch = async () => { calls++; return bad(500); };
  assert.strictEqual(M.pmPropsCached('slug-a', true), q);
  await sleep(60);
  assert.strictEqual(M.pmPropCache['slug-a'].v, q); assert.strictEqual(M.pmPropCache['slug-a'].t, 777);
  restoreFetch();
});

// ---------- RL-07 (round 3): the Kalshi game list has one host ----------
test('RL-07: loadKalshi asks only the primary host, whatever the failure', async () => {
  const hosts = [], ro = { ...net.opts };
  Object.assign(net.opts, { retryMinMs: 1, retryMaxMs: 2 });
  const run = fn => { net.reset(); hosts.length = 0; globalThis.fetch = async url => { hosts.push(new URL(url).host); return fn(url); }; return M.loadKalshi(); };
  for (const st of [429, 503, 500]) { await assert.rejects(run(() => bad(st)), e => e.status === st); assert.deepStrictEqual(hosts, ['api.elections.kalshi.com']); }
  for (let i = 0; i < 4; i++) await assert.rejects(run(() => { throw new TypeError('fetch failed'); }), e => e.net === true);
  assert.ok(hosts.every(h => h === 'api.elections.kalshi.com'), 'no second host after failed runs in a row');
  Object.assign(net.opts, ro); restoreFetch();
});

test('SH-17: more than 100 open game events: the game list follows Kalshi\'s cursor; a failed later page keeps the first', async () => {
  const urls = [];
  const page = (n, cursor) => ({ events: Array.from({ length: n }, (_, i) => ({ event_ticker: 'E' + urls.length + '-' + i })), cursor });
  const run = fn => { net.reset(); urls.length = 0; globalThis.fetch = async url => { urls.push(url); return fn(url); }; return M.loadKalshi(); };
  let ev = await run(url => ok(/cursor=c2/.test(url) ? page(5, '') : /cursor=c1/.test(url) ? page(100, 'c2') : page(100, 'c1')));
  assert.strictEqual(ev.length, 205); assert.strictEqual(urls.length, 3); assert.ok(/limit=100&cursor=c1$/.test(urls[1]));
  ev = await run(url => (/cursor=/.test(url) ? bad(500) : ok(page(100, 'c1'))));
  assert.strictEqual(ev.length, 100, 'the first page stays');
  ev = await run(() => ok(page(3, '')));
  assert.strictEqual(ev.length, 3); assert.strictEqual(urls.length, 1, 'one page: one request');
  ev = await run(() => ok(page(100, 'again')));   // a cursor that never ends stops after KAL_PAGES pages
  assert.strictEqual(urls.length, 4);
  restoreFetch();
});

test('RL-08 (round 3): later game-list pages are one attempt each and stop at the run budget, under the kalshi watchdog', async () => {
  const urls = [], ro = { ...net.opts };
  Object.assign(net.opts, { retryMinMs: 1, retryMaxMs: 2 });
  net.reset();
  globalThis.fetch = async url => { urls.push(url); if (/cursor=/.test(url)) throw new TypeError('fetch failed'); return ok({ events: [{ event_ticker: 'A' }], cursor: 'c1' }); };
  const ev = await M.loadKalshi();
  assert.strictEqual(ev.length, 1, 'the first page stays');
  assert.strictEqual(urls.filter(u => /cursor=/.test(u)).length, 1, 'a failed later page is not retried');
  // worst case: the first page with its retry, then later pages started only while one more attempt fits the budget
  assert.ok(2 * M.T_KAL + ro.retryMaxMs <= M.KAL_BUDGET_MS && M.KAL_BUDGET_MS < M.WD.loops.kalshi);
  Object.assign(net.opts, ro); restoreFetch();
});

test('RL-06: every loop watchdog is longer than the longest legitimate run of that loop', () => {
  const two = ms => 2 * ms + net.opts.retryMaxMs, L = M.WD.loops;
  assert.ok(L.fa > 6 * (two(15000) + 150), 'free agents: 6 requests in sequence');
  assert.ok(L.nfl > 2 * two(6000), 'scoreboard: both hosts');
  assert.ok(L.meta > M.WD.cookieMs + 2 * two(8000), 'cookie read + league meta + pro schedule (RL-08)');
  assert.ok(L.score > M.WD.cookieMs + two(7000) + 2 * two(8000), 'cookie read + scoreboard, after a first meta load (RL-08)');
});

test('RL-06: a run the watchdog gave up on cannot write when it comes back late', async () => {
  let release, wrote = 0;
  const L = M.mkLoop(async alive => { await new Promise(r => { release = r; }); if (alive()) wrote++; }, () => 100000, 'test', () => 40);
  L.go(); await sleep(100);
  assert.strictEqual(L.busy, false);
  release(); await sleep(10);
  assert.strictEqual(wrote, 0);
  L.go(); release(); await L.p; assert.strictEqual(wrote, 1, 'a run inside its limit writes as usual');
});

// ---------- BR2-01: ESPN payload shapes ----------
test('ESPN: a 200 with the wrong shape is a failure and the last good data stays', async () => {
  set({ leagueId: 100, teamId: 0 }); fresh(F, A);
  let s = await load(); assert.ok(s.me && s.league.length === 2 && s.teams.length === 4);
  // mStatus view without teams
  mode.fantasy = { default: { status: { messages: ['maintenance'] }, score: L100.score } };
  await M.LOOPS.meta.go(); s = await M.buildSnapshot();
  assert.strictEqual(s.sources.espn.ok, true, 'one bad answer is not a failing source yet (RL-01)'); assert.ok(s.me && s.teams.length === 4, 'and the last good data stays');
  M.age(); await M.LOOPS.meta.go(); s = await M.buildSnapshot();
  assert.strictEqual(s.sources.espn.ok, false); assert.strictEqual(s.sources.espn.err, 'ESPN returned incomplete data');
  assert.ok(s.me && s.league.length === 2 && s.teams.length === 4, 'last good data stays'); assert.strictEqual(s.stale, true); assert.strictEqual(s.auth, 'ok');
  await M.LOOPS.score.go(); s = await M.buildSnapshot(); assert.strictEqual(s.sources.espn.ok, false, 'a good scoreboard does not hide a bad league payload');
  // an empty teams array too
  mode.fantasy = { default: { status: { ...L100.status, teams: [] }, score: L100.score } };
  await M.LOOPS.meta.go(); s = await M.buildSnapshot(); assert.strictEqual(s.sources.espn.err, 'ESPN returned incomplete data'); assert.strictEqual(s.teams.length, 4);
  // scoreboard: {} or no matchups for the current period after a good load
  mode.fantasy = { default: { status: L100.status, score: {} } };
  await M.LOOPS.meta.go(); await M.LOOPS.score.go(); M.age(); await M.LOOPS.score.go(); s = await M.buildSnapshot(); assert.strictEqual(s.sources.espn.err, 'ESPN returned incomplete data'); assert.ok(s.me && s.league.length === 2);
  mode.fantasy = { default: { status: L100.status, score: { schedule: [] } } };
  await M.LOOPS.score.go(); s = await M.buildSnapshot(); assert.strictEqual(s.sources.espn.ok, false); assert.ok(s.me);
  // a good answer recovers
  mode.fantasy = F; await M.LOOPS.meta.go(); await M.LOOPS.score.go(); s = await M.buildSnapshot();
  assert.strictEqual(s.sources.espn.ok, true); assert.strictEqual(s.stale, false);
});

test('ESPN: a first load with an empty schedule array is accepted (a league with no matchups yet)', async () => {
  set({ leagueId: 100, teamId: 0 }); fresh({ default: { status: L100.status, score: { schedule: [] } } }, A);
  const s = await load();
  assert.strictEqual(s.sources.espn.ok, true); assert.strictEqual(s.teams.length, 4);
});

// ---------- BR2-05: watchdogs ----------
test('watchdog: a hung cookie read returns the last known cookies after the limit', async () => {
  const w = { ...M.WD }; M.WD.cookieMs = 60;
  set({ leagueId: 100, teamId: 0 }); fresh(F, A); await M.buildSnapshot();
  cookieHang = true; const t = Date.now();
  const s = await M.buildSnapshot();
  assert.ok(Date.now() - t < 1000, 'the snapshot was built'); assert.ok(s.seq > 0);
  assert.strictEqual(s.auth, 'ok', 'the last known cookies were used');
  cookieHang = false; Object.assign(M.WD, w);
});

test('watchdog: a loop run that never returns is given up and the loop is free again', async () => {
  const w = { ...M.WD }; M.WD.loopMs = 50;
  const L = M.mkLoop(() => new Promise(() => {}), () => 1000);
  L.go(); assert.strictEqual(L.busy, true);
  await sleep(150); assert.strictEqual(L.busy, false, 'busy cleared after the limit');
  Object.assign(M.WD, w);
});

test('watchdog: busy never stays true past the limit; a failed build repeats the last good snapshot with an error, never a blank one', async () => {
  const w = { ...M.WD }; M.WD.busyMs = 80; sent.length = 0;
  // the app's own snapshot counter, whatever ran before (TQ-09: run alone, it is still near 0)
  set({ leagueId: 100, teamId: 0 }); fresh(F, A); const s0 = await M.buildSnapshot();
  M.setWin({ isDestroyed: () => false, webContents: { send: (c, d) => sent.push(d) } });
  M.hook(() => new Promise(() => {}));
  await M.tickReal(); assert.strictEqual(M.state().busy, false, 'released after the limit'); assert.strictEqual(sent.length, 0, 'nothing sent before the first good snapshot');
  M.hook(async () => ({ seq: s0.seq, t: Date.now(), errors: [], games: [{ id: 'g' }], me: { id: 1 } }));
  await M.tickReal(); assert.strictEqual(sent.length, 1);
  M.hook(() => { throw new Error('boom'); });
  await M.tickReal();
  assert.ok(sent.every(x => typeof x === 'string'), 'snapshots travel as one JSON string (RL-03)');
  const last = JSON.parse(sent[sent.length - 1]);
  assert.strictEqual(sent.length, 2); assert.ok(last.games.length === 1 && last.me.id === 1, 'the previous data is still there');
  assert.ok(last.errors.length === 1 && /problem/.test(last.errors[0])); assert.ok(last.seq > s0.seq);
  M.hook(() => new Promise(() => {})); await M.tickReal(); assert.strictEqual(M.state().busy, false); assert.strictEqual(sent.length, 3);
  M.unhook(); Object.assign(M.WD, w); M.setWin(null);
});

// ---------- BR2-06: config durability ----------
test('config: written atomically with a .bak of the last good file; a corrupt file loads the backup', async () => {
  const f = path.join(userData, 'config.json');
  fs.rmSync(f, { force: true }); fs.rmSync(f + '.bak', { force: true });
  M.loadCfg(); set({ leagueId: 4242 }); await sleep(100);
  set({ leagueId: 4243 }); await sleep(100);
  assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).leagueId, 4243); assert.strictEqual(JSON.parse(fs.readFileSync(f + '.bak', 'utf8')).leagueId, 4242, 'the previous good file');
  assert.ok(!fs.existsSync(f + '.tmp'), 'no temp file left');
  fs.writeFileSync(f, '{"leagueId": 9999, "season": 2025, "teamI');   // truncated
  M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 4242, 'the backup was loaded');
  fs.writeFileSync(f, ''); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 4242);
});

test('config: when both files are unreadable the defaults load and one banner message is sent once', async () => {
  const f = path.join(userData, 'config.json');
  fs.writeFileSync(f, '{"leagueId": 77'); fs.writeFileSync(f + '.bak', 'null');
  M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 0, 'AL-06: no evidence of the legacy league, so no league (the welcome panel asks)');
  set({ leagueId: 100 });
  fresh(F, A); let s = await M.buildSnapshot();
  assert.ok(s.errors.includes('Settings file was unreadable and has been reset'));
  s = await M.buildSnapshot(); assert.ok(!s.errors.includes('Settings file was unreadable and has been reset'), 'only once');
  fs.rmSync(f, { force: true }); fs.rmSync(f + '.bak', { force: true });
  M.loadCfg(); s = await M.buildSnapshot(); assert.ok(!s.errors.some(e => /Settings file/.test(e)), 'a missing file is a first run, not a failure');
  set({ leagueId: 100, teamId: 0 });
});

// ---------- CO-04: no default league for a new user; a user of an earlier version keeps the league it defaulted to ----------
test('CO-04: a first run has no league and asks for it; an earlier version\'s user keeps league 1330096', async () => {
  const f = path.join(userData, 'config.json'), ran = ['last.json', 'feed.json', 'main.log', 'history'];
  const wipe = () => { for (const n of ['config.json', 'config.json.bak', 'config.json.tmp', ...ran]) fs.rmSync(path.join(userData, n), { force: true, recursive: true }); };
  await M.saveCfg(); wipe();
  M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 0, 'a brand-new install has no league');
  await M.saveCfg(); assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).leagueId, 0, 'and says so on disk');
  fresh(F, A); let s = await load();
  assert.strictEqual(s.auth, 'noLeague'); assert.strictEqual(s.leagueId, null); assert.ok(!s.league && !s.me); assert.strictEqual(s.errors.length, 0);
  fresh(F, null); s = await load(); assert.strictEqual(s.auth, 'signedOut'); assert.strictEqual(s.leagueId, null);
  // a later start of the same install: still no league (it is not taken for a pre-1.1 user although last.json now exists)
  fs.writeFileSync(path.join(userData, 'last.json'), '{}'); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 0);
  // pre-1.1 users: a config.json without leagueId, or none at all but files of an earlier run
  wipe(); fs.writeFileSync(f, JSON.stringify({ season: 0, notify: false })); M.loadCfg();
  assert.strictEqual(M.getCfg().leagueId, 1330096); assert.strictEqual(M.getCfg().notify, false, 'the other settings are kept');
  await M.saveCfg(); assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).leagueId, 1330096, 'written out, so it stays');
  wipe(); fs.writeFileSync(path.join(userData, 'last.json'), '{"seq":5,"leagueId":1330096,"teams":[]}'); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 1330096);
  wipe(); fs.writeFileSync(path.join(userData, 'feed.json'), '{"week":3,"league":1330096,"feed":[]}'); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 1330096);
  // AL-06: leftovers of another league, or a bare main.log, are no evidence: no league
  wipe(); fs.writeFileSync(path.join(userData, 'last.json'), '{"seq":5,"leagueId":555777}'); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 0);
  wipe(); fs.writeFileSync(path.join(userData, 'main.log'), 'started v1.2.5\n'); M.loadCfg(); assert.strictEqual(M.getCfg().leagueId, 0);
  wipe(); set({ leagueId: 100, teamId: 0 });
});

// ---------- BR-05: Sign out leaves no cookie in config.json or config.json.bak, and the backup never signs anyone in ----------
test('BR-05: a legacy cookie is gone from config.json and config.json.bak after Sign out', async () => {
  const f = path.join(userData, 'config.json'), legacy = { leagueId: 100, season: 0, espn_s2: 'LEGACY-S2-COOKIE', swid: '{LEGACY-SWID}' };
  const onDisk = () => ['config.json', 'config.json.bak', 'config.json.tmp'].filter(n => fs.existsSync(path.join(userData, n))).map(n => fs.readFileSync(path.join(userData, n), 'utf8')).join('\n');
  // a backup written by an older version is a plain copy, cookie included
  fs.writeFileSync(f, JSON.stringify(legacy)); fs.writeFileSync(f + '.bak', JSON.stringify(legacy));
  M.loadCfg(); assert.strictEqual(M.getCfg().espn_s2, 'LEGACY-S2-COOKIE', 'the legacy cookie still signs the user in from config.json');
  await M.saveCfg(); await M.saveCfg();
  assert.ok(!/LEGACY/.test(fs.readFileSync(f + '.bak', 'utf8')), 'a settings save never copies a cookie into the backup');
  assert.strictEqual(JSON.parse(fs.readFileSync(f + '.bak', 'utf8')).leagueId, 100, 'the backup still holds the settings');
  fs.writeFileSync(f + '.bak', JSON.stringify(legacy));   // the old-version backup again, then Sign out
  await handlers.logout();
  assert.ok(!/LEGACY/.test(onDisk()), 'no cookie left in any settings file');
  assert.strictEqual(M.getCfg().espn_s2, ''); assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).leagueId, 100, 'settings survive Sign out');
  // a backup that cannot be parsed does not keep whatever it holds: Sign out replaces it (or deletes it when config.json is unreadable too)
  fs.writeFileSync(f + '.bak', '{"espn_s2":"LEGACY-S2-COOKIE", "swid": "{LEG');
  await handlers.logout();
  assert.ok(!/LEGACY/.test(onDisk())); JSON.parse(fs.readFileSync(f + '.bak', 'utf8'));
});

test('BR-05: the config.json.bak fallback never brings a cookie back', async () => {
  const f = path.join(userData, 'config.json');
  fs.writeFileSync(f, '{"leagueId": 77, "espn_s2": "LEGA');   // unreadable
  fs.writeFileSync(f + '.bak', JSON.stringify({ leagueId: 4242, season: 0, espn_s2: 'LEGACY-S2-COOKIE', swid: '{LEGACY-SWID}' }));
  M.loadCfg();
  assert.strictEqual(M.getCfg().leagueId, 4242, 'settings come from the backup');
  assert.strictEqual(M.getCfg().espn_s2, ''); assert.strictEqual(M.getCfg().swid, '');
  fresh(F, null); const s = await M.buildSnapshot();
  assert.strictEqual(s.auth, 'signedOut', 'the backup did not sign the user in');
  fs.rmSync(f, { force: true }); fs.rmSync(f + '.bak', { force: true }); M.loadCfg(); set({ leagueId: 100, teamId: 0 });
});

// ---------- BR-09: ids from the renderer are checked before they reach a URL, a cache or the system browser ----------
test('BR-09: mhist, player, gamelog, drive, history and open refuse a malformed argument without a request', async () => {
  const realFetch = globalThis.fetch, urls = []; globalThis.fetch = async (u, o) => { urls.push(String(u)); return realFetch(u, o); };
  const opened = []; electron.shell.openExternal = u => { opened.push(u); };
  try {
    for (const t of ['../../../portfolio/balance?x=', 'KXNFLGAME-..', '__proto__', '', null, 7]) assert.deepStrictEqual(await handlers.mhist({}, t), []);
    for (let i = 0; i < 500; i++) await handlers.mhist({}, 'junk-' + i);
    assert.deepStrictEqual(await handlers.player({}, '12/../../x'), { error: 'bad id' });
    assert.deepStrictEqual(await handlers.player({}, 1e21), { error: 'bad id' });
    assert.deepStrictEqual(await handlers.gamelog({}, '5?x=1'), { error: 'bad id', rows: [] });
    assert.strictEqual(urls.length, 0, 'nothing was requested: ' + urls[0]);
    assert.strictEqual(await handlers.drive({}, '__proto__', 1), null); assert.strictEqual(await handlers.drive({}, { a: 1 }, 1), null); assert.strictEqual(await handlers.drive({}, 'nope', 1), null);
    assert.strictEqual(await handlers.history({}, '__proto__'), null); assert.strictEqual(await handlers.history({}, null), null);
    for (const u of ['https://user:pass@espn.com/', 'https://example.com/', 'http://espn.com/', 'https://www.espn.com/nfl/', 'https://github.com/o/r/releases', 'https://github.com/alexmanchez/fantasy-live/releases/../../../x', 'file:///etc/passwd', 'ms-settings:', null, {}]) await handlers.open({}, u);
    assert.deepStrictEqual(opened, [], 'no link outside the allow-list was opened');
    // SR-10: the only link the app opens is its releases page (the "New version" notice)
    await handlers.open({}, 'https://github.com/alexmanchez/fantasy-live/releases/tag/v9.0.0'); assert.deepStrictEqual(opened, ['https://github.com/alexmanchez/fantasy-live/releases/tag/v9.0.0']);
    // a well-formed ticker is fetched, with the ticker in the path as given
    await handlers.mhist({}, 'KXNFLGAME-26DEC13AAABBB-AAA');
    assert.ok(urls.length > 0 && urls.every(u => u.startsWith('https://api.elections.kalshi.com/trade-api/v2/series/KXNFLGAME/markets/KXNFLGAME-26DEC13AAABBB-AAA/candlesticks?')), urls[0]);
  } finally { globalThis.fetch = realFetch; delete electron.shell.openExternal; }
});

test('BR-09: the candle cache stays bounded however many tickers are asked for', async () => {
  const realFetch = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ candlesticks: [] }) });
  try {
    net.reset();
    await Promise.all(Array.from({ length: 700 }, (_, i) => handlers.mhist({}, 'KXNFLGAME-26DEC13AAABBB-T' + i)));
    for (let i = 0; i < 50; i++) await handlers.mhist({}, 'KXNFLGAME-26DEC13AAABBB-U' + i);
    assert.ok(M.mhSize() <= 301, 'cache entries: ' + M.mhSize());
  } finally { globalThis.fetch = realFetch; net.reset(); }
});

// ---------- BR-10: a crashed renderer is reloaded, but not in a loop ----------
test('BR-10: render-process-gone reloads the window, at most 3 times in a minute, and never after a clean exit', async () => {
  let reloads = 0; M.setWin({ isDestroyed: () => false, webContents: { reload: () => { reloads++; }, send: noop } });
  try {
    const gone = wcOn['render-process-gone']; assert.strictEqual(typeof gone, 'function');
    gone({}, { reason: 'clean-exit' }); await sleep(650); assert.strictEqual(reloads, 0);
    gone({}, { reason: 'crashed' }); await sleep(650); assert.strictEqual(reloads, 1);
    for (let i = 0; i < 5; i++) gone({}, { reason: 'oom' });
    await sleep(650); assert.strictEqual(reloads, 3, 'the fourth and later crashes within a minute are not reloaded');
  } finally { M.setWin(null); }
});

test('cfg:set refuses a league id that is not a safe integer (BR-09)', () => {
  const before = M.getCfg().leagueId;
  for (const v of [1e21, 1e12, -5, 1.5, '1e21']) assert.strictEqual(set({ leagueId: v }).leagueId, before, String(v));
});

test('AC-01: Text size is one of five steps, saved in config.json, sent to the page; Ctrl + / - / 0 step it', async () => {
  const msgs = []; let prevented = 0;
  M.setWin({ isDestroyed: () => false, webContents: { send: (ch, v) => msgs.push([ch, v]), toggleDevTools: noop }, isFullScreen: () => false, setFullScreen: noop });
  try {
    set({ textSize: 1 }); msgs.length = 0;
    for (const v of [0.8, 2, 1.2, 'x', null, -1]) assert.strictEqual(set({ textSize: v }).textSize, 1, String(v));
    assert.deepStrictEqual(msgs, [], 'an invalid size sends nothing');
    assert.strictEqual(set({ textSize: 1.3 }).textSize, 1.3);
    assert.deepStrictEqual(msgs, [['textSize', 1.3]]);
    assert.strictEqual(get().textSize, 1.3);
    await M.cfgIdle();
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8')).textSize, 1.3);
    const key = (k, o = {}) => wcOn['before-input-event']({ preventDefault: () => { prevented++; } }, { type: 'keyDown', key: k, code: '', control: process.platform !== 'darwin', meta: process.platform === 'darwin', alt: false, ...o });
    msgs.length = 0;
    key('='); assert.strictEqual(get().textSize, 1.5);
    key('='); assert.strictEqual(get().textSize, 1.5, 'stays at the largest');
    key('-'); assert.strictEqual(get().textSize, 1.3);
    key('0'); assert.strictEqual(get().textSize, 1);
    assert.deepStrictEqual(msgs.map(m => m[1]), [1.5, 1.5, 1.3, 1]);
    assert.strictEqual(prevented, 4);
    key('=', { control: false, meta: false }); assert.strictEqual(get().textSize, 1, 'no modifier: not a zoom key');
  } finally { set({ textSize: 1 }); M.setWin(null); }
});

test('NFL scores: a 403 from one ESPN host falls back to the other and is never called a sign-in problem', async () => {
  const real = globalThis.fetch, hits = [];
  await M.LOOPS.nfl.p;   // a scoreboard run still going from start-up (when this test runs alone) would add its own hits (TQ-09)
  try {
    globalThis.fetch = async url => { if (/\/sports\/football\/nfl\/scoreboard/.test(url)) { hits.push(new URL(url).host); return /site\.api\.espn\.com/.test(url) ? bad(403) : ok({ events: [] }); } return real(url); };
    set({ leagueId: 100, teamId: 0 }); fresh(L100, A); M.nflHostSet(0);
    await M.LOOPS.nfl.go();
    assert.deepStrictEqual(hits, ['site.api.espn.com', 'site.web.api.espn.com']);
    assert.strictEqual(M.SRC.nfl.ok, true, 'the other host answered');
    await M.LOOPS.nfl.go();
    assert.strictEqual(hits[2], 'site.web.api.espn.com', 'stays on the host that works');
    // both hosts refuse: the source fails with a message about scores, and auth is untouched
    globalThis.fetch = async url => (/\/sports\/football\/nfl\//.test(url) ? bad(403) : real(url));
    net.reset(); await M.LOOPS.nfl.go();
    assert.strictEqual(M.SRC.nfl.ok, true, 'one failed run is silent (RL-01)');
    M.age(); await M.LOOPS.nfl.go();
    assert.strictEqual(M.SRC.nfl.ok, false);
    assert.ok(!/sign-in/.test(M.SRC.nfl.err), M.SRC.nfl.err);
    assert.match(M.SRC.nfl.err, /403/);
  } finally { globalThis.fetch = real; }
});

// ---------- package C: snapshot transport ----------
test('RL-03: an unchanged snapshot is not sent again until the heartbeat; a change, or a page that just loaded, is sent at once', async () => {
  const out = [];
  M.setWin({ isDestroyed: () => false, webContents: { send: (c, d) => out.push(d) } });
  const mk = (seq, act) => ({ seq, t: Date.now(), errors: [], buildMs: seq % 7, me: { id: 1, act }, sources: { espn: { ok: true, lastOk: Date.now() + seq, err: null, backoff: false } } });
  const a = mk(500, 10);
  M.sendSnap(a, true);
  assert.strictEqual(out.length, 1); assert.strictEqual(typeof out[0], 'string');
  assert.deepStrictEqual(JSON.parse(out[0]), a, 'the string is the whole snapshot, seq / t / lastOk included');
  assert.strictEqual(a.seq, 500, 'the snapshot object itself is left as it was');
  M.sendSnap(mk(501, 10)); M.sendSnap(mk(502, 10));
  assert.strictEqual(out.length, 1, 'only seq, t, buildMs and lastOk changed: nothing to send');
  M.sendSnap(mk(503, 10.1));
  assert.strictEqual(out.length, 2); assert.strictEqual(JSON.parse(out[1]).seq, 503, 'seq skips the builds that were not sent');
  const s = mk(504, 10.1); s.sources.espn.ok = false;
  M.sendSnap(s); assert.strictEqual(out.length, 3, 'a source changing state is a change');
  M.sendSnap(mk(505, 10.1)); assert.strictEqual(out.length, 4);
  M.sendSnap(mk(506, 10.1)); assert.strictEqual(out.length, 4);
  M.sendSnap(mk(507, 10.1), true); assert.strictEqual(out.length, 5, 'forced (the page has just loaded)');
  M.heartbeatDue(); M.sendSnap(mk(508, 10.1));
  assert.strictEqual(out.length, 6, 'heartbeat: at least one snapshot every 5 s');
  M.setWin(null);
});

test('RL-03: two builds of an idle league are the same snapshot, so the second is not sent', async () => {
  set({ leagueId: 100, teamId: 0 }); fresh(F, A);
  const out = [];
  M.setWin({ isDestroyed: () => false, webContents: { send: (c, d) => out.push(d) } });
  await load(); const a = await M.buildSnapshot();
  M.sendSnap(a, true); assert.strictEqual(out.length, 1);
  await sleep(30);
  const b = await M.buildSnapshot();
  assert.ok(b.seq > a.seq && b.t > a.t);
  M.sendSnap(b); assert.strictEqual(out.length, 1, 'nothing changed but seq, t, buildMs and lastOk');
  M.setWin(null);
});

// ---------- game chart history: the venues' own price history since the market opened ----------
test('marketHistory: hourly since the market opened joined with the last hours by the minute, both venues; a failed refresh keeps the line', async () => {
  const realFetch = globalThis.fetch, realNow = Date.now, urls = []; let fail = false, clock = realNow();
  const H = 3600, now = Math.floor(clock / 1000);
  const cs = (from, step, n, p) => Array.from({ length: n }, (_, i) => ({ end_period_ts: from + i * step, price: { close_dollars: String(p) }, yes_bid: { close_dollars: String(p - 0.01) }, yes_ask: { close_dollars: String(p + 0.01) }, volume_fp: '1' }));
  globalThis.fetch = async u => {
    u = String(u); urls.push(u);
    if (fail) return { ok: false, status: 500, headers: { get: () => null }, json: async () => ({}) };
    let body;
    if (u.includes('kalshi')) body = { candlesticks: /period_interval=60/.test(u) ? cs(now - 10 * 86400, H, 240, 0.3) : cs(now - 6 * H, 60, 360, 0.4) };
    else body = { data: /interval=max/.test(u) ? cs(now - 12 * 86400, H, 288, 0.31).map(c => ({ timestamp: c.end_period_ts, price: 0.31, resolution_seconds: 3600 })) : cs(now - 6 * H, 60, 360, 0.41).map(c => ({ timestamp: c.end_period_ts, price: 0.41, resolution_seconds: 60 })) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
  Date.now = () => clock;
  try {
    net.reset();
    const g = { id: 'hist-1', date: new Date(clock + H * 1000).toISOString(), state: 'pre', kalshi: { away: { ticker: 'KXNFLGAME-26DEC13AAABBB-AAA' }, home: { ticker: 'KXNFLGAME-26DEC13AAABBB-BBB' } }, pm: { tokAway: '111', tokHome: '222' } };
    const v = await M.marketHistory(g);
    assert.strictEqual(urls.length, 8, 'two readings x two venues x two sides');
    assert.ok(urls.some(u => u.startsWith('https://data-api.polymarket.com/v2/prices-history?token_id=111&interval=max&bucket_seconds=3600')));
    assert.ok(urls.some(u => /data-api\.polymarket\.com\/v2\/prices-history\?token_id=222&start=\d+&end=\d+&bucket_seconds=60$/.test(u)));
    assert.ok(!urls.some(u => u.includes('clob.polymarket.com')), 'the retired endpoint is not asked');
    for (const [src, old, fresh, days] of [['kalshi', 0.3, 0.4, 10], ['pm', 0.31, 0.41, 12]]) for (const side of ['away', 'home']) {
      const a = v[src][side];
      assert.ok(Math.abs(a[0][0] - (now - days * 86400) * 1000) < 1000, src + ' starts when the market opened'); assert.strictEqual(a[0][1], old);
      assert.strictEqual(a[a.length - 1][1], fresh);
      assert.ok(a.every((x, i) => !i || x[0] > a[i - 1][0]), 'in time order, no overlap');
    }
    // 2 minutes later: only the fine reading is asked again; when that fails the line stays
    clock += 120000; urls.length = 0; fail = true; net.reset();
    const v2 = await M.marketHistory(g);
    assert.ok(urls.length > 0 && urls.every(u => !/period_interval=60|interval=max/.test(u)), 'the long reading is not refetched within 15 minutes');
    assert.deepStrictEqual(v2, v);
    assert.strictEqual(await M.marketHistory({ id: 'hist-2', date: g.date, state: 'pre', pm: { tokAway: '1&x=2', tokHome: null } }).then(x => x.pm.away.length), 0);
    assert.ok(!urls.some(u => u.includes('x=2')), 'a malformed token never reaches a URL');
  } finally { globalThis.fetch = realFetch; Date.now = realNow; net.reset(); }
});
