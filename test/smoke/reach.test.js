// Smoke tests of the reach fixes (round 3, wave 3): Text size and the zoom of large windows (AC-01), the command center switching once
// (RG-06), keyboard paths with real key presses (AC-09, AC-11, RG-07) and the copy fixes. Same harness as smoke.test.js.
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

const Z = `window.fl.zoomInfo().z`;
const near = (expr, v) => `Math.abs(${expr} - ${v}) < 0.002`;

test('AC-01: Text size multiplies into the window zoom and is not undone by the resize it fires; Settings saves it', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1500x900' }, { send: 'snapshot-full.json' }, { exists: '#h2h .lnk' },
    { eval: near(Z, 1) },
    // the main process sends a new size (Settings or Ctrl +): the page grows and stays grown
    { ipc: ['textSize', 1.3] }, { eval: near(Z, 1.3) }, { wait: 600 }, { eval: near(Z, 1.3) },
    { eval: `Math.round(innerWidth)`, want: 1154 },   // 1500 / 1.3: the layout really is narrower
    // a wide window: the width step times the text size, again stable
    { size: '2000x1000' }, { eval: near(Z, 1.15 * 1.3) }, { wait: 600 }, { eval: near(Z, 1.15 * 1.3) },
    { size: '1500x900' }, { eval: near(Z, 1.3) },
    // an invalid size is ignored
    { ipc: ['textSize', 3] }, { wait: 300 }, { eval: near(Z, 1.3) },
    // Settings: the Text size row shows the size, saving another sends the patch and the page follows
    { click: '#bSet' }, { exists: '#sText' }, { eval: `document.getElementById('sText').value`, want: '1' },   // canned cfg:get still says 1
    { eval: `(() => { const s = document.getElementById('sText'); s.value = '1.15'; s.dispatchEvent(new Event('change', { bubbles: true })); return [...s.options].map(o => o.textContent).join(' '); })()`, want: '90% 100% 115% 130% 150%' },
    { click: '#sSave' }, { eval: near(Z, 1.15) },
    { ipc: ['textSize', 1] }, { eval: near(Z, 1) }
  ]);
  expectClean(res);
});

test('RG-06: the command center switches on once as the window widens through the zoom steps, and stays on', () => {
  const steps = [{ eval: `(localStorage.setItem('fl.tour', '1'), true)` }, { send: 'snapshot-full.json' }];
  for (const [w, on] of [[1700, false], [1850, false], [1920, false], [1960, true], [2000, true], [2100, true], [2450, true], [2519, true], [2600, true]]) steps.push({ size: `${w}x1000` }, { eval: `document.body.classList.contains('cmd')`, want: on });
  // at 130% text a 2000 px window keeps the stacked layout (1538 CSS px would squeeze three columns)
  steps.push({ size: '2000x1000' }, { ipc: ['textSize', 1.3] }, { eval: `document.body.classList.contains('cmd')`, want: false }, { ipc: ['textSize', 1] }, { eval: `document.body.classList.contains('cmd')`, want: true });
  expectClean(run(steps));
});

const ACT = `(() => { const e = document.activeElement; return e ? (e.id || '') + '|' + e.className + '|' + (e.innerText || '').trim().slice(0, 30) : ''; })()`;
const TOP = { eval: `window.__top()` };
test('AC-09: long lists are one Tab stop each; arrow keys move inside; Tab leaves; a list is re-entered where it was left; skip to games', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1500x940' }, { send: 'snapshot-full.json' }, { exists: '#feed .fi .lnk' },
    // one lap: about 40 stops (136 before), and every part of the page still reached, in page order
    { lap: { max: 50, reach: ['#h2h .lnk', '#props table.pr .lnk', '#feed .lnk', '#games .gc', '#ticker2 .tview', '#strip .mc'], order: ['a.skip', '#strip .mc', '#h2h .lnk', '#feed .lnk', '#games .gc', '#ticker2 .tview'], within: { '#games .gc': 45 } } },
    { eval: `window.__lap <= 50 && window.__lap >= 30` },
    // the second skip link lands on the first game card
    TOP, { key: 'Tab', n: 2 }, { eval: `document.activeElement.dataset.skip`, want: 'games' },
    { key: 'Enter' }, { eval: `!!document.activeElement.closest('#games') && document.activeElement.matches('.gc')` },
    // the lineups: skip link, Tab into the table, arrows along its items, Tab out, Shift+Tab back to the item last focused
    TOP, { key: 'Tab' }, { key: 'Enter' }, { eval: `document.activeElement.id`, want: 'h2h' },
    { key: 'Tab' }, { eval: `document.activeElement.closest('table.h2h') !== null && document.activeElement.matches('.lnk')` },
    { eval: `(window.__first = document.activeElement.innerText, true)` },
    { key: 'ArrowDown' }, { eval: `document.activeElement.closest('table.h2h') !== null && document.activeElement.innerText !== window.__first` },
    { key: 'ArrowDown', n: 2 }, { eval: `(window.__third = document.activeElement.innerText, true)` },
    { key: 'Tab' }, { eval: `document.activeElement.id`, want: 'tBench' },
    { key: 'Tab', shift: true }, { eval: `document.activeElement.innerText === window.__third && !!document.activeElement.closest('table.h2h')` },
    { key: 'Home' }, { eval: `document.activeElement.innerText === window.__first` },
    { key: 'End' }, { eval: `(() => { const it = [...document.querySelectorAll('table.h2h [tabindex="0"]')].filter(e => e.getClientRects().length); return document.activeElement === it[it.length - 1]; })()` },
    // the feed: one stop after its toggle; Down moves to the next update; Enter opens that player's page
    { eval: `(document.querySelector('#feed .segs button.on').focus(), true)` },
    { key: 'Tab' }, { eval: `!!document.activeElement.closest('#feed .feed')` },
    { key: 'ArrowDown' }, { eval: `document.activeElement === [...document.querySelectorAll('#feed .feed [tabindex="0"]')][1]` },
    { eval: `document.activeElement.getAttribute('aria-describedby')`, want: 'roveHint' },
    { key: 'Tab' }, { eval: `!!document.activeElement.closest('#games')` },
    { key: 'Tab', shift: true }, { eval: `document.activeElement === [...document.querySelectorAll('#feed .feed [tabindex="0"]')][1]` },
    { key: 'Enter' }, { eval: `!document.getElementById('vPlayers').classList.contains('hid')` }
  ]);
  expectClean(res);
});

test('AC-11: a celebration is read out once in the live region, its animation is hidden from screen readers, Esc closes it', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { send: 'snapshot-full.json' }, { exists: '#h2h .lnk' },
    { click: '#bSet' }, { click: '#sCel' }, { exists: '.celeb, .celeb-toast' },
    { eval: `document.querySelector('.celeb, .celeb-toast').getAttribute('aria-hidden')`, want: 'true' },
    { text: { sel: '#announce', includes: ['TOUCHDOWN!', '+6.0 points.', ' to '], notRe: 'NaN|undefined|6\\.00' } },
    { eval: `document.getElementById('announce').getAttribute('role')`, want: 'status' },
    { eval: `!/\\d\\.\\d\\d/.test(document.querySelector('.celeb, .celeb-toast').innerText)` },   // one decimal, like every other point value (AC-17)
    { key: 'Escape' }, { absent: '.celeb, .celeb-toast' },
    // Esc on a celebration over an open dialog closes the celebration only
    { click: '#bSet' }, { click: '#sCel' }, { exists: '.celeb, .celeb-toast' }, { click: '#bSet' }, { exists: '#modal .dlg' },
    { key: 'Escape' }, { absent: '.celeb, .celeb-toast' }, { eval: `!document.getElementById('modal').classList.contains('hid')` }
  ]);
  expectClean(res);
});

test('RG-07: an open popover follows the snapshot, keeps aria-expanded, and closes when the column holding its term scrolls', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1500x940' }, { send: 'snapshot-full.json' }, { exists: '.sb-pjl' },
    { click: '.sb-pjl' }, { exists: '#flpop' },
    { send: 'snapshot-full.json', mut: `s.me.espn = 150.4;` },
    { text: { sel: '#flpop', includes: ['150.4'] } },
    { eval: `document.querySelector('.sb-pjl').getAttribute('aria-expanded')`, want: 'true' },
    { send: 'snapshot-full.json', mut: `s.me.espn = 151.2;` }, { text: { sel: '#flpop', includes: ['151.2'] } },
    { key: 'Escape' }, { absent: '#flpop' },
    // command center: the columns scroll, not the window
    { size: '2600x1000' }, { exists: 'body.cmd' },
    { eval: `(document.getElementById('c-left').scrollTop = 0, true)` }, { wait: 1200 },   // its scroll event first (a hidden window paints about once a second)
    { click: '#c-left .lr-p' }, { exists: '#flpop' }, { wait: 300 },
    { eval: `(() => { const c = document.getElementById('c-left'), had = !!document.getElementById('flpop'); c.scrollTop += 200; return had && c.scrollTop > 0; })()`, ms: 300 },
    { absent: '#flpop' }
  ]);
  expectClean(res);
});

test('RG-10: in the command center, dragging a widget near the bottom of its column scrolls that column', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '2600x900' }, { send: 'snapshot-full.json' }, { exists: 'body.cmd' },
    { eval: `(() => { const c = document.getElementById('c-left'); c.scrollTop = 0; return c.scrollHeight > c.clientHeight + 100; })()` }, { wait: 1200 },
    { mouse: { type: 'pressed', sel: '#w-h2h .h' } }, { mouse: { type: 'moved', sel: '#c-left', at: 'center' } }, { mouse: { type: 'moved', sel: '#c-left', at: 'bottom' } },
    { exists: 'body.is-dragging' },
    { eval: `document.getElementById('c-left').scrollTop > 40`, ms: 3000 },
    { mouse: { type: 'released', sel: '#c-left', at: 'bottom' } }, { absent: 'body.is-dragging' }
  ]);
  expectClean(res);
});

test('AC-18: a chart whose history fails says so without a retry step and shows the history once a later ask answers', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { send: 'snapshot-full.json' }, { exists: '#props [data-tk]' },
    { fail: ['mhist'] }, { click: '#props [data-tk]' },
    { text: { sel: '#mcv', includes: ["Price history isn't available right now. It will show here when Kalshi answers."], notRe: 'retry|Close and open' } },
    { fail: [] }, { wait: 10200 },
    { exists: '#mcv svg' }, { calls: { ch: 'mhist', n: 2 } },
    { key: 'Escape' }, { absent: '#modal .dlg' }
  ]);
  expectClean(res);
});

test('copy (AC-02, AC-03, AC-06, AC-13 to AC-17): baselines named once and true, price moves in cents, the welcome panel and sign-in line, alerts, settings words', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { send: 'snapshot-signedout.json' },
    { text: { sel: '#hero', includes: ["Your win chance from ESPN, with live Kalshi and Polymarket prices for every NFL game and your players' props", "never stores your password", "sends it only to ESPN"], notRe: 'Win odds from|stored only on this computer' } },
    { send: 'snapshot-full.json' }, { exists: '#h2h .lnk' },
    { text: { sel: '.foot', includes: ['Each ▲▼ names its baseline', 'since kickoff once its game has started', 'Polymarket over the last hour'], notRe: 'is the move over the last 24 hours' } },
    { text: { sel: '#props .h', includes: ['more than 3¢'] } },
    // a change chip: the arrow is hidden from screen readers, which hear words with the unit and the baseline
    { eval: `(() => { const c = document.querySelector('#games .chg.up, #games .chg.dn'); return !!c && c.querySelector('[aria-hidden="true"]').textContent.startsWith(c.classList.contains('up') ? '▲' : '▼') && /^(up|down) \\d+ cents vs (24 hours ago|kickoff|1 hour ago)$/.test(c.querySelector('.vh').textContent) && /¢ vs /.test(c.title); })()` },
    { eval: `[...document.querySelectorAll('[title]')].some(e => / pts vs /.test(e.title))`, want: false },
    // the lineup alerts: projections labelled, no "before kickoff" for a bye
    { text: { sel: '#h2h .lnal', includes: ["is on bye and in your lineup: swap in someone who hasn't played yet", 'Start I. Quarry (proj '], notRe: 'Swap him before kickoff' } },
    // the Season tab: one "Final" (the record in the playoffs), the odds column says what it is; a week that changes nothing says so
    { click: '#nSeason' }, { exists: '#vSeason table.stbl' },
    { eval: `[...document.querySelectorAll('#vSeason table.stbl th')].some(t => t.textContent === 'Reach final')` },
    { text: { sel: '#vSeason', includes: ["Your playoff place doesn't depend on this week."], notRe: 'and the playoff chance is (\\S+); lose and it is \\1' } },
    { click: '#nMatch' },
    { click: '#bSet' }, { eval: `[...document.querySelectorAll('#sCeleb option')].map(o => o.textContent).join(' / ')`, want: 'Both teams / Mine only / Off' }
  ]);
  expectClean(res);
});
