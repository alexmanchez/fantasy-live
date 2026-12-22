// QA harness: loads the real index.html + preload.js in a hidden Electron window, feeds it mocked
// snapshots over the same IPC channels main.js uses, and saves screenshots. No network calls to
// ESPN Fantasy/Kalshi/Polymarket are made from here and no ESPN cookies are read (separate userData).
//
// Usage (from repo root):
//   node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/example.scenario.js [--out=qa/shots/x] [--size=1500x940] [--show]
//
// A scenario is a CommonJS module:  module.exports = async (ctx) => { ... }
// ctx:
//   base()                 deep clone of the newest real snapshot in qa/fixtures/live (or --snap=file)
//   snaps()                array of file paths of all captured live snapshots, oldest first
//   load(file)             read + parse a snapshot file
//   send(snap)             push a snapshot to the renderer (IPC 'data'), then wait ~150 ms
//                          (as an object; the app itself sends one JSON string, the renderer accepts both: sendStr(snap) sends the string)
//   shot(name, opts)       save PNG to <out>/<name>.png ; opts.full = whole page
//   js(code)               run JS in the page, returns the (JSON-serialisable) result
//   click(sel) / text(sel) / count(sel) / exists(sel)
//   resize(w, h)           resize the window
//   sleep(ms)
//   errors                 array of renderer console errors/warnings seen so far ({level, message, src, line})
//   calls                  array of every window.fl.* IPC call the page made ({ch, args, t})
//   mock                   object you may override: mock.gamelog(id), mock.mhist(t), mock.player(id), mock.history(gid), mock.projhist(id),
//                          mock.drive(gid, id), mock.cfg (object), mock.delay (ms added to every invoke)
//   reload()               reload the page (keeps localStorage)
//   log(...a)              print to stdout
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const QA_ROOT = path.resolve(__dirname, '..', '..');
const arg0 = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
// ROOT = the app build under test (default: this repo)
const ROOT = path.resolve(arg0('root', QA_ROOT));
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const flag = k => process.argv.includes('--' + k);
const scenarioPath = arg('scenario');
const OUT = path.resolve(QA_ROOT, arg('out', 'qa/shots/tmp'));
const [W0, H0] = arg('size', '1500x940').split('x').map(Number);
const LIVE = path.join(QA_ROOT, 'qa', 'fixtures', 'live');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'fl-qa-')));
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const snaps = () => { try { return fs.readdirSync(LIVE).filter(f => f.endsWith('.json')).sort().map(f => path.join(LIVE, f)); } catch { return []; } };
const load = f => JSON.parse(fs.readFileSync(f, 'utf8'));

app.whenReady().then(async () => {
  const errors = [], calls = [];
  const now = Date.now();
  const mock = {
    delay: 0,
    cfg: { leagueId: 1330096, season: 2026, teamId: 0, refresh: 1, espn_s2: '', swid: '', notify: true },
    gamelog: () => ({ pos: 'WR', total: 142.3, avg: 12.9, owned: 97.2, rows: Array.from({ length: 18 }, (_, i) => i === 8 ? { wk: 9, opp: 'BYE', played: false, fpts: null, proj: null } : i < 12 ? { wk: i + 1, opp: (i % 2 ? '@' : '') + 'DAL', played: true, fpts: 6 + (i * 7) % 19, proj: 12.5, rec: 4 + i % 5, recYds: 40 + (i * 23) % 90, recTd: i % 3 ? 0 : 1, tgt: 7 + i % 4, car: 0, rushYds: 0, rushTd: 0 } : { wk: i + 1, opp: 'NYG', played: false, fpts: null, proj: 13.1 }) }),
    mhist: () => Array.from({ length: 120 }, (_, i) => [now - (120 - i) * 60000, 0.35 + 0.2 * Math.sin(i / 9) + i / 600, 0.33 + 0.2 * Math.sin(i / 9) + i / 600, 0.37 + 0.2 * Math.sin(i / 9) + i / 600, 100 + i]),
    player: id => ({ id, name: 'Mock Player', jersey: '#11', pos: 'Wide Receiver', posAb: 'WR', team: 'Mock Team', teamAb: 'MCK', color: '#0b2265', height: `6' 1"`, weight: '200 lbs', age: 27, dob: '1/1/1999', exp: '5th Season', college: 'State', draft: '2021: Rd 1, Pk 5', birth: 'Somewhere, TX', status: 'Active', stats: [{ name: 'Receptions', abbr: 'REC', v: '70', rank: '12th' }, { name: 'Receiving Yards', abbr: 'YDS', v: '900', rank: '9th' }], statsTitle: '2026 Regular Season Stats' }),
    history: () => ({ kalshi: { away: Array.from({ length: 90 }, (_, i) => [now - (90 - i) * 120000, 0.45 + 0.15 * Math.sin(i / 7)]), home: Array.from({ length: 90 }, (_, i) => [now - (90 - i) * 120000, 0.55 - 0.15 * Math.sin(i / 7)]) }, pm: { away: Array.from({ length: 45 }, (_, i) => [now - (45 - i) * 240000, 0.46 + 0.14 * Math.sin(i / 3.5)]), home: Array.from({ length: 45 }, (_, i) => [now - (45 - i) * 240000, 0.54 - 0.14 * Math.sin(i / 3.5)]) } }),
    drive: () => null,
    // projhist(id): a player's projection through the game; override in a scenario for a story that fits the snapshot's numbers
    projhist: () => ({ kick: now - 100 * 60000, state: 'LIVE', rebuilt: true, pts: [
      ...Array.from({ length: 40 }, (_, i) => ({ t: now - (100 * 60000) - (40 - i) * 3600000, s: 0, f: 0, mean: 11 + Math.sin(i / 5), r: 1 })),
      ...Array.from({ length: 50 }, (_, i) => ({ t: now - 100 * 60000 + i * 120000, s: 1, f: i / 100, mean: 11.5 + i / 12, lo: 7.5 + i / 12, hi: 16.5 + i / 12, a: Math.floor(i / 8) * 1.6, m: 10 + i / 12 - Math.floor(i / 8) * 1.6, e: 1.5, x: 11 + i / 20 })) ] })
  };
  // like the app, opening a free agent (IPC faopen) adds him to the following snapshots as faPlayer, with his props (test/fixtures/fa-players.json)
  const fa = { open: null, last: null }, FAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'fa-players.json'), 'utf8'));
  const withFa = s => { const x = fa.open != null && FAP[fa.open]; return x ? { ...s, faPlayer: x.p, propsById: { ...s.propsById, [x.p.id]: x.items } } : s; };
  const H = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => { calls.push({ ch, args, t: Date.now() }); if (mock.delay) await sleep(mock.delay); return fn(...args); });
  H('refresh', () => null); H('week', () => true); H('focus', () => null); H('login', () => null); H('logout', () => null); H('fullscreen', () => null); H('open', () => null);
  H('drive', (g, id) => mock.drive(g, id)); H('gstats', () => { const F = require('../../test/fixtures/summary.js'); return require('../../gamestats').parse(F.summary(), F.GAME); }); H('faview', () => null); H('faopen', id => { fa.open = id == null ? null : Number(id); if (fa.last) win.webContents.send('data', withFa(fa.last)); return null; }); H('gamelog', id => mock.gamelog(id)); H('mhist', t => mock.mhist(t)); H('player', id => mock.player(id)); H('history', gid => mock.history(gid)); H('projhist', id => mock.projhist(id));
  H('cfg:get', () => ({ ...mock.cfg })); H('cfg:set', c => { Object.assign(mock.cfg, c); return { ...mock.cfg }; });

  const win = new BrowserWindow({ width: W0, height: H0, show: flag('show'), backgroundColor: '#0a0b0d',
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  win.setMenuBarVisibility(false);
  // Electron 35+ event object (level is 'debug' | 'info' | 'warning' | 'error'); the positional arguments are removed in Electron 47
  win.webContents.on('console-message', e => { const level = { warning: 2, error: 3 }[e.level]; if (level) errors.push({ level, message: e.message, src: String(e.sourceId).split('/').pop(), line: e.lineNumber }); });
  win.webContents.on('render-process-gone', (_e, d) => errors.push({ level: 9, message: 'RENDERER GONE ' + JSON.stringify(d) }));
  const ready = () => new Promise(r => win.webContents.once('did-finish-load', r));
  const p = ready(); win.loadFile(path.join(ROOT, 'index.html')); await p; await sleep(200);
  fs.mkdirSync(OUT, { recursive: true });
  const js = code => win.webContents.executeJavaScript(code, true);
  const ctx = {
    win, errors, calls, mock, sleep, snaps, load,
    base: () => { const f = arg('snap') ? path.resolve(QA_ROOT, arg('snap')) : snaps().pop(); if (!f) throw new Error('no snapshot fixtures in qa/fixtures/live'); return load(f); },
    send: async s => { fa.last = s; win.webContents.send('data', withFa(s)); await sleep(150); },
    sendStr: async s => { fa.last = s; win.webContents.send('data', JSON.stringify(withFa(s))); await sleep(150); },
    js,
    shot: async (name, o = {}) => {
      const file = path.join(OUT, name + '.png');
      let img;
      // the window takes DIPs, the page height is CSS px: at the preload's zoom (1.15 from 1900 px, 1.4 from 2400 px) multiply by the
      // zoom (window width in DIPs over CSS px), else the shot is cut short at the bottom (DC-23)
      if (o.full) { const h = await js('Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)'); const [w, oh] = win.getContentSize(); const z = w / ((await js('window.innerWidth')) || w); win.setContentSize(w, Math.min(Math.ceil(h * z), 9000)); await sleep(350); img = await win.webContents.capturePage(); win.setContentSize(w, oh); await sleep(150); }
      else img = await win.webContents.capturePage();
      fs.writeFileSync(file, img.toPNG()); return path.relative(QA_ROOT, file).replace(/\\/g, '/');
    },
    click: sel => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true;})()`).then(async r => { await sleep(120); return r; }),
    text: sel => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); return e?e.innerText:null;})()`),
    count: sel => js(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
    exists: sel => js(`!!document.querySelector(${JSON.stringify(sel)})`),
    resize: async (w, h) => { win.setMinimumSize(200, 200); win.setContentSize(w, h); await sleep(300); },
    reload: async () => { const q = ready(); win.webContents.reload(); await q; await sleep(200); },
    log: (...a) => console.log(...a)
  };
  let code = 0;
  try { await require(path.resolve(QA_ROOT, scenarioPath))(ctx); }
  catch (e) { console.log('SCENARIO ERROR', e && e.stack || e); code = 1; }
  console.log('--- renderer console errors/warnings: ' + errors.length);
  for (const e of errors.slice(0, 40)) console.log(`  [${e.level}] ${e.message} @${e.src || ''}:${e.line || ''}`);
  app.exit(code);
});
app.on('window-all-closed', () => {});
