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

test('weather: a game card badges only material conditions, a lineup row marks a weather-adjusted projection, Compare applies the tiebreaker rule', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    // the live game has heavy rain, the upcoming one wind and deep cold; the final game has no badge
    { eval: "[...document.querySelectorAll('#c-side .wxl')].map(e => [...e.querySelectorAll('.wxb')].map(b => b.textContent).join('+')).join(' | ')", want: 'Heavy rain | Wind 24 mph+14°F' },
    { eval: "document.querySelectorAll('#h2h .lr-wx').length > 4 && !!document.querySelector('.wxl[title*=\"Open-Meteo\"]')", want: true },
    { click: '#tCmp' },
    { text: { sel: '#ssBody', includes: ['WEATHER', 'Wind 24 mph', 'ESPN 13.5 becomes 11.5', 'WEATHER · TIEBREAKER', '27% apart', 'tiebreaker only', 'Market projections are not adjusted for weather; the prices may already reflect the forecast.'], notRe: 'NaN|undefined' } },
    // an ordinary day and a dome: no badge, no chip, no weather line; the dome is named once on the card
    { send: 'snapshot-full.json', mut: "for (const g of s.games) { if (g.wx) g.wx = g.state === 'in' ? { roof: 'dome' } : { roof: 'open', temp: 55, wind: 6, rain: 0, snow: 0, k: [] }; } for (const t of [s.me, s.op]) for (const x of [...t.S, ...t.bn]) delete x.wx;" },
    { eval: "document.querySelectorAll('.wxl, .lr-wx, .ss-wv').length", want: 0 },
    { text: { sel: '#c-side', includes: ['Dome'] } }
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
    { text: { sel: '#couch', includes: ['58.3', '38.7', 'ESPN win chance', 'MODEL', 'A. Ashgrove', 'Esc or F9'], notRe: 'NaN|undefined' } },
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

test('round 3 projections: a near tie prints two decimals and its true margin, win chances never 0% / 100% while open, an empty slot and the market\'s "done" are written from data', () => {
  const MUT = "s.me.act = 76.94; s.op.act = 76.9; s.me.winProb = 0.996; s.op.winProb = 0.004; s.wp = 0.9991;"
    + " const b = s.me.S.find(x => x.n === 'B. Fairweather'); b.done = 'market'; delete b.mkt; b.live = b.act; b.rem = 0;"
    + " s.alerts = [{ lvl: 'red', kind: 'empty', slot: '<b id=xse>FLEX</b>', n: 'W. <img id=xssn src=x>', id: 1, pts: 8 }, { lvl: 'red', kind: 'empty', slot: 'K' }];";
  const res = run([
    { send: 'snapshot-full.json', mut: MUT }, { exists: '#hero.sb' },
    { eval: "[...document.querySelectorAll('#hero .sb-sc')].map(e => e.textContent).join(' ')", want: '76.94 76.90' },
    { text: { sel: '#hero .sb-mid', includes: ['Leading by 0.04'], notRe: 'Tied' } },
    { text: { sel: '#hero .sb-wp', includes: ['>99%', '<1%', 'MODEL'], notRe: '100%|\\b0%' } },
    { text: { sel: '#h2h .lnal', includes: ['slot is empty and scores nothing', 'Start W. <img id=xssn src=x> (8.0) there.', 'Your K slot is empty and scores nothing.'] } },
    { absent: '#xse' }, { absent: '#xssn' },
    { eval: "[...document.querySelectorAll('#h2h .lr-done')].some(e => /not injury news/.test(e.dataset.pop) && /^proj /.test(e.textContent))", want: true },
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true })), document.body.classList.contains('couch')" },
    { text: { sel: '#couch', includes: ['76.94', '76.90', '>99%', '<1%'], notRe: '100%|NaN|undefined' } },
    { eval: "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), document.body.classList.contains('couch')", want: false }
  ]);
  expectClean(res);
});

test('expected points: Free agents flags a buy-low player and filters to him, the player page and Compare show scored against expected, with the source named', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { click: '#nFA' },
    // the one free agent with a real workload and little to show for it carries the chip; the column and the filter are there.
    // His game is on, so he is in the folded "Game started" group: the Buy low filter lists him without opening it
    { eval: "document.querySelectorAll('#vFA tr.fa-r .xchip.buy').length", want: 0 },
    { click: '[data-faplayed]' },
    { eval: "[...document.querySelectorAll('#vFA tr.fa-r')].filter(r => r.querySelector('.xchip.buy')).map(r => r.querySelector('b.ell').textContent).join()", want: 'Marlo Redfern' },
    { text: { sel: '#vFA thead', includes: ['Workload'] } },
    { eval: "document.querySelector('#vFA .xchip.buy').title.includes('ffopportunity') && document.querySelector('#vFA .xchip.buy').title.includes('through Week 13')", want: true },
    { click: '[data-fabl]' },
    { eval: "document.querySelectorAll('#vFA tr.fa-r').length", want: 1 },
    { text: { sel: '#vFA tr.fa-r .fa-xp', includes: ['15.4', '−9.8'], notRe: 'NaN|undefined' } },
    { click: '[data-fabl]' }, { click: '[data-faplayed]' },
    { eval: "document.querySelectorAll('#vFA tr.fa-r .xchip.buy').length", want: 0 },
    { click: '[data-fabl]' },
    { eval: "document.querySelectorAll('#vFA tr.fa-r').length", want: 1 },
    { click: '[data-fabl]' },
    // a roster player's page: the card from the game-log answer, the Exp column in the log, the credit line
    { click: '#nPlayers' }, { click: '#vPlayers [data-pid]' }, { wait: 600 },
    { text: { sel: '#xpc', includes: ['Actual vs expected', 'through Week 1', '12.1', '9.4', 'Touchdowns', 'too few to read anything into', 'Model output', 'ffopportunity (ffverse), CC BY-SA 4.0'], notRe: 'NaN|undefined' } },
    { text: { sel: '#glog thead', includes: ['Exp'] } },
    // Compare: one workload line per player who has the data
    { click: '#nMatch' }, { click: '#tCmp' },
    { text: { sel: '#ssBody .ss-xp', includes: ['WORKLOAD', 'last 4 (Wk 10–13)', 'scored', 'workload worth'], notRe: 'NaN|undefined' } },
    { click: '#ssClose' },
    // no expected-points data (before the file is read, or an older snapshot): no column, no filter, no chip, no card
    { send: 'snapshot-full.json', mut: "delete s.ep; for (const t of [s.me, s.op]) for (const x of [...t.S, ...t.bn]) delete x.ep; for (const x of [...s.fa.rows, ...s.fa.dst]) delete x.ep;" },
    { click: '#nFA' },
    { eval: "document.querySelectorAll('#vFA .xchip, #vFA [data-fabl], #vFA .fa-xp').length", want: 0 }
  ]);
  expectClean(res);
});
