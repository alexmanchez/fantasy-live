'use strict';
// The story around the score, main-process half: which play a point change belongs to, catch-up after a gap, negative plays,
// touchdowns taken back and quiet desktop notifications. Loads main.js under plain node with `electron` mocked and `fetch` stubbed.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-feed-'));
// a user of the app's league (there is no default league since 1.1, CO-04)
fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 1330096, season: 0 }));
let cookies = [], readyCb = null; const handlers = {}, notes = [];
const noop = () => {};
function Notification(o) { this.o = o; this.show = () => notes.push(o); }
Notification.isSupported = () => true;
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: () => Promise.resolve(cookies), on: noop }, clearStorageData: async () => {} }) },
  Notification, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { buildSnapshot, kickAll, feed, feedChange, feedSettle, feedSave, ringAdd, ringUpdate, matchPlay, playMatches, tdRole, playRing, drivesCache, drivesAt, notifyChanges, ud,
  ageFeed: ms => { feedReadAt -= ms; }, feedIO: () => feedIO, setWin: w => { win = w; }, resetNotes: () => { noteAt = 0; leadAt = 0; feedCatchup = false; },
  hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }); kalUse = 0; kalFails = 0; ckDirty(); curSwid = null; feedPrimed = true; feedWeek = null; feed.length = 0; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports;
Module.prototype.require = orig;
readyCb();
M.stop();

// ---------- fixtures: one game, a few players ----------
const now = 1e12;
const G = { id: 'g1', home: { id: '2', ab: 'BUF', name: 'Bills', loc: 'Buffalo' }, away: { id: '15', ab: 'MIA', name: 'Dolphins', loc: 'Miami' }, sit: {}, klive: null };
const mkp = (id, full, pos, ab = 'BUF') => ({ id, n: full, full, pos, act: 0, head: '', g: { ab } });
const QB = mkp(1, 'Josh Allen', 'QB'), RB = mkp(2, 'James Cook', 'RB'), WR = mkp(3, 'Khalil Shakir', 'WR'), K = mkp(4, 'Tyler Bass', 'K');
const DST = mkp(-16002, 'Bills D/ST', 'D/ST'), DST_MIA = mkp(-16015, 'Dolphins D/ST', 'D/ST', 'MIA');
const JONES = mkp(5, 'Aaron Jones Sr.', 'RB', 'MIA'), STB = mkp(6, 'Amon-Ra St. Brown', 'WR'), AJB = mkp(7, 'A.J. Brown', 'WR');
const C = { tid: 1, team: 'Team A', tot: 100, oppName: 'Team B', oppTot: 90, mine: true, opp: false };
const XP = ' T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
const TD_PASS = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN.' + XP;
const INT = '(Shotgun) J.Allen pass deep right intended for K.Shakir INTERCEPTED by J.Holland at MIA 20.';
const SACK = 'T.Tagovailoa sacked at MIA 32 for -7 yards (G.Rousseau).';
const PUNT = 'J.Bailey punts 44 yards to BUF 18, fair catch by K.Shakir.';
const clear = () => { M.feed.length = 0; for (const k in M.playRing) delete M.playRing[k]; for (const k in M.drivesCache) delete M.drivesCache[k]; for (const k in M.drivesAt) delete M.drivesAt[k]; };
const top = () => M.feed[0];

// ---------- B4 / SW-04: the right play ----------
test('names: F.Last or the full name; tacklers in "(…)" and "Tackled by …" are not the ball carrier', () => {
  const is = (p, t) => M.playMatches(p, t, G);
  assert.ok(is(RB, 'J.Cook up the middle to BUF 40 for 3 yards (J.Phillips).'));
  assert.ok(is(RB, 'James Cook rush to the left for 9 yards to the BUF 45. Tackled by Jordyn Brooks.'));
  assert.ok(is(JONES, 'Aaron Jones Sr. rush to the left for 4 yards to the MIA 49. Tackled by Ed Oliver.'), 'a suffix in the text');
  assert.ok(!is(JONES, 'De\'Von Achane rush to the middle for 1 yard to the MIA 11. Tackled by Terrel Bernard and DaQuan Jones.'), 'a tackler with the same last name');
  assert.ok(!is(JONES, 'D.Achane up the middle to MIA 11 for 1 yard (T.Bernard; D.Jones).'), 'a tackler in the list');
  assert.ok(!is(JONES, 'D.Jones left end to MIA 30 for 2 yards.'), 'another initial is another player');
  assert.ok(!is(JONES, 'Daniel Jones pass complete to the right for 6 yards.'), 'another first name is another player');
  assert.ok(is(JONES, 'Handoff to Jones for 3 yards.'), 'a bare last name still counts');
  assert.ok(is(RB, 'J.Cook left end for 3 yards. Tackled by D.Jones. PENALTY on BUF-J.Cook, Taunting, 15 yards.') && !is(JONES, 'J.Cook left end for 3 yards. Tackled by D.Jones. PENALTY on BUF-J.Cook, Taunting.'));
  assert.ok(is(STB, 'J.Goff pass short left to A.St. Brown to BUF 30 for 8 yards.') && is(STB, 'Jared Goff pass complete to Amon-Ra St. Brown for 8 yards.'));
  assert.ok(is(AJB, 'J.Hurts pass deep right to A.Brown for 30 yards.') && is(AJB, 'Jalen Hurts pass complete to A.J. Brown for 30 yards.'));
});

test('kind fit: a positive change never takes an incompletion, the catch before it wins (SW-04b)', () => {
  clear();
  M.ringAdd('g1', 'J.Allen pass deep left to K.Shakir to MIA 30 for 34 yards (J.Holland).', now);
  M.ringAdd('g1', 'J.Allen pass incomplete short right to K.Shakir.', now + 25000);
  M.feedChange(WR, 4.4, G, C, now + 30000);
  assert.match(top().play, /for 34 yards/); assert.ok(!top().corr && !top().unmatched);
  clear(); M.ringAdd('g1', 'J.Allen pass incomplete short right to K.Shakir.', now);
  M.feedChange(WR, 1.2, G, C, now + 5000);
  assert.ok(top().play === '' && top().unmatched === true, 'only an incompletion: no play is shown');
  M.feedSettle(now + 100000); assert.ok(top().play === '' && top().corr === true, 'and with no play after 90 s it is a stat correction');
  clear(); M.ringAdd('g1', SACK.replace('T.Tagovailoa', 'J.Allen'), now); M.ringAdd('g1', 'J.Allen spiked the ball to stop the clock.', now + 1);
  M.feedChange(QB, 0.6, G, C, now + 5000);
  assert.strictEqual(top().play, '', 'a sack or a spike explains no gain');
});

test('D/ST: the acting team, not a yard-line mention; the sack, not the punt that followed (SW-04c)', () => {
  clear();
  M.ringAdd('g1', SACK, now); M.ringAdd('g1', PUNT, now + 30000);
  M.feedChange(DST, 1, G, C, now + 35000);
  assert.strictEqual(top().play, SACK);
  assert.ok(!M.playMatches(DST, PUNT, G, 1), 'a plain punt "to BUF 18" is not a defensive play');
  assert.ok(!M.playMatches(DST, 'T.Hill right end to BUF 18 for 4 yards.', G, 1));
  // the offense is known from the drive list: a sack of my own quarterback is the other defense's play
  clear(); M.drivesCache.g1 = [{ ab: 'BUF', plays: [{ t: 'J.Allen sacked at BUF 20 for -6 yards (B.Chubb).' }] }, { ab: 'MIA', plays: [{ t: SACK }] }];
  M.ringAdd('g1', SACK, now); M.ringAdd('g1', 'J.Allen sacked at BUF 20 for -6 yards (B.Chubb).', now + 60000);
  M.feedChange(DST, 1, G, C, now + 65000); assert.strictEqual(top().play, SACK, 'the newer sack was of its own quarterback');
  M.feedChange(DST_MIA, 1, G, C, now + 65000); assert.match(top().play, /J\.Allen sacked/);
  // "RECOVERED by MIA-…" names the team
  const FUM = 'J.Cook up the middle to BUF 40 for 3 yards. FUMBLES (J.Phillips), RECOVERED by MIA-J.Holland at BUF 41.';
  assert.ok(M.playMatches(DST_MIA, FUM, G, 2) && !M.playMatches(DST, FUM, G, 2));
});

test('ring: the Kalshi and the ESPN wording of one play are one play (SW-04d)', () => {
  clear();
  const E = '(Shotgun) J.Allen pass deep middle to K.Shakir to BUF 45 for 18 yards (J.Holland).', KA = 'Josh Allen pass complete to the middle to Khalil Shakir for 18 yards to the BUF 45. Tackled by Jevon Holland.';
  M.ringAdd('g1', E, now, 'e'); M.ringAdd('g1', KA, now + 40000, 'k'); M.ringAdd('g1', KA, now + 41000, 'k');
  assert.strictEqual(M.playRing.g1.length, 1); assert.deepStrictEqual(M.playRing.g1[0].alts, [{ text: KA, src: 'k' }]);
  M.feedChange(QB, 0.72, G, C, now + 1000); M.feedChange(WR, 2.8, G, C, now + 1000);
  assert.strictEqual(M.feed[0].playId, M.feed[1].playId, 'both players carry the same play id');
  M.feedChange(QB, 0.1, G, C, now + 20000);
  assert.strictEqual(M.feed.length, 2, 'more points for the same play within a minute join its row');
  assert.ok(Math.abs(M.feed[1].d - 0.82) < 1e-9 && M.feed[1].t === now + 1000);
  M.feedChange(QB, 0.24, G, C, now + 80000);
  M.feedSettle(now + 81000); assert.ok(top().play === '' && M.feed.length === 3, 'a later change does not get the old play again under its second wording');
  M.feedSettle(now + 175000); assert.ok(top().play === '' && top().corr === true);
  // two plays from the same source with the same yards and spot stay two plays
  clear(); M.ringAdd('g1', 'J.Cook up the middle to BUF 45 for no gain.', now, 'e'); M.ringAdd('g1', 'J.Cook left end to BUF 45 for no gain.', now + 30000, 'e');
  assert.strictEqual(M.playRing.g1.length, 2);
});

test('ring: scoring plays from the drive list are new only while the list is being read; after a gap they are old plays (SW-02)', () => {
  clear(); for (const k in M.playRing) delete M.playRing[k];
  const g = { ...G, id: 'g7' }, dr = t => [{ ab: 'BUF', plays: [{ t, sc: true }] }];
  M.drivesCache.g7 = dr(TD_PASS); M.drivesAt.g7 = now;
  M.ringUpdate(g, now);
  assert.strictEqual(M.matchPlay(WR, g, now + 1000, 7), null, 'first read of the list: the touchdown may be an hour old');
  const TD2 = 'J.Cook up the middle for 5 yards, TOUCHDOWN.' + XP;
  M.drivesCache.g7 = dr(TD2); M.drivesAt.g7 = now + 9000; M.ringUpdate(g, now + 9000);
  assert.strictEqual(M.matchPlay(RB, g, now + 10000, 6.5).text, TD2, 'read 9 s after the previous read: a new play');
  const TD3 = 'J.Allen up the middle for 1 yard, TOUCHDOWN.' + XP;
  M.drivesCache.g7 = dr(TD3); M.drivesAt.g7 = now + 400000; M.ringUpdate(g, now + 400000);
  assert.strictEqual(M.matchPlay(QB, g, now + 401000, 6.1), null, 'the list was not read for minutes');
});

// ---------- B3 / SW-03: negative changes ----------
test('negative changes show their play: interception, lost fumble, kneel; "correction" only with no play', () => {
  clear(); M.ringAdd('g1', INT, now);
  M.feedChange(QB, -2, G, C, now + 5000);
  assert.ok(top().play === INT && !top().corr && !top().td && !top().unmatched);
  M.feedChange(WR, 0.5, G, C, now + 5000); assert.strictEqual(top().play, '', 'the intended receiver gains nothing on an interception');
  clear(); const FUM = 'J.Cook up the middle to BUF 40 for 3 yards. FUMBLES (J.Phillips), RECOVERED by MIA-J.Holland at BUF 41.';
  M.ringAdd('g1', 'J.Cook left end to BUF 37 for 6 yards.', now - 30000); M.ringAdd('g1', FUM, now);
  M.feedChange(RB, 0.6, G, C, now - 20000);
  M.feedChange(RB, -1.7, G, C, now + 5000);
  assert.strictEqual(M.feed.length, 2, 'the fumble is its own row, not folded into the run before it');
  assert.ok(top().play === FUM && !top().corr);
  clear(); M.ringAdd('g1', 'J.Allen kneels to BUF 44 for -1 yards.', now);
  M.feedChange(QB, -0.1, G, C, now + 4000); assert.ok(/kneels/.test(top().play) && !top().corr);
  clear(); M.ringAdd('g1', 'J.Allen pass short left to K.Shakir to BUF 40 for 6 yards.', now);
  M.feedChange(QB, -1, G, C, now + 4000);
  assert.ok(top().play === '' && top().corr === true, 'a completion does not explain lost points');
});

test('D/ST negative: the other offense scoring when it is known, otherwise "allowed", never a correction', () => {
  clear(); const TD_MIA = 'T.Tagovailoa pass short right to T.Hill for 6 yards, TOUCHDOWN. J.Sanders extra point is GOOD.';
  M.ringAdd('g1', TD_MIA, now);
  M.feedChange(DST, -3, G, C, now + 5000);
  assert.ok(top().play === '' && top().allowed === true && !top().corr && !top().unmatched, 'offense unknown: no play is guessed');
  clear(); M.drivesCache.g1 = [{ ab: 'MIA', plays: [{ t: TD_MIA, sc: true }] }, { ab: 'BUF', plays: [{ t: TD_PASS, sc: true }] }];
  M.ringAdd('g1', TD_MIA, now); M.ringAdd('g1', TD_PASS, now + 1000);
  M.feedChange(DST, -3, G, C, now + 5000);
  assert.ok(top().play === TD_MIA && !top().allowed && !top().td, "the other team's touchdown, not its own offense's");
  M.feed.length = 0; M.feedChange(DST, 4, G, C, now + 6000); assert.ok(!top().td && top().play === '', "its own offense's touchdown is not a defensive score");
});

// ---------- B5: touchdowns ----------
test('D/ST touchdown: a pick-six or a fumble return with no team name in the text is a touchdown for that defense (N-03)', () => {
  clear(); const P6 = 'T.Tagovailoa pass short left intended for T.Hill INTERCEPTED by T.Bernard at MIA 30. T.Bernard for 30 yards, TOUCHDOWN.' + XP;
  M.ringAdd('g1', P6, now);
  M.feedChange(DST, 8, G, C, now + 4000);
  assert.ok(top().td === true && top().scorer === true && top().play === P6 && top().playId);
  assert.strictEqual(M.tdRole(DST, P6, G, 'MIA'), 'scorer'); assert.strictEqual(M.tdRole(DST_MIA, P6, G, 'MIA'), null, 'not the defense of the team that threw it');
  assert.strictEqual(M.tdRole(DST, TD_PASS, G, 'BUF'), null);
  clear(); const SF = SACK + ' FUMBLES (G.Rousseau), RECOVERED by BUF-E.Oliver at MIA 30. E.Oliver for 30 yards, TOUCHDOWN.' + XP;
  M.ringAdd('g1', SF, now); M.feedChange(DST, 9, G, C, now + 4000);
  assert.ok(top().td === true && top().scorer === true);
});

test('touchdown items of one play share a play id; the passer is flagged as passer', () => {
  clear(); M.ringAdd('g1', TD_PASS, now);
  M.feedChange(QB, 4.4, G, C, now + 1000); M.feedChange(WR, 7.2, G, C, now + 1000); M.feedChange(K, 1, G, C, now + 1000);
  const [k, wr, qb] = M.feed;
  assert.ok(wr.td && wr.scorer === true && qb.td && qb.scorer === false && k.kind === 'xp' && !k.td);
  assert.ok(wr.playId && wr.playId === qb.playId && wr.playId === k.playId); assert.notStrictEqual(wr.playKey, qb.playKey);
});

test('a touchdown taken back removes or corrects its row, also after more than a minute (N-04)', () => {
  clear(); M.ringAdd('g1', TD_PASS, now);
  M.feedChange(WR, 7.2, G, C, now + 1000); M.feedChange(QB, 4.48, G, C, now + 1000);
  M.feedChange(WR, -7.2, G, C, now + 150000);
  assert.deepStrictEqual(M.feed.map(x => x.id), [QB.id], 'the whole play came off: the row is gone');
  M.feedChange(QB, -4, G, C, now + 150000);
  assert.ok(M.feed.length === 1 && !top().td && top().rev === true && Math.abs(top().d - 0.48) < 1e-9, 'yards kept: the row stays, no longer a touchdown');
  // the reversed text itself is not a touchdown
  const REV = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. The Replay Official reviewed the runner was down by contact ruling, and the play was REVERSED. J.Allen pass short right to K.Shakir to MIA 1 for 11 yards.';
  assert.strictEqual(M.tdRole(WR, REV, G), null);
  clear(); M.ringAdd('g1', REV, now); M.feedChange(WR, 2.1, G, C, now + 1000); assert.ok(!top().td && top().play === REV);
  // a small opposite change within a minute still folds, and a folded touchdown under 4 points is no touchdown row
  clear(); M.ringAdd('g1', TD_PASS, now); M.feedChange(WR, 7.2, G, C, now + 1000); M.feedChange(WR, -6, G, C, now + 20000);
  assert.ok(M.feed.length === 1 && !top().td);
});

// ---------- B2 / SW-02: catch-up after a gap ----------
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
function league(pts) {
  const player = (tid, id) => ({ lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: 'Pat P' + id, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: pts[tid] }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: pts[tid], rosterForCurrentScoringPeriod: { entries: [player(tid, 1000 + tid)] } });
  const teams = [1, 2].map(i => ({ id: i, name: 'Team ' + 'AB'[i - 1], abbrev: 'T' + i, logo: '', owners: [i === 1 ? '{AAAA-1111}' : '{B}'], record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90 } } }));
  return { status: { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name: 'L', scheduleSettings: { playoffTeamCount: 2 }, scoringSettings: { scoringItems: [] } }, teams }, score: { schedule: [{ matchupPeriodId: 5, home: side(1), away: side(2) }] } };
}
let PTS = { 1: 5, 2: 5 };
globalThis.fetch = async url => {
  if (/lm-api-reads/.test(url)) {
    const L = league(PTS);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: [] } });
    if (/scoringPeriodId=/.test(url)) return ok(L.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(L.status);
  }
  if (/site\.api\.espn\.com/.test(url)) return ok({ events: [] });
  if (/kalshi\.com/.test(url)) return ok({ events: [] });
  return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
};
const load = async pts => { if (pts) PTS = pts; net.reset(); await M.kickAll(); return M.buildSnapshot(); };
const start = async pts => { PTS = pts; net.reset(); M.hardReset(); cookies = [{ name: 'espn_s2', value: 's2', domain: '.espn.com' }, { name: 'SWID', value: '{AAAA-1111}', domain: '.espn.com' }]; await M.buildSnapshot(); return load(); };

test('catch-up: a change after a gap in the readings is listed quietly, with no play, no touchdown and no notification', async () => {
  try { fs.unlinkSync(M.ud('feed.json')); } catch {}
  let s = await start({ 1: 5, 2: 5 });
  assert.strictEqual(s.myId, 1); assert.strictEqual(s.feed.length, 0);
  notes.length = 0; M.resetNotes();
  let prev = s; s = await load({ 1: 11.5, 2: 5 }); M.notifyChanges(prev, s);
  assert.ok(s.feed.length === 1 && !s.feed[0].catchup, 'read a moment after the previous read: a normal item');
  assert.strictEqual(notes.length, 1, 'and a normal notification');
  M.ageFeed(100000); notes.length = 0; M.resetNotes();
  prev = s; s = await load({ 1: 26.8, 2: 14.1 }); M.notifyChanges(prev, s, Date.now() + 60000);
  const [a, b] = s.feed;
  for (const x of [a, b]) assert.ok(x.catchup === true && x.play === '' && !x.td && !x.playKey && !x.corr && !x.unmatched, JSON.stringify(x));
  assert.strictEqual(notes.length, 0, 'no desktop notification for old news, not even "you took the lead"');
  prev = s; s = await load({ 1: 26.8, 2: 20.6 }); M.notifyChanges(prev, s, Date.now() + 120000);
  assert.ok(!s.feed[0].catchup, 'the next change is live again'); assert.strictEqual(notes.length, 1);
});

test('catch-up: the first comparison after the feed is restored from disk is a catch-up (app started mid-game)', async () => {
  let s = await start({ 1: 5, 2: 5 });
  s = await load({ 1: 6, 2: 5 });
  M.feedSave(); await M.feedIO();
  const saved = JSON.parse(fs.readFileSync(M.ud('feed.json'), 'utf8'));
  assert.strictEqual(saved.lastAct['1001'], 6);
  s = await start({ 1: 21.3, 2: 5 });   // the app was closed while 15.3 points were scored
  assert.ok(s.feed.length === 2 && s.feed[0].catchup === true && Math.abs(s.feed[0].d - 15.3) < 1e-9 && !s.feed[0].td, 'one quiet item');
  s = await load({ 1: 22.3, 2: 5 });
  assert.ok(s.feed.length === 3 && !s.feed[0].catchup);
});

// ---------- B5 / SW-07: desktop notifications are rate-limited ----------
test('notifications: one per update naming every player, none within 20 s, lead changes at most every 5 minutes, none while focused', () => {
  const snap = (me, op, mp = [], opp = []) => ({ myId: 1, focusId: 1, me: { name: 'Team A', act: me, S: mp.map(([id, act]) => ({ id, n: 'P' + id, act })) }, op: { name: 'Team B', act: op, S: opp.map(([id, act]) => ({ id, n: 'P' + id, act })) } });
  notes.length = 0; M.resetNotes(); M.setWin(null);
  const t = 2e12;
  M.notifyChanges(snap(50, 60, [[1, 5], [2, 5]], [[3, 5]]), snap(68.5, 66, [[1, 11.5], [2, 11]], [[3, 11]]), t);
  assert.strictEqual(notes.length, 1, 'three players, one notification');
  assert.match(notes[0].title, /took the lead/); assert.match(notes[0].body, /P1 \+6\.5, P2 \+6\.0, Team B: P3 \+6\.0/);
  M.notifyChanges(snap(68.5, 66, [[1, 11.5]]), snap(75, 66, [[1, 18]]), t + 5000);
  assert.strictEqual(notes.length, 1, 'nothing within 20 s of the last one');
  M.notifyChanges(snap(69, 66), snap(69, 70), t + 30000);
  assert.strictEqual(notes.length, 1, 'a second lead change within 5 minutes is not announced');
  M.notifyChanges(snap(69, 70, [[1, 18]]), snap(75, 70, [[1, 24]]), t + 40000);
  assert.strictEqual(notes.length, 2); assert.match(notes[1].title, /P1 \+6\.0/);
  M.notifyChanges(snap(75, 70), snap(75, 80), t + 400000);
  assert.strictEqual(notes.length, 3); assert.match(notes[2].title, /fell behind/);
  M.setWin({ isDestroyed: () => false, isFocused: () => true, webContents: { send: noop } });
  M.notifyChanges(snap(75, 80, [[1, 24]]), snap(85, 80, [[1, 34]]), t + 900000);
  assert.strictEqual(notes.length, 3, 'the focused window shows the play itself');
  M.setWin(null);
});

test('a feed item carries the game clock of the change, never an age (DS-08)', () => {
  clear();
  M.feedChange(WR, 1.2, { ...G, state: 'in', period: 2, clock: '4:12' }, C, now);
  assert.strictEqual(top().clk, 'Q2 4:12');
  M.feedChange(RB, 1.2, { ...G, state: 'in', period: 5, clock: '3:05' }, C, now + 1);
  assert.strictEqual(top().clk, 'OT 3:05');
  M.feedChange(QB, 1.2, { ...G, state: 'in', period: 2, clock: '0:00', half: true }, C, now + 2);
  assert.strictEqual(top().clk, 'Half');
  M.feedChange(K, 1, { ...G, state: 'post', period: 4, clock: '0:00' }, C, now + 3);
  assert.strictEqual(top().clk, null, 'a finished game has no clock');
  M.feedChange(DST, 2, { ...G, state: 'in', period: 3, clock: '9:00' }, C, now + 4, true);
  assert.ok(top().catchup && top().clk == null, 'a catch-up item covers a stretch: no clock');
});
