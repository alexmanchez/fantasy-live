// node qa/harness/scenarios/r2-breaker/main-attack.js   (main.js under plain node, electron mocked, fetch stubbed; no network, no real cookies)
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../../../../net');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-br2-'));
let cookies = [], cookieHang = false, readyCb = null; const handlers = {}; const sent = [];
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: (c, d) => sent.push(d) }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  session: { fromPartition: () => ({ cookies: { get: () => cookieHang ? new Promise(() => {}) : Promise.resolve(cookies), on: noop }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(ROOT, 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { buildSnapshot, kickAll, loadCfg, resetLeagueData, SRC, tick, LOOPS, feed, lastAct, histMem, cfgPatch, ud,
  state: () => ({ busy, epoch, seq, feedPrimed, focusTid, cfg: { ...cfg } }),
  focus: v => { focusTid = v; },
  hardReset: () => { resetLeagueData('test'); nflC = null; kalC = null; for (const k in SRC) Object.assign(SRC[k], { ok: true, lastOk: null, err: null }); curSwid = null; feedPrimed = true; feedWeek = null; for (const k in histMem) delete histMem[k]; },
  stop: () => { loopsOn = false; clearTimeout(timer); for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(ROOT); m._compile(src, file);
const M = m.exports; Module.prototype.require = orig;

const ck = swid => [{ name: 'espn_s2', value: 's2', domain: '.espn.com' }, { name: 'SWID', value: swid, domain: '.espn.com' }];
const SWID = '{AAAA-1111}';
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = status => ({ ok: false, status, headers: { get: () => null }, json: async () => ({}) });
function league({ pts = [0, 5, 6, 7, 8], bye = false, name = 'L' } = {}) {
  const player = (tid, id, nm) => ({ lineupSlotId: 0, playerPoolEntry: { appliedStatTotal: 0, player: { id, fullName: nm, defaultPositionId: 3, proTeamId: 6, stats: [{ scoringPeriodId: 5, statSourceId: 0, appliedTotal: pts[tid] }] } } });
  const side = tid => ({ teamId: tid, totalPointsLive: pts[tid], winProbability: 0.5, rosterForCurrentScoringPeriod: { entries: [player(tid, 1000 + tid, `Pat Player${tid}`)] } });
  const teams = [1, 2, 3, 4].map(id => ({ id, name: 'Team ' + id, abbrev: 'T' + id, logo: '', owners: [id === 1 ? SWID : '{OTHER-' + id + '}'], record: { overall: { wins: 1, losses: 1, pointsFor: 100, pointsAgainst: 90, streakType: 'WIN', streakLength: 1 } } }));
  const status = { scoringPeriodId: 5, status: { currentMatchupPeriod: 5 }, settings: { name, scheduleSettings: { playoffTeamCount: 4 }, scoringSettings: { scoringItems: [] } }, teams };
  const schedule = bye ? [{ matchupPeriodId: 5, home: side(1) }, { matchupPeriodId: 5, home: side(2), away: side(3) }] : [{ matchupPeriodId: 5, home: side(1), away: side(2) }, { matchupPeriodId: 5, home: side(3), away: side(4) }];
  return { status, score: { schedule } };
}
const mode = { fantasy: null, nfl: { events: [] }, kalshi: { events: [] }, delay: 0, htmlFor: null };
let fetchCount = 0;
globalThis.fetch = async url => {
  fetchCount++;
  if (mode.delay) await new Promise(r => setTimeout(r, mode.delay));
  if (/site\.api\.espn\.com/.test(url)) return ok(mode.nfl);
  if (/kalshi\.com/.test(url)) { if (mode.hangKalshi) return new Promise(() => {}); return ok(mode.kalshi); }
  if (/lm-api-reads/.test(url)) {
    const f = mode.fantasy;
    if (mode.htmlFor && mode.htmlFor.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => { throw new SyntaxError('Unexpected token < in JSON'); } };
    if (typeof f === 'number') return bad(f);
    if (!f) return bad(404);
    if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: [] } });
    if (/scoringPeriodId=/.test(url)) return ok(f.score);
    if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(f.status);
    if (/mMatchup/.test(url)) return ok({ schedule: f.score.schedule, teams: f.status.teams, settings: f.status.settings, scoringPeriodId: 5, status: f.status.status });
  }
  return bad(404);
};
const out = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function fresh(f, swid = SWID) { net.reset(); M.hardReset(); mode.fantasy = f; mode.delay = 0; mode.htmlFor = null; cookies = swid ? ck(swid) : []; cookieHang = false; }
const load = async () => { await M.kickAll(); return M.buildSnapshot(); };
const brief = s => `auth=${s.auth} needLogin=${s.needLogin} stale=${s.stale} bye=${s.bye} needTeam=${s.needTeam} me=${!!s.me} league=${s.league ? s.league.length : 'none'} standings=${s.standings ? s.standings.length : 'none'} teams=${s.teams ? s.teams.length : 'none'} errors=${JSON.stringify(s.errors)} espn=${JSON.stringify({ ok: s.sources.espn.ok, err: s.sources.espn.err })}`;
const unh = []; process.on('unhandledRejection', e => unh.push(String(e && e.message)));

(async () => {
  readyCb(); M.stop();
  // M1 ESPN answers 200 with a body that is not a league (mStatus view) after a good load
  fresh(league()); let s = await load(); out('M0 good      ', brief(s));
  const good = league();
  mode.fantasy = { status: { messages: ['maintenance'] }, score: good.score }; await sleep(5);
  // force meta refresh
  await M.LOOPS.meta.go(); await M.LOOPS.score.go(); s = await M.buildSnapshot(); out('M1 mStatus 200 w/o teams after a good load:', brief(s));
  // M2 score view 200 with an empty schedule
  fresh(league()); await load(); mode.fantasy = { status: good.status, score: {} }; await M.LOOPS.score.go(); s = await M.buildSnapshot(); out('M2 mScoreboard 200 {} after a good load:', brief(s));
  fresh(league()); mode.fantasy = { status: good.status, score: { schedule: [] } }; s = await load(); out('M2b first load, schedule []:', brief(s));
  // M3 HTML 200 for the score view
  fresh(league()); await load(); mode.htmlFor = /scoringPeriodId=/; await M.LOOPS.score.go(); s = await M.buildSnapshot(); out('M3 HTML in score view:', brief(s));
  fresh(league()); mode.htmlFor = /./; s = await load(); out('M3b HTML everywhere on first load:', brief(s));
  // M4 cookies vanish mid-session, come back, other account
  fresh(league()); await load(); cookies = []; s = await M.buildSnapshot(); out('M4 cookies gone:', brief(s));
  cookies = ck(SWID); s = await M.buildSnapshot(); out('M4b cookies back (same account), no new fetch yet:', brief(s), 'seq', s.seq);
  cookies = ck('{BBBB-2222}'); s = await M.buildSnapshot(); out('M4c other account:', brief(s));
  // M5 league change while requests in flight
  fresh(league({ name: 'OLD' })); mode.delay = 200; const kick = M.kickAll(); await sleep(60);
  handlers['cfg:set']({}, { leagueId: 777 }); mode.fantasy = league({ name: 'NEW' }); await kick; mode.delay = 0;
  s = await M.buildSnapshot(); out('M5 league changed during in-flight load, snapshot right after:', brief(s), 'leagueName=', s.leagueName, 'leagueId=', s.leagueId);
  await load(); s = await M.buildSnapshot(); out('M5b after reload:', brief(s), 'leagueName=', s.leagueName); M.stop();
  handlers['cfg:set']({}, { leagueId: 1330096 }); M.stop();
  // M7 config files
  const cfgp = path.join(userData, 'config.json');
  const tryCfg = (label, body) => { fs.writeFileSync(cfgp, body); M.loadCfg(); out('M7', label.padEnd(34), JSON.stringify(M.state().cfg)); };
  tryCfg('truncated JSON', '{"leagueId": 4242, "season": 2025, "teamI');
  tryCfg('empty file', '');
  tryCfg('null', 'null');
  tryCfg('array', '[1,2]');
  tryCfg('valid: league 4242 refresh 30', JSON.stringify({ leagueId: 4242, refresh: 30, teamId: 3, notify: false }));
  tryCfg('valid: refresh 9', JSON.stringify({ leagueId: 4242, refresh: 9 }));
  tryCfg('wrong types', JSON.stringify({ leagueId: { a: 1 }, refresh: [], teamId: '3', season: '2024' }));
  tryCfg('huge numbers', JSON.stringify({ leagueId: 1e300, refresh: 1e300, teamId: -1 }));
  fs.writeFileSync(cfgp, JSON.stringify({ leagueId: 4242, refresh: 30 })); M.loadCfg();
  fs.writeFileSync(cfgp, JSON.stringify({ leagueId: 1330096 })); M.loadCfg();
  // M8 feed.json shapes, then a point change
  const feedp = path.join(userData, 'feed.json');
  async function feedCase(label, feedBody) {
    fresh(league()); M.state(); fs.writeFileSync(feedp, feedBody); let r = 'ok';
    try { await load(); } catch (e) { r = 'THROW ' + e.message; }
    mode.fantasy = league({ pts: [0, 8, 6, 7, 8] }); let s2;
    try { s2 = await load(); r += ' | change: feed=' + (s2.feed && s2.feed.length) + ' errors=' + JSON.stringify(s2.errors); } catch (e) { r += ' | change THROW ' + e.message; }
    out('M8', label.padEnd(26), r, '| seq', M.state().seq);
  }
  const wk = { week: 5, league: 1330096, season: M.state().cfg.season };
  await feedCase('truncated', '{"week":5,"league":13');
  await feedCase('feed:[null]', JSON.stringify({ ...wk, feed: [null], lastAct: { 1001: 5 } }));
  await feedCase('feed:"abc"', JSON.stringify({ ...wk, feed: 'abc', lastAct: {} }));
  await feedCase('feed:{}', JSON.stringify({ ...wk, feed: {}, lastAct: {} }));
  await feedCase('lastAct:"xyz"', JSON.stringify({ ...wk, feed: [], lastAct: 'xyz' }));
  await feedCase('item w/o fields', JSON.stringify({ ...wk, feed: [{ t: 'x' }], lastAct: {} }));
  // M9 history jsonl
  const hd = path.join(userData, 'history'); fs.mkdirSync(hd, { recursive: true });
  const hk = `${M.state().cfg.season}-1330096-1-w5-espn`;
  async function histCase(label, body) {
    fresh(league()); for (const k in M.histMem) delete M.histMem[k]; fs.writeFileSync(path.join(hd, hk + '.jsonl'), body);
    let r = ''; try { const s = await load(); r = 'hist=' + (s.hist && s.hist.length) + ' errors=' + JSON.stringify(s.errors); } catch (e) { r = 'THROW ' + e.message; }
    out('M9', label.padEnd(26), r);
  }
  await histCase('half-written last line', '{"t":1,"wp":0.5,"me":1,"op":2}\n{"t":2,"wp":0.5,"me":1');
  await histCase('null line', '{"t":1,"wp":0.5,"me":1,"op":2}\nnull\n');
  await histCase('number line', '7\n');
  await histCase('string line', '"x"\n');
  await histCase('NaN-ish values', '{"t":"a","wp":"b","me":null,"op":null}\n');
  fs.unlinkSync(path.join(hd, hk + '.jsonl'));
  // M10 first snapshot after a long gap (sleep/resume): one feed item with the whole gap
  fresh(league()); await load(); mode.fantasy = league({ pts: [0, 5, 6, 7, 8] });
  const realNow = Date.now; const base = realNow(); Date.now = () => base + 3 * 3600e3;
  mode.fantasy = league({ pts: [0, 14, 6, 7, 8] }); s = await load(); Date.now = realNow;
  out('M10 after 3 h gap: feed items', s.feed.length, 'newest t is', s.feed[0] ? new Date(s.feed[0].t).toISOString().slice(11, 19) : '-', 'd=', s.feed[0] && s.feed[0].d, 'sources.espn.lastOk age ms', s.sources.espn.lastOk && (base + 3 * 3600e3 - s.sources.espn.lastOk));
  // M11 snapshot key sets per state (what the renderer must tolerate)
  const keys = s0 => Object.keys(s0).sort().join(',');
  fresh(league()); out('M11 good keys     ', keys(await load()));
  fresh(league(), null); out('M11 signedOut keys', keys(await load()));
  fresh(league(), '{X}'); out('M11 needTeam keys ', keys(await load()));
  fresh(500); out('M11 error keys    ', keys(await load()));
  out('M11 tick-catch snapshot has only seq,t,errors,games (inferred from main.js:~844): no sources/auth');
  // M12 rapid forced ticks
  fresh(league()); await load(); const f0 = fetchCount; sent.length = 0;
  await Promise.all(Array.from({ length: 30 }, () => M.tick(true))); await sleep(600);
  out('M12 30 forced ticks: fetch calls', fetchCount - f0, 'snapshots sent', sent.length, 'seqs', sent.map(x => x.seq).join(','));
  // M13 BR-06: Kalshi never answers at launch; ESPN fine. The tick must not wait for it.
  fresh(league()); mode.hangKalshi = true; M.kickAll(); await sleep(400);
  { const t = Date.now(); s = await M.buildSnapshot(); out('M13 Kalshi hanging: buildSnapshot took', Date.now() - t, 'ms;', brief(s), '| kalshi source', JSON.stringify(s.sources.kalshi)); }
  mode.hangKalshi = false;
  // M6 tick never completes if cookies.get never resolves
  fresh(league()); cookieHang = true; M.state(); const p = M.tick(); let done = false; p.then(() => done = true); await sleep(300);
  out('M6 espnCookies() hangs: tick finished?', done, 'busy=', M.state().busy, '; second tick(true) while busy returns:', await Promise.race([M.tick(true).then(() => 'returned'), sleep(200).then(() => 'timeout')]));
  cookieHang = false; await sleep(50); out('   after cookies recover, busy still', M.state().busy, '(stuck forever = no snapshot ever again)');
  // reset module state for later tests
  M.stop();
  M.stop(); await sleep(100);
  out('unhandledRejections:', unh.length, unh.slice(0, 3));
  process.exit(0);
})().catch(e => { console.log('FATAL', e.stack); process.exit(1); });
