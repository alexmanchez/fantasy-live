// WCAG contrast for every text/background pair the stylesheets use, in both themes, from the tokens in styles.css.
// Run: node qa/harness/scenarios/build-d/contrast.js   (prints every failing pair, then the counts)
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', '..', 'styles.css'), 'utf8');
const block = sel => { const i = css.indexOf(sel); return css.slice(i, css.indexOf('\n}', i)); };
const tokens = b => { const o = {}; for (const m of b.matchAll(/--([\w-]+):\s*([^;]+);/g)) o[m[1]] = m[2].trim(); return o; };
const dark = tokens(block(':root{')), light = { ...dark, ...tokens(block(':root[data-theme="light"]{')) };
const res = (t, k) => { let v = t[k], n = 0; while (v && v.startsWith('var(') && n++ < 5) v = t[v.slice(6, -1)]; return v; };
const rgba = s => { let m = s.match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [n >> 16, n >> 8 & 255, n & 255, 1]; }
  m = s.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; } return null; };
const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3]));
const Lm = c => { const a = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
const cr = (a, b) => { const x = Lm(a), y = Lm(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

const TEXT = ['tx', 'tx2', 'mut', 'dim', 'trail', 'me', 'me2', 'opp', 'live', 'up', 'dn', 'mkt', 'pre', 'alert-tx', 'gold', 'axis', 's1', 's2', 's3', 's4', 's5', 's6', 'chart-a', 'chart-b', 'focus'];
const SURF = ['bg', 'card', 'card2', 'hov'];
const TINT = [['me', 'me-bg'], ['tx', 'me-bg'], ['opp', 'opp-bg'], ['tx', 'opp-bg'], ['live', 'live-bg'], ['up', 'up-bg'], ['dn', 'dn-bg'], ['alert-tx', 'alert-bg'], ['gold', 'gold-bg'], ['pre', 'pre-bg'], ['mkt', 'mkt-bg'], ['rz', 'rz-bg'], ['mut', 'card2']];
const BOX = [['alert-box-tx', 'alert-box'], ['warn-box-tx', 'warn-box'], ['good-box-tx', 'good-box'], ['tx2', 'warn-box'], ['on-me', 'me']];
const UI = [['ctl', 'bg'], ['ctl', 'card'], ['ctl', 'card2'], ['focus', 'bg'], ['focus', 'card'], ['me', 'bar'], ['pre', 'bar'], ['chart-a', 'bar'], ['gold', 'bar'], ['dim', 'bar'], ['live', 'card'], ['dn', 'card'], ['alert', 'card']];

const rows = [];
for (const [name, t] of [['dark', dark], ['light', light]]) {
  const get = k => rgba(res(t, k));
  const card = get('card');
  const add = (kind, f, b, fc, bc, min) => rows.push({ theme: name, kind, fg: `${f} ${res(t, f)}`, bg: `${b} ${res(t, b)}`, ratio: +cr(fc, bc).toFixed(2), min });
  for (const f of TEXT) for (const b of SURF) { const bc = get(b), fc = get(f); if (!fc || !bc) continue; add('text', f, b, over(fc, bc), bc.slice(0, 3), 4.5); }
  for (const [f, b] of TINT) { const bt = get(b), fc = get(f); if (!fc || !bt) continue; add('text on tint', f, b + ' over card', fc, over(bt, card), 4.5); }
  for (const [f, b] of BOX) { const fc = get(f), bc = get(b); add('text in box', f, b, fc, bc, 4.5); }
  for (const [f, b] of UI) { const fc = get(f), bc = get(b); if (!fc || !bc) continue; add('UI', f, b, over(fc, bc), bc.slice(0, 3), 3); }
}
const fail = rows.filter(r => r.ratio < r.min);
for (const r of fail) console.log(`FAIL ${r.theme} ${r.kind}: ${r.fg} on ${r.bg} = ${r.ratio} (needs ${r.min})`);
console.log(`checked ${rows.length} pairs, ${fail.length} below the limit (4.5 text, 3 for UI borders and state marks)`);
const keep = (th, f, b) => rows.find(r => r.theme === th && r.fg.startsWith(f + ' ') && r.bg.startsWith(b + ' '));
for (const th of ['dark', 'light']) console.log(th, ['tx|card', 'mut|card', 'dim|hov', 'me|card', 'opp|card', 'up|card', 'dn|card', 'mkt|card', 'gold|bg', 'ctl|card', 'focus|card'].map(p => { const [f, b] = p.split('|'); const r = keep(th, f, b); return `${p} ${r ? r.ratio : '-'}`; }).join(' · '));
process.exitCode = fail.length ? 1 : 0;
