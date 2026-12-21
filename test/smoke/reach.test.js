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
