// Shared helpers for the build-d (design and accessibility pass) scenarios: snapshot variants, theme switching, measuring.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const U1 = require('../build-u1/lib.js');
const clone = o => JSON.parse(JSON.stringify(o));
const src = (o = {}) => ({ ok: true, lastOk: Date.now(), err: null, backoff: false, ...o });
let SEQ = 1000;
const FIX = path.join(ROOT, 'test', 'fixtures');

// full snapshot (auth fields, sources, teams) from an upgraded live snapshot
function wrap(s, o = {}) {
  const teams = (s.standings || []).map(t => ({ id: t.id, name: t.name, abbrev: '', logo: '' }));
  return { auth: 'ok', needLogin: false, stale: false, needTeam: false, bye: false, leagueId: 1330096, seasonYear: 2026, teams, errors: [], ...clone(s), seq: ++SEQ, t: Date.now(),
    sources: { espn: src(), nfl: src(), kalshi: src(), pm: src() }, ...o };
}
const live1 = ctx => wrap(U1.liveSnap(ctx), { feed: [] });

// every game of mine that is not final becomes live, until n live games exist; players in them become LIVE
function liveN(ctx, n) {
  const s = live1(ctx);
  const mine = s.games.filter(g => g.mine);
  let have = mine.filter(g => g.state === 'in').length;
  const tpl = s.games.find(g => g.state === 'in');
  for (const g of mine) {
    if (have >= n) break;
    if (g.state === 'in') continue;
    g.state = 'in'; g.detail = '4:12 - 2nd'; g.period = 2; g.clockSec = 252; g.half = false; g.stName = 'STATUS_IN_PROGRESS';
    g.away.score = 10 + have * 3; g.home.score = 7 + have * 4;
    g.sit = { ...(tpl ? tpl.sit : {}), dd: '2nd & 7 at ' + g.home.ab + ' 35', poss: g.home.id, possText: g.home.ab + ' 35', red: false, last: 'Pass complete to the left for 6 yards' };
    g.espnHomeWP = .55;
    for (const side of [s.me, s.op]) for (const p of [...side.S, ...(side.bn || [])]) if (p.g.gid === g.id) { p.g.state = 'LIVE'; p.g.clock = '4:12 - 2nd'; p.g.frac = .6; p.act = Math.round(p.act * .4 * 10) / 10; p.live = p.proj; }
    have++;
  }
  for (const side of [s.me, s.op]) { side.liveN = side.S.filter(p => p.g.state === 'LIVE').length; side.leftN = side.S.filter(p => p.g.state === 'PRE').length; side.doneN = side.S.filter(p => p.g.state === 'FINAL').length; }
  return s;
}
function allFinal(ctx) {
  const s = live1(ctx);
  for (const g of s.games) { g.state = 'post'; g.detail = 'Final'; }
  for (const side of [s.me, s.op]) { for (const p of [...side.S, ...(side.bn || [])]) { p.g.state = 'FINAL'; p.g.clock = 'Final'; p.live = p.act; p.rem = 0; } side.liveN = 0; side.leftN = 0; side.doneN = side.S.length; }
  return s;
}
const pregame = ctx => wrap(ctx.load(path.join(ROOT, 'qa', 'fixtures', 'new', 'snap-pregame-new-contract.json')));
const fixture = (ctx, name) => wrap(ctx.load(path.join(FIX, name)));

const theme = ctx => ctx.js("document.documentElement.dataset.theme || 'dark'");
async function setTheme(ctx, want) {
  if ((await theme(ctx)) !== want) { await ctx.click('#thFlip'); await ctx.sleep(500); }
  const got = await theme(ctx);
  if (got !== want) throw new Error('theme is ' + got + ', wanted ' + want);
}
// one Tab / Shift+Tab / Enter / Escape through the real input pipeline
async function key(ctx, keyCode, mods = []) { const w = ctx.win.webContents; await w.sendInputEvent({ type: 'keyDown', keyCode, modifiers: mods }); if (keyCode === 'Enter') await w.sendInputEvent({ type: 'char', keyCode: '\r' }); await w.sendInputEvent({ type: 'keyUp', keyCode, modifiers: mods }); await ctx.sleep(70); }
const active = ctx => ctx.js(`(() => { const e = document.activeElement; return e ? { tag: e.tagName, id: e.id, cls: String(e.className).slice(0, 40), text: (e.textContent || '').trim().slice(0, 24), role: e.getAttribute('role'), mu: e.dataset && e.dataset.mu, pid: e.dataset && e.dataset.pid } : null; })()`);

// the DOM facts the accessibility checks need, run in the page
const AUDIT = `(() => {
  const FOC = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const all = [...document.querySelectorAll('body *')].filter(vis);
  const foc = all.filter(e => e.matches(FOC) && !e.disabled);
  const ptr = all.filter(e => getComputedStyle(e).cursor === 'pointer');
  const stranded = ptr.filter(e => !(e.closest(FOC) || e.querySelector(FOC)));
  const small = [], allowed = [];
  for (const e of all) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize); if (fs >= 12) continue;
    const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    const caps = fs >= 11 && /[A-Z]/.test(t) && t === t.toUpperCase() || fs >= 11 && cs.textTransform === 'uppercase';
    (caps ? allowed : small).push([fs, String(e.className.baseVal ?? e.className).slice(0, 24) || e.tagName, t.slice(0, 20)]);
  }
  const hit = foc.filter(e => { const r = e.getBoundingClientRect(); return r.height < 28 && !e.matches('input[type=checkbox]'); }).map(e => [e.id || String(e.className).slice(0, 20) || e.tagName, Math.round(e.getBoundingClientRect().height)]);
  return { focusable: foc.length, pointer: ptr.length, strandedN: stranded.length, stranded: stranded.slice(0, 12).map(e => (e.tagName + '.' + String(e.className.baseVal ?? e.className)).slice(0, 40)), under12: small.length, under12Sample: small.slice(0, 14), capsLabels11: allowed.length, shortTargets: hit.length, shortSample: hit.slice(0, 10),
    roles: document.querySelectorAll('[role]').length, tablist: !!document.querySelector('[role=tablist] [role=tab][aria-selected]'), imgNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length };
})()`;

module.exports = { ROOT, U1, clone, wrap, live1, liveN, allFinal, pregame, fixture, theme, setTheme, key, active, AUDIT };
