// Smoke tests of the round 3 design fixes (wave 3): colour roles, text contrast on fills and dimmed text, the Daylight odds fill,
// the final scorebug, the source dots, the theme switch and the Projections chart text.
// Run: ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a node --test test/smoke/design-w3.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const electron = require('electron');

const MAIN = path.join(__dirname, 'harness-main.js');
function run(steps) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-plan-'));
  const plan = path.join(dir, 'plan.json');
  fs.writeFileSync(plan, JSON.stringify({ steps }));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(electron, [MAIN, '--plan=' + plan], { encoding: 'utf8', env, timeout: 90000, windowsHide: true });
  fs.rmSync(dir, { recursive: true, force: true });
  const line = (r.stdout || '').split(/\r?\n/).reverse().find(l => l.startsWith('{'));
  assert.ok(line, `no result from harness (status ${r.status}, signal ${r.signal})\n${r.stderr}`);
  return JSON.parse(line);
}
function expectClean(res) {
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
  assert.ok(res.ok);
}

// CIEDE2000 between two theme tokens (resolved through a probe element), in the page
const DE = `(() => {
  const probe = document.createElement('i'); document.body.appendChild(probe);
  const rgb = v => { probe.style.color = ''; probe.style.color = 'var(--' + v + ')'; return getComputedStyle(probe).color.match(/[\\d.]+/g).slice(0, 3).map(Number); };
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lab = h => { const [r, g, b] = h.map(lin); const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const de = (A, B) => { const [L1, a1, b1] = lab(A), [L2, a2, b2] = lab(B), rad = Math.PI / 180;
    const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
    const p1 = a1 * (1 + G), p2 = a2 * (1 + G), C1 = Math.hypot(p1, b1), C2 = Math.hypot(p2, b2);
    let h1 = Math.atan2(b1, p1) / rad; if (h1 < 0) h1 += 360; let h2 = Math.atan2(b2, p2) / rad; if (h2 < 0) h2 += 360;
    let dh = h2 - h1; if (C1 * C2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh * rad / 2), Lb = (L1 + L2) / 2, Cp = (C1 + C2) / 2;
    let hb = h1 + h2; if (C1 * C2 !== 0) { if (Math.abs(h1 - h2) > 180) hb += h1 + h2 < 360 ? 360 : -360; hb /= 2; }
    const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
    const Rt = -Math.sin(2 * 30 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad) * 2 * Math.sqrt(Cp ** 7 / (Cp ** 7 + 25 ** 7));
    const Sl = 1 + 0.015 * (Lb - 50) ** 2 / Math.sqrt(20 + (Lb - 50) ** 2), Sc = 1 + 0.045 * Cp, Sh = 1 + 0.015 * Cp * T;
    return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh)); };
  const bad = ['me', 'live', 'field', 'warn', 'rz'].map(k => [k, de(rgb('opp'), rgb(k))]).filter(([, d]) => d < 20).map(([k, d]) => 'opp vs ' + k + ' ' + d.toFixed(1));
  if (de(rgb('field'), rgb('warn')) < 20) bad.push('field vs warn');
  probe.remove(); return bad;
})()`;

// Every visible text node of the page against what is really behind it: the background colours up the tree composited, and the
// opacity of every ancestor applied to the text. 4.5:1 (3:1 for large text). Hidden and zero-opacity elements are skipped.
const SWEEP = `(() => {
  const parse = s => { const m = (s || '').match(/[\\d.]+/g); if (!m) return null; const a = m.map(Number); return [a[0], a[1], a[2], a.length > 3 ? a[3] : 1]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = c => { const a = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const root = parse(getComputedStyle(document.documentElement).backgroundColor) || [0, 0, 0, 1], out = [];
  for (const e of document.querySelectorAll('#content *, #ticker2 *')) {
    if (e.closest('svg, canvas, .vh')) continue;
    const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    if (!own) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden') continue;
    let op = 1, stack = [];
    for (let a = e; a && a.nodeType === 1; a = a.parentElement) { const s = getComputedStyle(a); op *= parseFloat(s.opacity); const bg = parse(s.backgroundColor); if (bg && bg[3] > 0) stack.push(bg); if (bg && bg[3] >= 1) break; }
    if (op === 0) continue;
    let bg = root; for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg);
    const fg = parse(cs.color); fg[3] *= op;
    const ratio = cr(over(fg, bg), bg), fs = parseFloat(cs.fontSize), large = fs >= 24 || (fs >= 18.66 && parseInt(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(own.slice(0, 24) + ' (' + e.tagName.toLowerCase() + '.' + String(e.className).trim().split(/ +/).join('.') + ') ' + ratio.toFixed(2));
  }
  return [...new Set(out)].slice(0, 12);
})()`;
// the full fixture's market prices are older than its clock: every game card and the Markets card show dimmed (.stl) numbers and chips
const STALE = { exists: '.stl .chg.up' };

test('DC-01: "on field" has its own colour, far from the opponent\'s and from caution, in both themes; the lineup bar uses it', () => {
  const res = run([
    { send: 'snapshot-full.json' }, { exists: '#h2h td.of' },
    { theme: 'dark' }, { eval: DE, want: [] },
    { eval: `(() => { const c = getComputedStyle(document.querySelector('#h2h td.of')).boxShadow, p = document.createElement('i'); p.style.color = 'var(--field)'; document.body.append(p); const f = getComputedStyle(p).color; p.remove(); return c.includes(f); })()` },
    { theme: 'light' }, { eval: DE, want: [] },
    { eval: `(() => { const c = getComputedStyle(document.querySelector('#h2h td.of')).boxShadow, p = document.createElement('i'); p.style.color = 'var(--field)'; document.body.append(p); const f = getComputedStyle(p).color; p.remove(); return c.includes(f); })()` },
    { eval: `getComputedStyle(document.documentElement).getPropertyValue('--field').trim() !== getComputedStyle(document.documentElement).getPropertyValue('--warn').trim()` }
  ]);
  expectClean(res);
});

test('AC-10: every text on the Matchup page passes AA against what is behind it, dimmed (.stl) chips and the ticker clock included, in both themes', () => {
  const res = run([
    { send: 'snapshot-full.json' }, STALE, { exists: '#ticker2 .tago' },
    { theme: 'dark' }, { eval: SWEEP, want: [] },
    { theme: 'light' }, { eval: SWEEP, want: [] }
  ]);
  expectClean(res);
});

test('DC-04: Daylight keeps the probability fill of the game-card market cells', () => {
  const res = run([
    { send: 'snapshot-full.json' }, { exists: '#games .mk .px.odds' },
    { theme: 'light' },
    { eval: `[...document.querySelectorAll('#games .mk .px.odds')].every(e => getComputedStyle(e).backgroundImage.startsWith('linear-gradient'))` },
    { theme: 'dark' },
    { eval: `[...document.querySelectorAll('#games .mk .px.odds')].every(e => getComputedStyle(e).backgroundImage.startsWith('linear-gradient'))` }
  ]);
  expectClean(res);
});

test('DC-14: a finished matchup shows the result in the scorebug, not a 0% win chance and a bar', () => {
  const res = run([
    { send: 'snapshot-final.json' }, { exists: '#hero .sb-res' },
    { absent: '#hero .sb-wp' }, { absent: '#hero #tWP' },
    { text: { sel: '#hero .sb-res', re: '^RESULT\\s*((Won|Lost) by \\d+\\.\\d{1,2}|Tied)', notRe: '%' } },
    { text: { sel: '#hero .sbmini', re: '(Won|Lost) by|Tied', notRe: 'Win \\d' } },
    // every player of both teams final, with the whole roster: the bench check's number follows the result (same numbers as bench.js)
    { send: 'snapshot-full.json', mut: "s.seq = 1e9; const pts = { 'E. Underhill': 4.1, 'F. Brightwater': 9.3, 'Chiefs D/ST': 6, 'I. Quarry': 17.8, 'J. Valemont': 3.2 }; for (const x of [...s.me.S, ...s.me.bn, ...s.op.S]) if (x.g.state !== 'BYE') { x.g.state = 'FINAL'; if (x.n in pts) x.act = pts[x.n]; } s.weeksLeft = 0;" },
    { text: { sel: '#hero .sb-res', includes: ['RESULT', 'Best lineup 94.6', '16.9 left on the bench'], notRe: '%' } }, { absent: '#hero #tWP' },
    // a matchup still being played keeps its chance and bar (the full fixture has live games; snapshot-live.json is a finished matchup)
    { send: 'snapshot-full.json', mut: 's.seq = 1e9;' }, { exists: '#hero .sb-wp #tWP' }, { absent: '#hero .sb-res' }
  ]);
  expectClean(res);
});

test('RG-05: the source dots follow the main process (ok / backoff / failing), never an age of their own', () => {
  const dots = `[...document.querySelectorAll('#srcBtn .sd')].map(e => e.className.replace('sd ', '')).join(' ')`;
  const res = run([
    // Polymarket last answered 35 s ago (it refreshes every 45 s): up to date, not "slower than usual"
    { send: 'snapshot-live.json', set: { 'sources.espn.lastOk': '$now-1000', 'sources.nfl.lastOk': '$now-1000', 'sources.kalshi.lastOk': '$now-1000', 'sources.pm.lastOk': '$now-35000', 'sources.pm.ok': true, 'sources.pm.backoff': false } },
    { eval: `document.getElementById('srcBtn').className`, want: 'srcs ok' },
    // two minutes without a Polymarket answer, still not failing by main's rule: still not the renderer's business
    { send: 'snapshot-live.json', set: { 'sources.espn.lastOk': '$now-1000', 'sources.nfl.lastOk': '$now-1000', 'sources.kalshi.lastOk': '$now-1000', 'sources.pm.lastOk': '$now-120000', 'sources.pm.ok': true, 'sources.pm.backoff': false } },
    { eval: dots, want: 'ok ok ok ok' },
    // no answer yet and not failing (Polymarket with nothing to price): neutral, never yellow
    { send: 'snapshot-live.json', set: { 'sources.espn.lastOk': '$now-1000', 'sources.nfl.lastOk': '$now-1000', 'sources.kalshi.lastOk': '$now-1000', 'sources.pm.lastOk': null, 'sources.pm.ok': true, 'sources.pm.backoff': false } },
    { eval: dots, want: 'ok ok ok idle' }, { eval: `document.getElementById('srcBtn').className`, want: 'srcs ok' },
    // main's backoff and main's failing state still show
    { send: 'snapshot-live.json', set: { 'sources.espn.lastOk': '$now-1000', 'sources.nfl.lastOk': '$now-1000', 'sources.kalshi.lastOk': '$now-1000', 'sources.kalshi.backoff': true, 'sources.pm.lastOk': '$now-1000', 'sources.pm.ok': false, 'sources.pm.err': 'Polymarket is not responding' } },
    { eval: dots, want: 'ok ok warn bad' }
  ]);
  expectClean(res);
});

test('RG-08: switching the theme redraws the win chart in the new theme\'s colours at once', () => {
  const stroke = `(() => { const p = [...document.querySelectorAll('#wpsvg path')].find(x => x.getAttribute('stroke-width') === '2.6'); return p ? p.getAttribute('stroke') : null; })()`;
  const me = `getComputedStyle(document.documentElement).getPropertyValue('--me').trim()`;
  const res = run([
    { send: 'snapshot-full.json' }, { theme: 'dark' },
    { eval: `(() => { const b = document.getElementById('tWP'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); return true; })()` }, { exists: '#wpsvg path' },
    { eval: `${stroke} === ${me}` },
    { theme: 'light' }, { eval: `${stroke} === ${me} && ${me} === '#0c6781'`, ms: 1000 },
    { theme: 'dark' }, { eval: `${stroke} === ${me} && ${me} === '#22d3ee'`, ms: 1000 }
  ]);
  expectClean(res);
});

test('DC-08: Projections chart text stays at 12 CSS px whatever the window width', () => {
  // the rendered size of a chart label: its font size in user units times the chart's scale (CSS px per user unit)
  const px = `(() => { const s = [...document.querySelectorAll('#vMarket svg.mvc')].filter(x => x.clientWidth > 0); if (!s.length) return 'no chart'; return [...new Set(s.flatMap(v => [...v.querySelectorAll('text')].map(t => Math.round(parseFloat(getComputedStyle(t).fontSize) * v.clientWidth / v.viewBox.baseVal.width))))].join(','); })()`;
  const res = run([
    { send: 'snapshot-full.json' }, { click: '#nMarket' }, { exists: '#vMarket svg.mvc' },
    { size: '1920x1080' }, { send: 'snapshot-full.json' }, { eval: px, want: '12' },
    { size: '3440x1440' }, { send: 'snapshot-full.json' }, { eval: px, want: '12' }
  ]);
  expectClean(res);
});

test('DC-15: the game market table keeps spread and total out of the Chance column, under their own "Lines" heading', () => {
  const res = run([
    { send: 'snapshot-full.json' }, { exists: '#market table.mkt-t' },
    { exists: '#market tr.mk-sec' },
    { eval: `(() => { const rows = [...document.querySelectorAll('#market table.mkt-t tbody tr')], i = rows.findIndex(r => r.classList.contains('mk-sec')); return i > 0 && rows.slice(i + 1).every(r => !r.querySelector('td.ct .pct')); })()` },
    { eval: `document.querySelectorAll('#market table.mkt-t thead th').length`, want: 6 },
    { text: { sel: '#market table.mkt-t thead', includes: ['Kalshi contracts', 'Poly $'] } }
  ]);
  expectClean(res);
});
