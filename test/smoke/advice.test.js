// Smoke tests of the wave-2 advice fixes (Free agents, Players board, Projections, the "who has been closer" card) in the real renderer.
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

test('TB-01 / TB-08 / TB-16: Free agents compare with my best lineup, started games sit with the finished, the default order marks no column', () => {
  expectClean(run([
    TOUR_OFF, { size: '1920x1080' },
    // one free agent in a game that has started
    { send: 'snapshot-full.json', mut: `const x = s.fa.rows.find(r => r.state === 'PRE' && !r.up); x.state = 'LIVE'; x.clock = '8:12 - 3rd';` },
    { click: '#nFA' },
    { text: { sel: '#vFA', includes: ['vs J. Valemont (bench)'] } },
    { eval: `document.getElementById('vFA').textContent.includes('Game started, played or on bye')` },
    { eval: `!document.querySelector('#vFA th[aria-sort]') && !/▾/.test(document.querySelector('#vFA thead').innerText)` },
    { click: '#vFA [data-fasort="up"]' },
    { eval: `document.querySelectorAll('#vFA th[aria-sort="descending"]').length === 1` },
  ]));
});

test('DC-03 / TB-05 / TB-06: TD % shows half-point prices whole, the RB yards line is rushing, my D/ST carries the model in the Market column', () => {
  expectClean(run([
    TOUR_OFF, { size: '1280x800' },
    { send: 'snapshot-full.json', mut: `for (const it of Object.values(s.propsById).flat()) for (const r of it.ladder || []) if (it.label === 'TD' && r.strike === 0.5 && r.p != null) r.p = 0.375;
      const rb = s.me.S.find(p => p.pos === 'RB');
      if (rb) s.propsById[rb.id] = [{ ser: 'KXNFLRECYDS', label: 'Rec yds', main: { line: '15+', strike: 14.5, p: 0.5, src: 'mid' }, ladder: [] }, { ser: 'KXNFLRSHYDS', label: 'Rush yds', main: { line: '60+', strike: 59.5, p: 0.485, src: 'mid' }, ladder: [] }];` },
    { click: '#nPlayers' },
    { eval: `(() => { const tds = [...document.querySelectorAll('#vPlayers tr.pb-r td:nth-child(8)')].filter(td => /37\\.5%/.test(td.innerText)); return tds.length > 0 && tds.every(td => td.scrollWidth <= td.clientWidth + 1) || tds.map(td => td.innerText + ' ' + td.scrollWidth + '/' + td.clientWidth).join(', '); })()` },
    { eval: `(() => { const r = [...document.querySelectorAll('#vPlayers section.me tr.pb-r')].find(r => /Rush/.test(r.querySelector('.pb-y').innerText)); return !!r && /Rush 60\\+/.test(r.querySelector('.pb-y').innerText); })()` },
    { eval: `(() => { const r = [...document.querySelectorAll('#vPlayers section.me tr.pb-r')].find(r => /D\\/ST/.test(r.innerText)); return !!r && /model/.test(r.children[5].innerText); })()` },
  ]));
});

test('TB-10: on a playoff bye the Players and Projections tabs show my roster with a note', () => {
  expectClean(run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json', mut: `s.byeTeam = { id: s.me.id, name: s.me.name, abbrev: s.me.abbrev, logo: s.me.logo, rec: s.me.rec, act: s.me.act, live: s.me.live, S: s.me.S, bn: s.me.bn }; delete s.me; delete s.op; delete s.props; delete s.alerts; s.bye = true;` },
    { click: '#nPlayers' },
    { text: { sel: '#vPlayers', includes: ['Your team has no matchup this week (a bye)'] } },
    { count: { sel: '#vPlayers section.me tr.pb-r', min: 5 } },
    { eval: `!document.querySelector('#vPlayers section.op') && !document.querySelector('#vPlayers [data-pf="op"]')` },
    { click: '#nMarket' },
    { text: { sel: '#vMarket', includes: ['a bye'], notRe: 'nothing to show here' } },
  ]));
});

test('AM-01 / AC-05: the scorecard says "too early to call" without a significant split', () => {
  expectClean(run([
    TOUR_OFF, { size: '1920x1080' },
    { send: 'snapshot-full.json', mut: `s.acc = { n: 107, mkt: 58, espn: 45, tie: 4, maeMkt: 5.5, maeEspn: 5.7, weeks: 2, call: null, flagged: { n: 14, mkt: 8, espn: 6, tie: 0, call: null } };` },
    { click: '#nMarket' },
    { text: { sel: '#vMarket', includes: ["So far it's about even", 'Too early to call (2 weeks)', 'Too few to judge'], notRe: '54%' } },
  ]));
});
