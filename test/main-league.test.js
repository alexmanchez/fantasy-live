'use strict';
// Any-league readiness through the real main.js (CO-01, CO-05, CO-02, CO-09, CO-14, CO-15): electron mocked, fetch stubbed, synthetic
// "Team A".."Team D" league. The loader is the one in main-snapshot.test.js.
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
  hardReset: () => { for (const k in LOOPS) { const L = LOOPS[k]; clearTimeout(L.timer); L.busy = false; L.rerun = false; L.id++; } faSeen = 0; resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null, fails: 0, failAt: 0 }); ckDirty(); curSwid = null; feedPrimed = true; },
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports;
Module.prototype.require = orig;

const ck = swid => [{ name: 'espn_s2', value: 'secret-s2', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const SWID = '{AAAA-1111}';
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = status => ({ ok: false, status, headers: { get: () => null }, json: async () => ({}) });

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
const kickIn = days => Date.now() + days * 86400000;

// One player entry. slot: lineupSlotId; pos: defaultPositionId; el: ESPN eligibleSlots; pts / proj: this week's actual / projected.
const P = (slot, id, pos, { el, pts, proj = 10, sp = 5, out } = {}) => ({ lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: 'Pat Player' + id, defaultPositionId: pos, proTeamId: 6, ...(el ? { eligibleSlots: el } : {}), ...(out ? { injuryStatus: out } : {}),
  stats: [...(pts != null ? [{ scoringPeriodId: sp, statSourceId: 0, appliedTotal: pts }] : []), { scoringPeriodId: sp, statSourceId: 1, appliedTotal: proj }] } } });
const LB = [10, 15, 20, 21];
// Team A (mine): QB in QB, a QB in OP (superflex), an RB in RB/WR, a TE in WR/TE, a linebacker in LB and one in slot 24 (unknown),
// and on the bench a QB projected above both QB starters, an RB above the RB/WR starter and a linebacker above the LB starter.
function league({ sp = 5, mp = 5, mps, playoffTeamCount = 4, ties = 0, pts, scoringType, drafted, own = [1], names, members } = {}) {
  const mine = [P(0, 101, 1, { proj: 20, sp }), P(7, 102, 1, { proj: 18, sp }), P(3, 103, 2, { proj: 9, sp }), P(5, 104, 4, { proj: 8, sp }), P(10, 105, 11, { el: LB, proj: 6, sp }), P(24, 106, 11, { el: LB, proj: 5, sp }),
    P(20, 111, 1, { proj: 25, sp }), P(20, 112, 2, { proj: 15, sp }), P(20, 113, 11, { el: LB, proj: 11, sp })];
  const theirs = id => [P(0, id * 10, 1, { proj: 20, sp, pts: pts && pts[id] }), P(7, id * 10 + 1, 1, { proj: 15, sp })];
  const side = (tid, ents) => ({ teamId: tid, ...(pts ? { totalPointsLive: pts[tid] } : {}), rosterForCurrentScoringPeriod: { entries: ents } });
  const SWID_ = '{AAAA-1111}';
  const teams = [1, 2, 3, 4].map(id => ({ id, name: names ? names[id - 1] : 'Team ' + 'ABCD'[id - 1], abbrev: 'T' + id, logo: '', owners: [own.includes(id) ? SWID_ : '{OTHER-' + id + '}'], record: { overall: { wins: 3, losses: 1, ties: id === 1 ? ties : 0, pointsFor: 400, pointsAgainst: 380, streakType: 'WIN', streakLength: 1 } } }));
  const ss = { playoffTeamCount, ...(mps ? { matchupPeriods: mps } : {}) };
  const status = { scoringPeriodId: sp, status: { currentMatchupPeriod: mp }, settings: { name: 'Test League', scheduleSettings: ss, rosterSettings: { lineupSlotCounts: { 0: 1, 7: 1, 3: 1, 5: 1, 10: 1, 24: 1, 20: 3 } }, scoringSettings: { scoringItems: [], ...(scoringType ? { scoringType } : {}) }, ...(drafted === false ? { draftSettings: { date: 1788000000000 } } : {}) }, teams,
    ...(drafted != null ? { draftDetail: { drafted, inProgress: false } } : {}), ...(members ? { members } : {}) };
  const schedule = [{ matchupPeriodId: mp, home: side(1, mine), away: side(2, theirs(2)) }, { matchupPeriodId: mp, home: side(3, theirs(3)), away: side(4, theirs(4)) }];
  return { status, score: { schedule } };
}
const pre = (sp = 5, days = 1) => [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: { [sp]: [{ date: kickIn(days), homeProTeamId: 6, awayProTeamId: 28 }] } }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: { [sp]: [{ date: kickIn(days), homeProTeamId: 6, awayProTeamId: 28 }] } }];

test('CO-01: superflex, RB/WR, WR/TE, IDP and unknown-slot starters are in the lineup with their slot names', async () => {
  fresh(league()); mode.pro = pre();
  const s = await load();
  assert.deepStrictEqual(s.me.S.map(x => x.slotName), ['QB', 'OP', 'RB/WR', 'WR/TE', 'LB', 'Slot 24']);
  assert.ok(s.me.S.every(x => x.slotName), 'no starter has an empty slot name');
  assert.strictEqual(s.me.S.find(x => x.id === 105).pos, 'LB', 'a defender\'s position comes from his ESPN eligible slots');
  assert.strictEqual(s.op.S[1].slotName, 'OP');
});

test('CO-05: start/sit advice covers the superflex, RB/WR and IDP slots', async () => {
  fresh(league()); mode.pro = pre();
  const s = await load();
  const swaps = s.alerts.filter(a => a.kind === 'swap').map(a => [a.n, a.over, a.slot]);
  const nm = id => 'P. Player' + id;
  assert.ok(swaps.some(([n, over, slot]) => n === nm(111) && over === nm(102) && slot === 'OP'), JSON.stringify(swaps));
  assert.ok(swaps.some(([n, over, slot]) => n === nm(112) && over === nm(103) && slot === 'RB/WR'), JSON.stringify(swaps));
  assert.ok(swaps.some(([n, over, slot]) => n === nm(113) && over === nm(105) && slot === 'LB'), 'IDP through ESPN eligibleSlots: ' + JSON.stringify(swaps));
  assert.ok(!swaps.some(([, over]) => over === nm(106)), 'no advice for a slot nobody on the bench is listed for');
});

test('CO-02 / CO-09: a two-week matchup in its first week: week label, weeks left, and the second week in the projection', async () => {
  // matchup period 14 = NFL weeks 14 and 15; this is week 14 and every starter is done (0 points left this week)
  fresh(league({ sp: 14, mp: 14, mps: { 14: [14, 15] }, pts: { 1: 100, 2: 90, 3: 80, 4: 70 } })); mode.pro = pre(14, -1);   // played yesterday: final
  const s = await load();
  assert.strictEqual(s.week, 14); assert.strictEqual(s.matchupPeriod, 14); assert.deepStrictEqual(s.mpWeeks, [14, 15]); assert.strictEqual(s.weeksLeft, 1);
  assert.ok(s.wp > 0.05 && s.wp < 0.95, `not decided after week one (${s.wp})`);
  assert.ok(s.me.live > s.me.act + 50, 'the projection carries a second week');
  // week 15 (the last week of the period): nothing left to add
  fresh(league({ sp: 15, mp: 14, mps: { 14: [14, 15] } }));
  const t = await load();
  assert.strictEqual(t.week, 15, 'the header week is the NFL week'); assert.strictEqual(t.matchupPeriod, 14); assert.strictEqual(t.weeksLeft, 0);
});

test('CO-14 / CO-15: the record carries ties; playoffTeamCount 0 is no playoffs', async () => {
  fresh(league({ ties: 1, playoffTeamCount: 0 }));
  const s = await load();
  assert.strictEqual(s.me.rec, '3-1-1'); assert.strictEqual(s.op.rec, '3-1');
  assert.strictEqual(s.playoff, 0);
});

// ---------- round 3: league types, the draft, several teams, same names, an unknown schedule ----------
test('AL-02: a head-to-head points league (or one with no scoringType) has its matchup; other kinds say what they are and draw none', async () => {
  for (const t of [undefined, 'H2H_POINTS']) {
    fresh(league({ scoringType: t })); mode.pro = pre();
    const s = await load();
    assert.ok(s.me && s.op, String(t)); assert.strictEqual(s.leagueType, undefined);
  }
  for (const t of ['TOTAL_POINTS', 'H2H_CATEGORY', 'ROTO']) {
    fresh(league({ scoringType: t })); mode.pro = pre();
    const s = await load();
    assert.strictEqual(s.leagueType, t);
    assert.ok(!s.me && !s.op, t + ': no matchup drawn from points the league does not score');
    assert.strictEqual(s.bye, false, t + ': not called a bye week'); assert.strictEqual(s.season, null, 'no season simulation');
    assert.strictEqual(s.myId, 1, 'the team is still known'); assert.strictEqual(s.teams.length, 4);
  }
});

test('AL-10: before the draft there is no matchup and no simulation, and the draft time is passed on', async () => {
  fresh(league({ drafted: false })); mode.pro = pre();
  let s = await load();
  assert.deepStrictEqual(s.predraft, { at: 1788000000000 }); assert.ok(!s.me); assert.strictEqual(s.bye, false); assert.strictEqual(s.season, null);
  fresh(league({ drafted: true })); mode.pro = pre();
  s = await load();
  assert.strictEqual(s.predraft, undefined); assert.ok(s.me);
});

test('AL-07: a login that manages two teams is asked which one (no silent lowest id); a pick settles it', async () => {
  fresh(league({ own: [2, 4] })); mode.pro = pre();
  let s = await load();
  assert.strictEqual(s.myId, null); assert.strictEqual(s.needTeam, true); assert.deepStrictEqual(s.ownTeams, [2, 4]);
  await handlers['cfg:set']({}, { teamId: 4 });
  s = await M.buildSnapshot();
  assert.strictEqual(s.myId, 4); assert.strictEqual(s.needTeam, false); assert.strictEqual(s.ownTeams, undefined);
  await handlers['cfg:set']({}, { teamId: 0 });
  fresh(league({ own: [3] })); mode.pro = pre();
  s = await load();
  assert.strictEqual(s.myId, 3, 'one owned team is still found by itself'); assert.strictEqual(s.ownTeams, undefined);
});

test('AL-11: teams with the same name carry their manager\'s display name (from mTeam members), the others do not', async () => {
  const members = [{ id: '{OTHER-2}', displayName: 'manager_two' }, { id: '{OTHER-3}', displayName: 'manager_three' }, { id: '{AAAA-1111}', displayName: 'me_myself' }];
  fresh(league({ names: ['Team A', 'Same Name', 'Same Name', 'Team D'], members })); mode.pro = pre();
  const s = await load();
  assert.deepStrictEqual(s.teams.map(t => t.mgr), [undefined, 'manager_two', 'manager_three', undefined]);
});

test('MC-10: with no pro schedule a starter whose game is not on the scoreboard is unknown, not on bye: projection kept, no bye alert', async () => {
  fresh(league()); mode.pro = null;   // the schedule request answers with no teams
  let s = await load();
  assert.ok(s.me.S.every(p => p.g.state === 'PRE' && p.g.unk === true && p.g.frac === 1), JSON.stringify(s.me.S.map(p => p.g)));
  assert.ok(s.me.S[0].live > 0, 'the projection is kept');
  assert.ok(!s.alerts.some(a => a.kind === 'bye'), 'no "on bye" alert');
  // a known schedule without a game that week is still a bye
  fresh(league()); mode.pro = [{ id: 6, abbrev: 'DAL', proGamesByScoringPeriod: {} }, { id: 28, abbrev: 'WSH', proGamesByScoringPeriod: {} }];
  s = await load();
  assert.ok(s.me.S.every(p => p.g.state === 'BYE'));
  assert.ok(s.alerts.some(a => a.kind === 'bye'));
});

test('AL-08: an IDP league is told that defensive players are not in the free-agent list; an offence-only league is not', async () => {
  fresh(league()); mode.pro = pre(); mode.fa = { players: [] };
  let s = await load();
  assert.deepStrictEqual(s.fa.unlisted, ['defensive players']);
  const L = league(); L.status.settings.rosterSettings.lineupSlotCounts = { 0: 1, 2: 2, 4: 2, 18: 1, 19: 1, 20: 3 };
  fresh(L); mode.pro = pre(); s = await load();
  assert.deepStrictEqual(s.fa.unlisted, ['punters', 'head coaches']);
  const O = league(); O.status.settings.rosterSettings.lineupSlotCounts = { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 6 };
  fresh(O); mode.pro = pre(); s = await load();
  assert.strictEqual(s.fa.unlisted, undefined);
});
