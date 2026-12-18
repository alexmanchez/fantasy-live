// Electron main process for the smoke tests. Loads the real index.html + preload.js in a hidden window, answers the
// preload IPC channels with canned data, runs the JSON plan given as --plan=<file>, prints one JSON result line on
// stdout ({ok, failures, consoleErrors, blockedExternal}) and exits. Used only by test/smoke/smoke.test.js.
// External http(s) requests (ESPN logos, Google Fonts) are cancelled so the tests need no network.
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');
const FIX = path.join(ROOT, 'test', 'fixtures');
const planArg = process.argv.find(a => a.startsWith('--plan='));
const plan = JSON.parse(fs.readFileSync(planArg.slice('--plan='.length), 'utf8'));

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'fl-smoke-')));
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [], failures = [];
let blocked = 0;

const now = Date.now();
const series = (n, f) => Array.from({ length: n }, (_, i) => [now - (n - i) * 120000, f(i)]);
const cfg = { leagueId: 1330096, season: 2026, teamId: 9, refresh: 20, espn_s2: '', swid: '', notify: false };
// like the app, opening a free agent (IPC faopen) adds him to the following snapshots as faPlayer, with his props
const fa = { open: null, last: null, win: null }, FAP = JSON.parse(fs.readFileSync(path.join(FIX, 'fa-players.json'), 'utf8'));
// s.faGone (set by a plan's mut): the open player has left the list, the app then sends { id, gone: true }; s.rosteredDst: that roster id gets the fixture's D/ST page data
const withFa = s => {
  if (fa.open != null && s.faGone) return { ...s, faPlayer: { id: fa.open, gone: true } };
  const x = fa.open != null && (FAP[fa.open] || (s.rosteredDst === fa.open && { p: { ...FAP['-16001'].p, id: fa.open }, items: [] }));
  return x ? { ...s, faPlayer: x.p, propsById: { ...s.propsById, [x.p.id]: x.items.length ? x.items : (s.propsById || {})[x.p.id] || [] } } : s;
};
const GSTATS = (() => { const F = require(path.join(FIX, 'summary.js')); return require('../../gamestats').parse(F.summary(), F.GAME); })();
const canned = {
  refresh: () => null, focus: () => null, login: () => null, logout: () => null, fullscreen: () => null, open: () => null,
  drive: () => null, gstats: () => GSTATS, faview: () => null, faopen: id => { fa.open = id == null ? null : Number(id); if (fa.win) fa.win.webContents.executeJavaScript('window.__faopen = ' + JSON.stringify(fa.open)).catch(() => {}); if (fa.win && fa.last) fa.win.webContents.send('data', withFa(fa.last)); return null; },
  gamelog: () => ({ pos: 'WR', total: 12.3, avg: 6.1, owned: 90, rows: [
    { wk: 1, opp: 'DAL', played: true, fpts: 12.3, proj: 10.1, rec: 4, recYds: 50, recTd: 0, tgt: 6, car: 0, rushYds: 0, rushTd: 0 },
    { wk: 2, opp: 'NYG', played: false, fpts: null, proj: 11.2 } ] }),
  mhist: () => Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.4 + i / 200, 0.38 + i / 200, 0.42 + i / 200, 100 + i]),
  player: id => ({ id, name: 'Smoke Player', jersey: '#11', pos: 'Wide Receiver', posAb: 'WR', team: 'Mock Team', teamAb: 'MCK', color: '#0b2265', height: `6' 1"`, weight: '200 lbs', age: 27, status: 'Active', stats: [], statsTitle: '2026 Regular Season Stats' }),
  // a player's projection through the game (projhist.js): rebuilt points before the app opened, then recorded ones with their attribution
  projhist: () => ({ kick: now - 3600000, state: 'LIVE', rebuilt: true, pts: [
    ...Array.from({ length: 6 }, (_, i) => ({ t: now - (30 - i * 4) * 3600000, s: 0, f: 0, mean: 11 + i / 5, r: 1 })),
    ...Array.from({ length: 12 }, (_, i) => ({ t: now - 3600000 + i * 240000, s: 1, f: i / 24, mean: 12 + i / 3, lo: 8 + i / 3, hi: 17 + i / 3, a: i / 2, m: 10.5 - i / 6, e: 1.5, x: 11.5 + i / 4 })) ] }),
  history: () => ({ kalshi: { away: series(20, i => 0.45 + 0.1 * Math.sin(i / 4)), home: series(20, i => 0.55 - 0.1 * Math.sin(i / 4)) }, pm: { away: [], home: [] } }),
  'cfg:get': () => ({ ...cfg }),
  'cfg:set': c => { Object.assign(cfg, c); return { ...cfg }; }
};
// a plan step { fail: ['gamelog', 'player'] } makes those channels answer with an error until a later { fail: [] }; calls counts each channel's calls
const failing = new Set(), calls = {};
for (const [ch, fn] of Object.entries(canned)) ipcMain.handle(ch, (_e, ...args) => { calls[ch] = (calls[ch] || 0) + 1; return failing.has(ch) ? { error: 'HTTP 503' } : fn(...args); });

const js = (win, code) => win.webContents.executeJavaScript(code, true);
const exists = s => `!!document.querySelector(${JSON.stringify(s)})`;
const textOf = s => `(() => { const e = document.querySelector(${JSON.stringify(s)}); return e ? e.innerText : null; })()`;
const themeNow = `(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')`;

// poll a condition for up to 4 s
async function poll(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return true;
    if (Date.now() > end) return false;
    await sleep(100);
  }
}

// one step returns null when it passes, or a failure message
async function step(win, st) {
  if (st.send) {
    const s = JSON.parse(fs.readFileSync(path.resolve(FIX, st.send), 'utf8'));
    s.t = Date.now();
    // optional edits to the fixture before it is sent: { "dotted.path": value }; the string "$now-<ms>" becomes a timestamp that long ago.
    // propsRow: adds a Player-props row (without items, as the app sends it: the items are propsById[id]) for the first player who has props;
    // as: 'string' sends one JSON string like the app's main process.
    for (const [k, v] of Object.entries(st.set || {})) { const ks = k.split('.'), last = ks.pop(); let o = s; for (const x of ks) o = o[x] || (o[x] = {}); const m = /^\$now-(\d+)$/.exec(String(v)); o[last] = m ? s.t - Number(m[1]) : v; }
    for (const x of Object.values(s.sources || {})) if (x && x.lastOk === 'now') x.lastOk = Date.now();
    if (st.propsRow) { const id = Number(Object.keys(s.propsById)[0]), p = [...s.me.S, ...s.op.S, ...s.me.bn, ...s.op.bn].find(x => x.id === id); s.props = { me: [{ id, n: p.n, pos: p.pos, slot: p.slotName, head: '', ab: p.g.ab, state: p.g.state, clock: '', kick: '', act: p.act, box: null }], op: [] }; }
    if (st.mut) new Function('s', 'now', st.mut)(s, s.t);   // test-only: edit the fixture before it is sent (source text from the plan)
    fa.last = s; fa.win = win;
    win.webContents.send('data', st.as === 'string' ? JSON.stringify(withFa(s)) : withFa(s));
    await sleep(250);
    return null;
  }
  if (st.wait) { await sleep(st.wait); return null; }
  if (st.fail) { failing.clear(); for (const ch of st.fail) failing.add(ch); return null; }
  if (st.calls) { const got = calls[st.calls.ch] || 0; return got === st.calls.n ? null : `${st.calls.ch}: ${got} calls, wanted ${st.calls.n}`; }
  if (st.size) {   // resize the window's content area to "WxH" (the page zoom of large windows follows, see preload.js)
    const [w, h] = st.size.split('x').map(Number); win.setContentSize(w, h); await sleep(500);
    const got = await js(win, `[Math.round(innerWidth * (window.devicePixelRatio || 1)), Math.round(innerHeight * (window.devicePixelRatio || 1))]`);
    return Math.abs(got[0] - w) <= 20 ? null : `size: wanted ${st.size}, got ${got.join('x')}`;
  }
  if (st.theme) {
    if ((await js(win, themeNow)) !== st.theme) { await js(win, `document.getElementById('thFlip').click()`); await sleep(150); }
    const got = await js(win, themeNow);
    return got === st.theme ? null : `theme is ${got}, wanted ${st.theme}`;
  }
  if (st.click) {
    if (!(await poll(() => js(win, exists(st.click))))) return `click: no element ${st.click}`;
    await js(win, `document.querySelector(${JSON.stringify(st.click)}).click()`);
    await sleep(200);
    return null;
  }
  if (st.exists) return (await poll(() => js(win, exists(st.exists)))) ? null : `missing ${st.exists}`;
  if (st.absent) return (await poll(async () => !(await js(win, exists(st.absent))))) ? null : `still present ${st.absent}`;
  if (st.visible) {
    const v = `(() => { const e = document.querySelector(${JSON.stringify(st.visible)}); return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; })()`;
    return (await poll(() => js(win, v))) ? null : `not visible ${st.visible}`;
  }
  if (st.count) {
    const c = `document.querySelectorAll(${JSON.stringify(st.count.sel)}).length`;
    const ok = await poll(async () => (await js(win, c)) >= (st.count.min || 1));
    return ok ? null : `${st.count.sel}: fewer than ${st.count.min || 1} (have ${await js(win, c)})`;
  }
  if (st.text) {
    const { sel, includes = [], re, notRe } = st.text;
    const wanted = t => !!t && includes.every(x => t.includes(x)) && (!re || new RegExp(re).test(t));
    const ok = await poll(async () => wanted(await js(win, textOf(sel))));
    const t = (await js(win, textOf(sel))) || '';
    if (!ok) return `${sel} text lacks ${JSON.stringify({ includes, re })}: ${JSON.stringify(t.slice(0, 160))}`;
    if (notRe && new RegExp(notRe, 'i').test(t)) return `${sel} text matches ${notRe}: ${JSON.stringify(t.slice(0, 160))}`;
    return null;
  }
  if (st.eval) {   // a page expression that must become deeply equal to `want` (default true) within `ms` (default 4 s)
    const want = JSON.stringify('want' in st ? st.want : true), get = async () => JSON.stringify(await js(win, st.eval));
    return (await poll(async () => (await get()) === want, st.ms)) ? null : `${st.eval}: got ${await get()}, wanted ${want}`;
  }
  return `unknown step ${JSON.stringify(st)}`;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1500, height: 940, show: false, backgroundColor: '#0a0b0d',
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  win.setMenuBarVisibility(false);
  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, cb) => { blocked++; cb({ cancel: true }); });
  win.webContents.on('console-message', (...a) => {
    // Electron 45 still passes the positional args (event, level, message, line, sourceId; level 3 is error); from 47 only the event object, read here too
    const [level, message] = a.length > 2 ? [a[1], a[2]] : [a[0].level, a[0].message];
    const isErr = level === 3 || level === 'error';
    // a cancelled external request (image, font, stylesheet) is reported as this error; it is not an app error
    if (isErr && !/ERR_BLOCKED_BY_CLIENT/.test(message)) errors.push(message);
  });
  win.webContents.on('render-process-gone', (_e, d) => errors.push('RENDERER GONE ' + JSON.stringify(d)));
  const loaded = new Promise(r => win.webContents.once('did-finish-load', r));
  win.loadFile(path.join(ROOT, 'index.html'));
  await loaded;
  await sleep(200);

  for (const st of plan.steps) {
    try {
      const msg = await step(win, st);
      if (msg) failures.push(msg);
    } catch (e) {
      failures.push(`step ${JSON.stringify(st)} threw: ${e.message}`);
    }
  }
  const result = { ok: failures.length === 0 && errors.length === 0, failures, consoleErrors: errors, blockedExternal: blocked };
  process.stdout.write(JSON.stringify(result) + '\n');
  app.exit(result.ok ? 0 : 1);
});
app.on('window-all-closed', () => {});
