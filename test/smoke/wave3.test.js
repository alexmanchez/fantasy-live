// Wave 3 smoke tests: the Daylight theme as its own theme, and less noise in both themes (one "prices paused" line per block, quiet prop
// chips, a quiet top bar, KICKOFF is not ON FIELD). Same harness as smoke.test.js (real renderer, sanitised fixtures).
// Run: ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a node --test test/smoke/wave3.test.js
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
  const r = spawnSync(electron, [MAIN, '--plan=' + plan], { encoding: 'utf8', env, timeout: 60000, windowsHide: true });
  fs.rmSync(dir, { recursive: true, force: true });
  const line = (r.stdout || '').split(/\r?\n/).reverse().find(l => l.startsWith('{'));
  assert.ok(line, `no result from harness (status ${r.status}, signal ${r.signal})\n${r.stderr}`);
  return JSON.parse(line);
}
function expectClean(res) {
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
  assert.ok(res.ok);
}
const TOKEN = v => `getComputedStyle(document.documentElement).getPropertyValue('--${v}').trim()`;
const CS = (sel, prop) => `getComputedStyle(document.querySelector(${JSON.stringify(sel)})).${prop}`;
const SRC_OK = { ok: true, lastOk: 'now', err: null, backoff: false };

test('wave3 T1: Daylight is its own theme: cool page, lifted white cards, white top bar, filled prop chips, solid LIVE / ON FIELD pills', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { theme: 'light' },
    { eval: TOKEN('bg'), want: '#f3f5f8' },
    { eval: `${CS('#hero', 'boxShadow')} !== 'none'` },
    { eval: `${CS('.top', 'backgroundColor')} === 'rgb(255, 255, 255)' && ${CS('.top', 'boxShadow')} !== 'none'` },
    { eval: `${CS('#props .prop', 'borderTopColor')}`, want: 'rgba(0, 0, 0, 0)' },
    { eval: `(() => { const p = document.createElement('i'); p.style.color = 'var(--live)'; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); const l = [...document.querySelectorAll('.chip.LIVE, .pill:not(.off)')]; return l.length > 0 && l.every(x => getComputedStyle(x).backgroundColor === c && getComputedStyle(x).color === 'rgb(255, 255, 255)'); })()` },
    // the same rules do not leak into Primetime
    { theme: 'dark' },
    { eval: `${CS('#hero', 'boxShadow')}`, want: 'none' },
    { eval: `${CS('#props .prop', 'borderTopColor')} !== 'rgba(0, 0, 0, 0)'` }
  ]);
  expectClean(res);
});

test('wave3 T1: an on-field lineup row is one band: the points cell carries the same tint as the player cell', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { theme: 'light' },
    { count: { sel: '#h2h td.of', min: 1 } },
    { eval: `[...document.querySelectorAll('#h2h td.of')].every(td => { const pp = td.classList.contains('rt') ? td.previousElementSibling : td.nextElementSibling; return getComputedStyle(pp).backgroundColor === getComputedStyle(td).backgroundColor; })` }
  ]);
  expectClean(res);
});

test('wave3 T7: KICKOFF (started clock, no snap yet) is a neutral chip, never the on-field warning colour', () => {
  const res = run([
    { send: 'snapshot-full.json', mut: `for (const g of s.games) if (g.state === 'pre') g.date = new Date(Date.now() - 60000).toISOString();` },
    // the Players board shows a not-started game as plain text, never a pill
    { click: '#nPlayers' },
    { count: { sel: '#vPlayers tr.pb-r', min: 1 } },
    { text: { sel: '#vPlayers', notRe: 'KICKOFF' } },
    { click: '#nMatch' },
    { eval: `(() => { const k = [...document.querySelectorAll('#h2h .sdot')].filter(d => d.getAttribute('aria-label') === 'KICKOFF'); return k.length > 0 && k.every(d => d.classList.contains('PRE') && !d.classList.contains('FIELD')); })()` }
  ]);
  expectClean(res);
});

test('wave3 C1: props card states the change baseline once; chips carry no ▲3, the Sleeper line is "Fantasy pts*" with one footnote; wide / last are dim words', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { text: { sel: '#props .h', includes: ['vs 24h ago', 'more than 3¢', '¢ per $1'], notRe: 'select a prop for its chart|\\d pts' } },   // a price move in cents, never "pts" (AC-03)
    { count: { sel: '#props .prop', min: 4 } },
    { eval: `document.querySelectorAll('#props .prop .chg').length`, want: 0 },
    { text: { sel: '#props', includes: ['Fantasy pts*', "* Kalshi's line, Sleeper PPR scoring, not your league's."], notRe: 'Kalshi pts \\(Sleeper PPR\\)|WIDE SPREAD|LAST TRADE' } },
    { eval: `document.querySelectorAll('#props .pfoot').length`, want: 1 },
    // the full name stays in the chip's title, and wide / last keep their explanation
    { eval: `[...document.querySelectorAll('#props .prop')].filter(p => /Fantasy pts\\*/.test(p.textContent)).every(p => /Sleeper/.test(p.title))` },
    { count: { sel: '#props .msfx.term[data-pop]', min: 1 } },
    { eval: `[...document.querySelectorAll('#props .msfx')].every(e => getComputedStyle(e).textTransform === 'none' && /^(wide|last|ask|bid)$/.test(e.textContent))` },
    // a move of more than 3 points still shows its arrow
    { send: 'snapshot-full.json', mut: `for (const arr of Object.values(s.propsById || {})) for (const it of arr) if (it.main) it.main.chg = 0.07;` },
    { count: { sel: '#props .prop .chg.up', min: 1 } }
  ]);
  expectClean(res);
});

test('wave3 C2: a game card and the Markets card say "prices paused" once, in sentence case, and dim the numbers', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { eval: `[...document.querySelectorAll('#games .gc')].every(c => c.querySelectorAll('.age.delayed').length <= 1)` },
    { text: { sel: '#games .gc', re: 'prices paused, refreshing', notRe: 'DELAYED|\\bPOLY\\b' } },
    { eval: `document.querySelectorAll('#market .age.delayed').length <= 1` },
    { eval: `[...document.querySelectorAll('.age.delayed')].every(e => getComputedStyle(e).textTransform === 'none')` }
  ]);
  expectClean(res);
});

test('wave3 C12: the top bar shows only dots while sources are fine or slow, a name for a failing one; no theme word', () => {
  const bad = { ok: false, lastOk: 1, err: 'Kalshi did not answer', backoff: false };
  const res = run([
    { send: 'snapshot-live.json', as: 'string', set: { seq: 10, sources: { espn: SRC_OK, nfl: SRC_OK, kalshi: SRC_OK, pm: SRC_OK } } },
    { exists: '#srcBtn.ok' },
    { absent: '#srcBtn .sdl' },
    { absent: '#thName' },
    { eval: `/Data sources/.test(document.getElementById('srcBtn').getAttribute('aria-label')) && !!document.getElementById('thFlip').getAttribute('aria-label')` },
    { send: 'snapshot-live.json', as: 'string', set: { seq: 11, sources: { espn: SRC_OK, nfl: SRC_OK, kalshi: bad, pm: SRC_OK } } },
    { text: { sel: '#srcBtn', includes: ['Kalshi reconnecting'], notRe: 'ESPN|NFL|Polymarket' } }
  ]);
  expectClean(res);
});

test('wave3 C9: no Lineups helper line; the names explain themselves', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { absent: '#h2h .h .hsub' },
    { text: { sel: '#h2h .h', includes: ['Lineups'], notRe: 'select a player' } }
  ]);
  expectClean(res);
});
