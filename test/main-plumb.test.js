'use strict';
// Round 3, wave 4 (reliability) through the real main.js: electron mocked, fetch stubbed, no league needed. Props cadence and the memory of
// a series Kalshi has not listed yet (RL-01), the NFL scoreboard's second host on a timeout (RL-03), atomic writes, the accuracy backup and
// no rewrite of unchanged files (RL-04, RL-05), the renderer-crash rule (RL-06), the quiet mid-week pace and the health line.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-plumb-'));
fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 100, season: 0 }));
let readyCb = null;
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
  ipcMain: { handle: noop },
  session: { fromPartition: () => ({ cookies: { get: async () => [], on: noop }, clearStorageData: async () => {} }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }, net: { isOnline: () => true }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.join(__dirname, '..', 'main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { propTtl, propsForGame, propCache, nflJSON, nflState: () => ({ nflHost, nflDown }), nflReset: () => { nflHost = 0; nflDown = 0; }, quiet, setNfl: v => { nflC = v && { t: Date.now(), v }; },
  accStore, accReset: () => { accS = null; }, atomicWrite, feedSave, feedIdle: () => feedIO, sendSnap, lastIdle: () => lastIO, lastReset: () => { lastWrite = 0; writtenKey = ''; }, lastDue: () => { lastWrite = 0; }, setWin: w => { win = w; },
  goneRule, GONE_PAUSE_MS, GONE_HOUR, healthLine, logNetStats, health, ud,
  stop: () => { loopsOn = false; clearTimeout(timer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports;
Module.prototype.require = orig;
readyCb(); M.stop();

const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = status => ({ ok: false, status, headers: { get: () => null }, json: async () => ({}) });
const netErr = code => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('socket'), { code }) });
const H = 3600000, now = Date.now();

test('RL-01: the props pace follows the time to kickoff; live games keep 15 s (60 s for free agents only)', () => {
  assert.strictEqual(M.propTtl(true, false, now - H, now), 15000, 'live: never slower');
  assert.strictEqual(M.propTtl(true, true, now - H, now), 60000);
  assert.strictEqual(M.propTtl(false, false, now + 2 * H, now), 60000, 'within 3 hours of kickoff');
  assert.strictEqual(M.propTtl(false, false, now + 3 * H, now), 60000, 'exactly 3 hours: still the near pace');
  assert.strictEqual(M.propTtl(false, false, now + 3 * H + 1000, now), 300000);
  assert.strictEqual(M.propTtl(false, false, now + 24 * H, now), 300000);
  assert.strictEqual(M.propTtl(false, false, now + 24 * H + 1000, now), 900000, 'days away');
  assert.strictEqual(M.propTtl(false, false, null, now), 60000, 'no known kickoff: as before');
  assert.strictEqual(M.propTtl(false, true, now + 2 * H, now), 300000, 'free agents only: never faster than 5 minutes before kickoff');
  assert.strictEqual(M.propTtl(false, true, now + 48 * H, now), 900000);
});

test('RL-01: a series Kalshi answers 404 for is not asked again for 15 minutes (2 within 3 hours of kickoff); listed ones still refresh', async () => {
  const asked = [];
  net.reset();
  globalThis.fetch = async url => { const ser = /events\/(KXNFL[A-Z]+)-/.exec(url)[1]; asked.push(ser); return ser === 'KXNFLTD' ? ok({ event: { markets: [] } }) : bad(404); };
  const sfx = '27JAN03AAABBB', far = Date.now() + 4 * 86400000;
  await M.propsForGame(sfx, 0, far);
  const n1 = asked.length;
  assert.ok(n1 >= 7, 'every series asked once: ' + n1);
  const miss = M.propCache[sfx].miss;
  assert.ok(Object.keys(miss).length === n1 - 1 && !('KXNFLTD' in miss));
  for (const t of Object.values(miss)) assert.ok(t - Date.now() > 14 * 60000 && t - Date.now() <= 15 * 60000);
  asked.length = 0;
  await M.propsForGame(sfx, 0, far);
  assert.deepStrictEqual(asked, ['KXNFLTD'], 'only the listed series is asked again');
  // near kickoff a missing series is looked for again after 2 minutes
  const near = Date.now() + H;
  delete M.propCache[sfx]; asked.length = 0;
  await M.propsForGame(sfx, 0, near);
  for (const t of Object.values(M.propCache[sfx].miss)) assert.ok(t - Date.now() > 100000 && t - Date.now() <= 120000);
  // once the remembered time has passed, the series is asked again
  for (const k of Object.keys(M.propCache[sfx].miss)) M.propCache[sfx].miss[k] = Date.now() - 1;
  asked.length = 0;
  await M.propsForGame(sfx, 0, near);
  assert.strictEqual(asked.length, n1);
  // a 500 is not "not listed": asked again next time
  globalThis.fetch = async () => bad(500); delete M.propCache[sfx];
  await M.propsForGame(sfx, 0, far);
  assert.deepStrictEqual(M.propCache[sfx].miss, {});
});

test('RL-03: when the scoreboard host stops answering, the second failed call in a row tries the other host once, and stays there', async () => {
  const ro = { ...net.opts }; Object.assign(net.opts, { retryMinMs: 1, retryMaxMs: 2 });
  const hits = []; let mainDown = true, altDown = false;
  globalThis.fetch = async url => { const h = new URL(url).host; hits.push(h); if (h === 'site.api.espn.com' ? mainDown : altDown) throw netErr('UND_ERR_CONNECT_TIMEOUT'); return ok({ events: [] }); };
  net.reset(); M.nflReset();
  await assert.rejects(M.nflJSON('scoreboard', 1000, 1), e => e.net === true);
  assert.ok(hits.every(h => h === 'site.api.espn.com'), 'one failed call: the first host only (with its retry)');
  hits.length = 0;
  assert.deepStrictEqual(await M.nflJSON('scoreboard', 1000, 1), { events: [] });
  assert.strictEqual(hits[hits.length - 1], 'site.web.api.espn.com'); assert.strictEqual(hits.filter(h => h === 'site.web.api.espn.com').length, 1, 'one attempt at the other host');
  assert.deepStrictEqual(M.nflState(), { nflHost: 1, nflDown: 0 });
  hits.length = 0; await M.nflJSON('scoreboard', 1000, 1);
  assert.deepStrictEqual(hits, ['site.web.api.espn.com'], 'the host that answers is asked first');
  // both down: one extra attempt per call at most, and the first host's failure is reported
  altDown = true; net.reset(); M.nflReset(); hits.length = 0;
  await assert.rejects(M.nflJSON('scoreboard', 1000, 1));
  await assert.rejects(M.nflJSON('scoreboard', 1000, 1), e => e.code === 'UND_ERR_CONNECT_TIMEOUT');
  assert.strictEqual(hits.filter(h => h === 'site.web.api.espn.com').length, 1);
  assert.strictEqual(M.nflState().nflHost, 0, 'nothing answered: no switch');
  // an HTTP 404 is an answer: no fallback
  altDown = false; mainDown = false; net.reset(); M.nflReset(); hits.length = 0;
  globalThis.fetch = async url => { hits.push(new URL(url).host); return bad(404); };
  for (let i = 0; i < 3; i++) await assert.rejects(M.nflJSON('summary?event=1', 1000), e => e.status === 404);
  assert.ok(hits.every(h => h === 'site.api.espn.com'));
  Object.assign(net.opts, ro);
});

test('RL-04: accuracy.json: a cut-off file is read from its .bak; with no good copy it is kept as .bad, never overwritten by an empty record', async () => {
  const f = M.ud('accuracy.json');
  const rec = { v: 1, done: [], pending: {} }, good = JSON.stringify(rec);
  for (const n of [f, f + '.bak', f + '.bad', f + '.tmp']) fs.rmSync(n, { force: true });
  await M.atomicWrite(f, good, true); await M.atomicWrite(f, good, true);
  assert.ok(fs.existsSync(f) && fs.existsSync(f + '.bak') && !fs.existsSync(f + '.tmp'), 'written by rename, the previous file kept as .bak');
  fs.writeFileSync(f, good.slice(0, 7));   // cut off mid-write
  M.accReset(); assert.deepStrictEqual(M.accStore(), require('../acclog').clean(rec), 'the record of the .bak');
  assert.ok(!fs.existsSync(f), 'read from the .bak; the cut file moved away so the next save cannot make it the .bak');
  assert.strictEqual(fs.readFileSync(f + '.bad', 'utf8'), good.slice(0, 7)); assert.strictEqual(fs.readFileSync(f + '.bak', 'utf8'), good);
  fs.rmSync(f + '.bad'); fs.writeFileSync(f, good.slice(0, 7));
  fs.writeFileSync(f + '.bak', '{"broken');
  M.accReset(); const s = M.accStore();
  assert.ok(s && typeof s === 'object', 'starts empty');
  assert.ok(!fs.existsSync(f), 'the unreadable file was moved away'); assert.strictEqual(fs.readFileSync(f + '.bad', 'utf8'), good.slice(0, 7), 'kept as .bad');
  M.accReset(); fs.rmSync(f + '.bad', { force: true }); fs.rmSync(f + '.bak', { force: true });
  M.accStore(); assert.ok(!fs.existsSync(f + '.bad'), 'no file at all: a first run, nothing to keep');
});

test('RL-05: feed.json is written atomically and only when its content changed', async () => {
  const f = M.ud('feed.json');
  fs.rmSync(f, { force: true });
  M.feedSave(); await M.feedIdle();
  const t1 = fs.statSync(f).mtimeMs; fs.utimesSync(f, new Date(1000), new Date(1000));
  M.feedSave(); await M.feedIdle();
  assert.strictEqual(fs.statSync(f).mtimeMs, 1000, 'same content: not rewritten');
  assert.ok(t1 > 1000 && !fs.existsSync(f + '.tmp'));
});

test('RL-05: last.json is not rewritten when the snapshot has not changed; a change is written', async () => {
  const f = M.ud('last.json'); fs.rmSync(f, { force: true });
  M.setWin(null); M.lastReset();
  const snap = x => ({ seq: Math.random(), t: Date.now(), buildMs: Math.random(), sources: {}, x });
  M.sendSnap(snap(1), false); await M.lastIdle();
  assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).x, 1); assert.ok(!fs.existsSync(f + '.tmp'));
  fs.utimesSync(f, new Date(1000), new Date(1000));
  M.lastDue(); M.sendSnap(snap(1), false); await M.lastIdle();
  assert.strictEqual(fs.statSync(f).mtimeMs, 1000, '30 s later, only seq / t / buildMs differ: not rewritten');
  M.sendSnap(snap(2), false); await M.lastIdle();
  assert.strictEqual(fs.statSync(f).mtimeMs, 1000, 'changed, but within 30 s of the last check: not yet');
  M.lastDue(); M.sendSnap(snap(2), false); await M.lastIdle();
  assert.strictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).x, 2, 'changed: written');
});

test('RL-06: a crashed renderer reloads at once 3 times a minute, then after a 2 minute pause, at most 6 times an hour', () => {
  const t = 10 * H;
  let at = [], r;
  for (let i = 0; i < 3; i++) { r = M.goneRule(at, t + i * 1000); at = r.at; assert.strictEqual(r.ms, 500, 'fast ' + i); }
  r = M.goneRule(at, t + 4000); at = r.at;
  assert.strictEqual(r.ms, M.GONE_PAUSE_MS, 'the fourth in a minute waits instead of leaving the window dead');
  r = M.goneRule(at, t + 4000 + M.GONE_PAUSE_MS + 1000); at = r.at;
  assert.ok(r.ms != null);
  r = M.goneRule(at, t + 6 * 60000); at = r.at;
  assert.strictEqual(at.length, M.GONE_HOUR);
  r = M.goneRule(at, t + 7 * 60000);
  assert.strictEqual(r.ms, null, 'the seventh within an hour: no more reloads');
  r = M.goneRule(at, t + 2 * H);
  assert.strictEqual(r.ms, 500, 'an hour later the count starts again');
});

test('RL-01: quiet mid-week pace only when no game is on and none kicks off within 3 hours', () => {
  const g = (state, ms) => ({ id: String(Math.random()), state, date: new Date(Date.now() + ms).toISOString(), home: { ab: 'A' }, away: { ab: 'B' } });
  M.setNfl(null); assert.strictEqual(M.quiet(), false, 'no scoreboard yet');
  M.setNfl([g('post', -86400000)]); assert.strictEqual(M.quiet(), true, 'Tuesday: last week\'s finals only');
  M.setNfl([g('post', -86400000), g('pre', 2 * 86400000)]); assert.strictEqual(M.quiet(), true);
  M.setNfl([g('pre', 3 * H - 60000), g('pre', 2 * 86400000)]); assert.strictEqual(M.quiet(), false, 'a kickoff within 3 hours');
  M.setNfl([g('in', -H), g('pre', 2 * 86400000)]); assert.strictEqual(M.quiet(), false, 'a game on');
  M.setNfl(null);
});

test('health line: uptime, memory, build times, snapshot size and the requests of the hour per host (counts only); RL-02 4xx shown apart', () => {
  M.health.build.push(4, 50, 7); M.health.req = {};
  net.reset();
  M.logNetStats();
  const line = M.healthLine();
  assert.match(line, /^health: up \d+ min, rss \d+ MB, heap \d+ MB, build p50 7 ms max 50 ms, snapshot \d+ KB, requests ok\/failed none$/);
  M.health.req = { 'api.elections.kalshi.com': { ok: 120, fail: 2, h4xx: 40 } };
  assert.match(M.healthLine(), /api\.elections\.kalshi\.com 120\/2\/40 4xx/);
  assert.deepStrictEqual(M.health.build, [], 'counters restart each hour');
});
