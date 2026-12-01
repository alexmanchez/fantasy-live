// Loads the real main.js under plain node (electron mocked, fetch stubbed, no network, no cookies) and probes the data layer.
//   node qa/harness/scenarios/r2-sweat/main-node.node.js
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const net = require('../../../../net');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-sweat-'));
const noop = () => {};
const electron = {
  app: { whenReady: () => ({ then: noop }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true },
  BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; },
  ipcMain: { handle: noop }, session: { fromPartition: () => ({ cookies: { get: async () => [], on: noop } }) },
  Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }
};
const orig = Module.prototype.require;
Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
const file = path.resolve(__dirname, '../../../../main.js');
const src = fs.readFileSync(file, 'utf8') + `
module.exports = { playMatches, propsForGame, propCache, linesForGame, tick, LOOPS, kickAll,
  hook: (fn) => { const o = buildSnapshot; buildSnapshot = async () => fn(o); },
  stop: () => { loopsOn = false; clearTimeout(timer); for (const k in LOOPS) clearTimeout(LOOPS[k].timer); },
  setWin: w => { win = w; } };`;
const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
const M = m.exports; Module.prototype.require = orig;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const bad = (status, ra) => ({ ok: false, status, headers: { get: h => (h === 'retry-after' ? ra : null) }, json: async () => ({}) });

(async () => {
  // 1. playMatches on REAL ESPN text (captured from a public summary): a TD play includes the extra point
  const td = 'J.Cook up the middle for 5 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
  const P = (full, pos, ab) => ({ full, pos, g: { ab } });
  console.log('1. text:', td);
  for (const [n, p] of [['RB Cook', P('James Cook', 'RB', 'BUF')], ['K Bass (extra point +1)', P('Tyler Bass', 'K', 'BUF')], ['QB Allen (not in text)', P('Josh Allen', 'QB', 'BUF')]])
    console.log('   playMatches', n.padEnd(26), M.playMatches(p, td, null), ' td flag would be', M.playMatches(p, td, null) && /touchdown/i.test(td));

  // 2. propsForGame during a Kalshi 429 cooldown: does it overwrite good props with an empty / partial list?
  net.reset();
  const good = [{ x: 1 }, { x: 2 }, { x: 3 }];
  M.propCache['SUF'] = { t: Date.now() - 20000, v: good };
  let calls = 0;
  globalThis.fetch = async () => { calls++; return bad(429, '30'); };
  await M.propsForGame('SUF', 15000).catch(e => console.log('   threw', e.message));
  const after = M.propCache['SUF'];
  console.log('2. props cache before: 3 rows (20 s old). After a 429 on the first series: rows =', after.v.length, ', age', Date.now() - after.t, 'ms (fresh). fetch calls:', calls);
  // second game right away (cooldown active): also wiped
  M.propCache['SU2'] = { t: Date.now() - 20000, v: good };
  await M.propsForGame('SU2', 15000);
  console.log('   second game during cooldown: rows =', M.propCache['SU2'].v.length, '(fresh again, no fetch made)');
  // partial: first 2 series ok, third 429
  net.reset(); let n = 0;
  M.propCache['SU3'] = { t: Date.now() - 20000, v: good };
  globalThis.fetch = async () => { n++; return n <= 2 ? ok({ event: { markets: [] } }) : bad(429, '30'); };
  await M.propsForGame('SU3', 15000);
  console.log('   partial (2 series ok then 429): cache replaced, rows =', M.propCache['SU3'].v.length);

  // 3. tick(true) overlap: count concurrent snapshot builds while hammering tick(true)
  net.reset();
  globalThis.fetch = async () => { await sleep(30); return ok({ events: [] }); };
  let active = 0, maxActive = 0, builds = 0;
  M.hook(async o => { active++; builds++; maxActive = Math.max(maxActive, active); await sleep(120); active--; return { seq: builds, t: Date.now(), games: [] }; });
  const t0 = Date.now();
  M.tick(); await sleep(10); M.tick(true); M.tick(true); await sleep(40); M.tick(true); M.tick(); await sleep(1500);
  M.stop(); await sleep(300);
  console.log('3. tick storm (1 normal, 3 forced, 1 normal): builds =', builds, ', max concurrent builds =', maxActive, 'over', Date.now() - t0, 'ms');
  process.exit(0);
})();
