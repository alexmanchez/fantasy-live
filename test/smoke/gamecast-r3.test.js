// Smoke tests of the round-3 GameCast fixes in the real renderer: possession from the live drive after a kickoff (GC-07), the command
// center keeps the field full width (GC-08), a postponed game (GC-09), reduced motion draws a clicked play (GC-10), overtimes (GC-12).
// Same harness as smoke.test.js.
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
const GC_GAME = '401873088';
// the live game right after a kickoff: ESPN has a ball spot but no possession, Kalshi has nothing; the current drive is the home team's
const kickoff = `const g = s.games.find(x => x.id === '${GC_GAME}'); g.klive = null;
  g.sit = { ...g.sit, poss: null, possText: g.home.ab + ' 30', dd: '', down: -1, dist: 0, red: false };
  g.drive = { id: 'k1', away: false, start: 70, live: true, desc: '1 play, 0 yards', result: '', plays: [{ s: 35, e: 70, y: 29, ty: 'Kickoff', dd: '', t: 'X.Kicker kicks 64 yards from ' + g.away.ab + ' 35 to ' + g.home.ab + ' 1. Y.Returner to ' + g.home.ab + ' 30 for 29 yards.', sc: false }] };
  g.drives = [{ id: 'k1', ab: g.home.ab, away: false, desc: '1 play', result: '', isScore: false, q: 5, startText: g.home.ab + ' 30', endText: '', n: 1 }, { id: 'k0', ab: g.away.ab, away: true, desc: '5 plays', result: 'Punt', isScore: false, q: 6, startText: '', endText: '', n: 5 }];
  g.away.ls = [7, 0, 3, 7, 3, 3]; g.home.ls = [0, 10, 7, 3, 3, 0];`;
const box = `.gcast[data-gcg="${GC_GAME}"]`;

test('GC-07 / GC-12: possession from the live drive after a kickoff; two overtimes are summed and named OT, 2OT', () => {
  const res = run([
    { send: 'd-four-live.json', mut: kickoff },
    { click: `#games .gc[data-gid="${GC_GAME}"]` },
    { exists: box },
    { exists: `${box} .bfs .poss` },
    { eval: `[...document.querySelectorAll('${box} .dtabs .seg')].map(b => b.textContent).slice(2).join(',')`, want: 'OT,2OT' },
    { eval: `[...document.querySelectorAll('${box} .lsc tbody tr')].map(r => r.children[5].textContent).join(',')`, want: '6,3' }
  ]);
  expectClean(res);
});

test('GC-09: a postponed game is not called Final', () => {
  const res = run([
    { send: 'd-four-live.json', mut: `const g = s.games.find(x => x.id === '${GC_GAME}'); g.state = 'post'; g.stName = 'STATUS_POSTPONED'; g.detail = 'Postponed'; g.away.score = 0; g.home.score = 0;` },
    { click: `#games .gfin-h` },
    { eval: `[...document.querySelectorAll('#games .gfr')].some(r => /^Postponed:/.test(r.getAttribute('aria-label')))`, want: true }
  ]);
  expectClean(res);
});

test('GC-10: with reduced motion a clicked play is drawn in its final state, and the loop rests', () => {
  const res = run([
    { eval: `(document.documentElement.dataset.motion = 'reduce', true)` },
    { send: 'd-four-live.json', mut: kickoff },
    { click: `#games .gc[data-gid="${GC_GAME}"]` },
    { exists: box },
    { eval: `(window.GC.play('g${GC_GAME}', 0), true)`, want: true },
    { wait: 300 },
    { eval: `(() => { const p = window.GC.peek('g${GC_GAME}'); return p.playing === 0 && p.queued === 0 && p.looping === false; })()`, want: true }
  ]);
  expectClean(res);
});

test('GC-08: in the command center the field keeps the column width as the window grows (3100 to 3840 px)', () => {
  const res = run([
    { send: 'd-four-live.json' },
    { click: `#games .gc[data-gid="${GC_GAME}"]` },
    { exists: box },
    { size: '3100x1400' }, { send: 'd-four-live.json' },
    { eval: `window.__w = document.querySelector('${box} canvas.gcfx').clientWidth * devicePixelRatio, document.body.classList.contains('cmd')`, want: true },
    { size: '3840x1600' }, { send: 'd-four-live.json' },
    { eval: `(() => { const c = document.querySelector('${box} canvas.gcfx'); return document.body.classList.contains('cmd') && c.clientWidth * devicePixelRatio > window.__w && c.clientWidth >= document.querySelector('${box}').clientWidth - 40; })()`, want: true }
  ]);
  expectClean(res);
});
