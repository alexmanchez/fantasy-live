// The week switcher in the real renderer: the button beside the header's week asks the main process for next week (IPC `week`), a
// snapshot of that week (snap.ahead) names it and offers the way back, and a week whose matchup is not set yet says so.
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
const AHEAD = "s.ahead = true; s.week = s.weekNav.next; s.matchupPeriod = s.week; s.mpWeeks = [s.week]; s.feed = []; for (const t of [s.me, s.op]) { t.act = 0; for (const x of [...t.S, ...t.bn]) { x.act = 0; x.g = { ...x.g, state: 'PRE', frac: 1, gid: null }; } }";

test('week switcher: next week and back', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { text: { sel: '#crumb', re: 'Week 14$' } },
    { text: { sel: '#wkNav', re: '^Week 15 ›$' } },
    { click: '#wkNav' }, { calls: { ch: 'week', n: 1 } },
    { eval: "document.querySelector('#wkNav').disabled", want: true },
    { send: 'snapshot-full.json', mut: AHEAD },
    { text: { sel: '#crumb', re: 'Week 15 · next week$' } },
    { text: { sel: '#wkNav', re: '^‹ Week 14$' } },
    { eval: "document.querySelector('#wkNav').disabled", want: false },
    { text: { sel: '#hero', includes: ['Next week', 'Week 15', 'UPCOMING'], notRe: 'NaN|undefined' } },
    { click: '#nPlayers' }, { count: { sel: '#vPlayers tr.pb-r', min: 1 } },
    { click: '#nMarket' }, { text: { sel: '#vMarket', re: '\\S', notRe: 'error|failed|undefined|NaN' } },
    { click: '#nFA' }, { text: { sel: '#vFA', re: '\\S', notRe: 'error|failed|undefined|NaN' } },
    { click: '#nMatch' }, { click: '#wkNav' }, { calls: { ch: 'week', n: 2 } },
    // no next week to look at (the league's last week): no button
    { send: 'snapshot-full.json', mut: 'delete s.weekNav;' },
    { eval: "document.querySelector('#wkNav').hidden", want: true }
  ]);
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
});

test('week switcher: next week\'s matchup is not set yet', () => {
  const res = run([
    { send: 'snapshot-bye.json', mut: 's.weekNav = { cur: s.week, next: s.week + 1 }; s.week += 1; s.ahead = true; s.tbd = true; s.feed = [];' },
    { text: { sel: '#hero', includes: ['matchup is not set yet', 'ESPN sets it once this week'], notRe: 'NaN|undefined|has no matchup' } },
    { text: { sel: '#wkNav', re: '^‹ Week \\d+$' } },
    { click: '#nPlayers' }, { text: { sel: '#vPlayers', re: '\\S', notRe: 'a bye|NaN|undefined' } }
  ]);
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
});
