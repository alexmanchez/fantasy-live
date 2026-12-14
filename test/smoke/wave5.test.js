// Smoke tests of the wave-5 game-day features in the real renderer: the bench check on the Lineups card (bench.js), the start / sit
// compare dialog (startsit.js) and couch mode (couch.js). Same harness as smoke.test.js.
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
// every player of my team final, with points for the ones that had not played: the bench check may speak
const ALL_FINAL = "const pts = { 'E. Underhill': 4.1, 'F. Brightwater': 9.3, 'Chiefs D/ST': 6, 'I. Quarry': 17.8, 'J. Valemont': 3.2 }; for (const x of [...s.me.S, ...s.me.bn]) if (x.g.state !== 'BYE') { x.g.state = 'FINAL'; if (x.n in pts) x.act = pts[x.n]; }";

test('bench check: silent while a player is still to play, then the best lineup and its swaps once all are final', () => {
  const res = run([
    { send: 'snapshot-full.json' }, { exists: '#h2h table.h2h' }, { absent: '.bnr' },
    { send: 'snapshot-full.json', mut: ALL_FINAL },
    { text: { sel: '.bnr', includes: ['Best possible lineup 94.6', 'scored 77.7', '16.9', 'I. Quarry', 'over', 'E. Underhill', 'at WR'], notRe: 'NaN|undefined' } },
    // an old snapshot without player.el says nothing rather than guess
    { send: 'snapshot-full.json', mut: ALL_FINAL + ' for (const x of s.me.S) delete x.el;' }, { absent: '.bnr' }
  ]);
  expectClean(res);
});

test('start / sit compare: opens from the Lineups card with the suggested pair, labels the verdict, keeps focus inside, Esc closes', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { click: '#tCmp' },
    { exists: '#modal .dlg.ss[role="dialog"]' },
    { eval: "document.querySelectorAll('#ssBody input[data-ss]:checked').length", want: 2 },
    { count: { sel: '.ss-row .ss-bar', min: 2 } },
    { text: { sel: '#ssBody', includes: ['ESPN', 'Market', 'Likely range', 'KALSHI', 'MARKET VIEW · MODEL'], notRe: 'NaN|undefined' } },
    // a third player, then a fourth is refused (up to three)
    { eval: "(document.querySelector('#ssBody input[data-ss]:not(:checked)').click(), document.querySelectorAll('#ssBody input[data-ss]:checked').length)", want: 3 },
    { eval: "[...document.querySelectorAll('#ssBody input[data-ss]:not(:checked)')].every(i => i.disabled)" },
    { eval: "document.getElementById('modal').contains(document.activeElement)" },
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), document.getElementById('modal').classList.contains('hid')" }
  ]);
  expectClean(res);
});

test('couch mode: F9 shows the ten-foot view, Esc leaves it and the page is as before', () => {
  const res = run([
    { send: 'snapshot-full.json' }, { exists: '#hero.sb' },
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true })), document.body.classList.contains('couch')" },
    { visible: '#couch .cz-n' },
    { text: { sel: '#couch', includes: ['58.3', '45.9', 'ESPN win chance', 'MODEL', 'A. Ashgrove', 'Esc or F9'], notRe: 'NaN|undefined' } },
    // no small text: nothing in the layer under 18 CSS px
    { eval: "[...document.querySelectorAll('#couch *')].filter(e => e.childElementCount === 0 && e.textContent.trim()).every(e => parseFloat(getComputedStyle(e).fontSize) >= 18)" },
    { send: 'snapshot-full.json', set: { 'me.act': 61.3 } }, { text: { sel: '#couch .cz-n', includes: ['61.3'] } },
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), document.body.classList.contains('couch')", want: false },
    { eval: "document.getElementById('couch').classList.contains('hid')" },
    { visible: '#hero.sb' },
    // F9 is a toggle; Settings offers it too
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true })), document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true })), document.body.classList.contains('couch')", want: false },
    { click: '#bSet' }, { click: '#sCouch' }, { eval: "document.body.classList.contains('couch')" }
  ]);
  expectClean(res);
});
