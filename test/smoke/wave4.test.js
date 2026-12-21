// Smoke tests of the wave-4 tabs (Players board, Season, player page, Free agents, Projections) in the real renderer.
// Same harness as smoke.test.js (harness-main.js runs a plan of steps in a hidden Electron window).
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
const TOUR_OFF = { eval: `(localStorage.setItem('fl.tour', '1'), true)` };
// the left edge of a tab's heading, the logo and the Matchup page's first card, in CSS px
const EDGES = `(() => { const h = [...document.querySelectorAll('.pview')].find(v => !v.classList.contains('hid')).querySelector('.pv-h h1, .pp-crumb'); return [Math.round(document.querySelector('.ball-ic').getBoundingClientRect().left), Math.round(h.getBoundingClientRect().left)]; })()`;
const LEFT_OK = `(() => { const [logo, h] = ${EDGES}; return Math.abs(h - logo) <= 4 || [logo, h].join(' vs '); })()`;
const CONTENT_TOP = `Math.round(document.getElementById('content').getBoundingClientRect().top + (document.querySelector('.pview:not(.hid)') || document.getElementById('vMatch')).getBoundingClientRect().top - document.getElementById('content').getBoundingClientRect().top)`;

test('T2: every tab lines up with the logo at 1280, 1920 and 3440, and the page does not jump between tabs', () => {
  const tabs = ['#nPlayers', '#nMarket', '#nFA', '#nSeason'];
  const steps = [TOUR_OFF];
  for (const size of ['1280x800', '1920x1080', '3440x1440']) {
    steps.push({ size }, { send: 'snapshot-full.json' });
    for (const t of tabs) steps.push({ click: t }, { eval: LEFT_OK });
  }
  // the heading sits at the same height on a tab with the strip and one without it
  steps.push({ size: '1920x1080' }, { click: '#nPlayers' }, { eval: `window.__top = ${CONTENT_TOP}, true` },
    { click: '#nSeason' }, { eval: `Math.abs(${CONTENT_TOP} - window.__top) <= 1 || [${CONTENT_TOP}, window.__top].join(' vs ')` },
    { click: '#nFA' }, { eval: `Math.abs(${CONTENT_TOP} - window.__top) <= 1` },
    { eval: `document.getElementById('strip').getBoundingClientRect().height > 30` });
  expectClean(run(steps));
});

test('T4: the Players board is a 40 px table, starters then bench, sortable by keyboard with aria-sort, kickoff as a plain time', () => {
  const PTS = `[...document.querySelectorAll('#vPlayers section.me tbody tr.pb-r')].slice(0, 9).map(r => r.querySelector('.pb-pts').innerText.trim())`;
  const res = run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json' },
    { click: '#nPlayers' },
    { count: { sel: '#vPlayers section.pb', min: 2 } },
    { eval: `[...document.querySelectorAll('#vPlayers tr.pb-r')].every(r => Math.abs(r.getBoundingClientRect().height - 40) <= 1)` },
    { eval: `[...document.querySelectorAll('#vPlayers section.me .pb-grp')].map(g => g.innerText.replace(/\\s+\\d+$/, '').toUpperCase())`, want: ['STARTERS', 'BENCH'] },
    { eval: `[...document.querySelectorAll('#vPlayers section.me thead th:not([aria-hidden])')].map(t => t.innerText.trim()).join('|')`, want: 'Slot|Player|Game|Pts|Proj|Market|Likely range|TD %|Yards|Mkt − ESPN' },
    // KICKOFF is gone: an upcoming game is its plain kickoff time, no pill; ON FIELD and LIVE keep theirs
    { text: { sel: '#vPlayers', includes: ['Q3 8:12'], re: '(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \\d{1,2}:\\d\\d [AP]M', notRe: 'KICKOFF|undefined|NaN' } },
    { eval: `[...document.querySelectorAll('#vPlayers .pb-st')].every(p => /^(Live|On field|Red zone|Out|Halftime)$/i.test(p.textContent))` },
    { eval: `[...document.querySelectorAll('#vPlayers tr.pb-r')].filter(r => /\\d:\\d\\d [AP]M/.test(r.innerText)).every(r => !r.querySelector('.pb-st'))` },
    // market column: thin is a "~", a range bar sits on one scale, TD % from Kalshi
    { exists: '#vPlayers .pb-thin' }, { count: { sel: '#vPlayers .pb-bar', min: 6 } },
    { eval: `document.querySelector('#vPlayers tr.pb-r[data-pid="5001"] td:nth-child(8)').innerText.trim()`, want: '38%' },
    // sorting: a header is a button (Tab stop), Enter sorts, aria-sort says how
    { eval: `(document.querySelector('#vPlayers section.me [data-psort="pts"]').focus(), document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), document.activeElement.click(), true)` },
    { eval: `document.querySelector('#vPlayers section.me th[aria-sort="descending"] [data-psort="pts"]') != null` },
    { eval: `(() => { const v = ${PTS}.filter(t => t !== '–').map(Number); return v.length >= 4 && v.every((x, i) => !i || v[i - 1] >= x) || v.join(','); })()` },
    { eval: `${PTS}.slice(-1)[0]`, want: '–' },   // a player with no points yet goes last
    { click: '#vPlayers section.me [data-psort="pts"]' },
    { eval: `document.querySelector('#vPlayers section.me th[aria-sort="ascending"]') != null` },
    { click: '#vPlayers section.me [data-psort="pts"]' },
    { eval: `document.querySelectorAll('#vPlayers th[aria-sort="ascending"], #vPlayers th[aria-sort="descending"]').length`, want: 0 },
    // filter and search still work
    { click: '#vPlayers [data-pf="op"]' }, { count: { sel: '#vPlayers section.pb', min: 1 } }, { absent: '#vPlayers section.me' },
    { click: '#vPlayers [data-pf="all"]' },
    { eval: `(() => { const i = document.getElementById('pfQ'); i.value = 'Ashgrove'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()` },
    { eval: `document.querySelectorAll('#vPlayers tr.pb-r').length`, want: 1 },
    { click: '#vPlayers tr.pb-r' },
    { exists: '#vPlayers .pp-h' },
    // from 1700 CSS px the two teams sit side by side
    { size: '3440x1440' }, { eval: `(document.getElementById('pBack').click(), true)` },
    { eval: `(() => { const i = document.getElementById('pfQ'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()` },
    { eval: `(() => { const [a, b] = [...document.querySelectorAll('#vPlayers section.pb')].map(s => s.getBoundingClientRect()); return Math.abs(a.top - b.top) < 2 && b.left > a.right; })()` }
  ]);
  expectClean(res);
});

test('T3 / C4: Season is one standings table with a Now / Simulated header, whole-number PF, no empty GB, a footnote, your path and aligned bracket titles', () => {
  const res = run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json' },
    { click: '#nSeason' },
    { eval: `document.querySelectorAll('#vSeason table.stbl').length`, want: 1 },
    { eval: `[...document.querySelectorAll('#vSeason .sst-g th')].map(t => t.innerText.split('·')[0].trim().toUpperCase()).filter(Boolean)`, want: ['NOW', 'SIMULATED'] },
    { eval: `![...document.querySelectorAll('#vSeason thead th')].some(t => t.innerText.trim() === 'GB')` },
    { text: { sel: '#vSeason .sst', includes: ['1,480', '1,847', 'Avg record', 'If win / lose'], notRe: '1,480\\.0|NaN|undefined' } },
    { exists: '#vSeason .sst .term[data-pop*="head-to-head"]' },
    { absent: '#vSeason .al.warn' },
    { text: { sel: '#vSeason .seas-note', includes: ['past the NFL schedule'] } },
    { text: { sel: '#vSeason .yp', includes: ['Your path', 'vs Team C', '83%', 'Playoffs'] } },
    { text: { sel: '#vSeason', includes: ['Projected playoff bracket'], notRe: 'predicted|Expected' } },
    { eval: `(() => { const t = [...document.querySelectorAll('#vSeason .bh')].map(h => Math.round(h.getBoundingClientRect().top)); return t.length >= 4 && t.every(x => x === t[0]) || t.join(','); })()` },
    // my row: one tint across the table
    { eval: `[...document.querySelectorAll('#vSeason .sst tr.me-row td')].every(c => getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)')` }
  ]);
  expectClean(res);
});

test('T5 / T6: the player page has a 72 px header, a breadcrumb, one primary number with a range bar, an unsqueezed drive list, no orphan "· "', () => {
  const res = run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json' },
    { click: '#nPlayers' }, { click: '#vPlayers tr.pb-r[data-pid="5001"]' },
    { exists: '#vPlayers .pp-h' },
    { eval: `(() => { const h = document.querySelector('#vPlayers .pp-h').getBoundingClientRect().height; return h >= 70 && h <= 90 || h; })()` },
    { text: { sel: '#vPlayers .pp-crumb', includes: ['Players', '/'] } },
    { eval: `document.querySelectorAll('#vPlayers .ph-big').length`, want: 1 },
    { text: { sel: '#vPlayers .ph', includes: ['FANTASY PTS', '17.0', 'scored', 'rest of game', 'ESPN 18.7', 'likely range'] } },
    { exists: '#vPlayers .ph-bar .ph-trk i' },
    { eval: `![...document.querySelectorAll('#vPlayers h2.pv-sec .sm')].some(s => /^\\s*·/.test(s.textContent))` },
    // the drive list is not one word per line: each drive row is at least 200 px wide
    { count: { sel: '#vPlayers .drow', min: 1 } },
    { eval: `[...document.querySelectorAll('#vPlayers .drow')].every(d => d.getBoundingClientRect().width >= 200)` }
  ]);
  expectClean(res);
});

test('T6 / T8 / C7: a free agent\'s page keeps Free agents highlighted; the list hides empty columns, uses words for sources and dim roster changes', () => {
  const res = run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { absent: '#vFA .fa-leg' },
    { eval: `[...new Set([...document.querySelectorAll('#vFA tr.fa-r .fa-pj .fa-src')].map(b => b.textContent))].every(t => ['Mkt', 'ESPN', 'ESPN+', 'Model', 'Live', 'Final', '–'].includes(t))` },
    { eval: `[...document.querySelectorAll('#vFA tr.fa-r .fa-pj .fa-src')].some(b => b.textContent === 'Mkt')` },
    // no row in view has a market-vs-ESPN gap in this fixture: the column is left out and the note says so
    { eval: `![...document.querySelectorAll('#vFA thead th')].some(t => /Mkt vs ESPN/.test(t.innerText))` },
    { text: { sel: '#vFA .fa-note', includes: ['no data in view', 'Mkt vs ESPN'] } },
    { eval: `[...document.querySelectorAll('#vFA .fa-own')].map(c => c.innerText.trim()).some(t => /^\\d+% \\([+−]\\d+\\)$/.test(t))` },
    { absent: '#vFA .fa-own .up' }, { absent: '#vFA .fa-own .dn' },
    { eval: `Math.round(document.querySelector('#vFA thead th.fa-pc').getBoundingClientRect().width)`, want: 340 },
    { click: '#vFA [data-fa="101"]' },
    { visible: '#vPlayers' },
    { eval: `document.getElementById('nFA').getAttribute('aria-selected') === 'true' && document.getElementById('nFA').classList.contains('on') && !document.getElementById('nPlayers').classList.contains('on')` },
    { text: { sel: '#vPlayers .pp-crumb', includes: ['Free agents', '/'] } },
    { click: '#pBack' }, { visible: '#vFA' },
    // wide screens: the rail shows the row under the pointer, from the row's own data
    { size: '3440x1440' },
    { visible: '#vFA .fa-rail' },
    { eval: `(document.querySelector('#vFA tr.fa-r[data-fa="108"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), true)` },
    { text: { sel: '#vFA .fa-rail', includes: ['Player H', '12.8', 'Mkt', 'likely range', '6.3', '21.3', 'over your RB'] } },
    { click: '#vFA .fa-rail .fr-open' }, { visible: '#vPlayers' }
  ]);
  expectClean(res);
});

test('T9 / C6: Projections merges the answer and the math into one card, names the skipped players on one line per reason', () => {
  const res = run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json' },
    { click: '#nMarket' },
    { eval: `document.querySelectorAll('#vMarket .mk-hero').length`, want: 1 },
    { text: { sel: '#vMarket .mk-hero', includes: ['MARKET PROJECTION', 'GOOD MARKET', '27.0', 'Scored', 'Floor', 'Median', 'Ceiling', 'Proj 24.2'], notRe: 'thin: \\d+ price|P25|NaN|ESPN 24\\.2' } },   // TB-04: a live player's own projection is "Proj", never "ESPN"
    { exists: '#vMarket .mk-hero .mk-stack' },
    { text: { sel: '#vMarket', re: '\\S', notRe: 'The math, live|undefined' } },
    { eval: `document.querySelectorAll('#vMarket .np').length < 3` },
    { eval: `(() => { const t = document.querySelector('#vMarket .np .mskip').innerText; return (t.match(/too few/g) || []).length === 1 || t; })()` },
    { eval: `document.querySelectorAll('#vMarket .np-n .term').length >= 3` }
  ]);
  expectClean(res);
});

test('wave 4 tabs render in Daylight with zero console errors', () => {
  const res = run([
    TOUR_OFF, { send: 'snapshot-full.json' },
    { click: '#thFlip' },
    { click: '#nPlayers' }, { count: { sel: '#vPlayers tr.pb-r', min: 10 } },
    { click: '#nMarket' }, { exists: '#vMarket .mk-hero' },
    { click: '#nFA' }, { count: { sel: '#vFA tr.fa-r', min: 3 } },
    { click: '#nSeason' }, { exists: '#vSeason .sst' },
    { eval: `document.documentElement.getAttribute('data-theme')`, want: 'light' }
  ]);
  expectClean(res);
});
