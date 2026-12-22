// Smoke tests of the security wave: the page's Content-Security-Policy (SR-01) refuses a fetch of a local file while the chart modal
// (the one smoke test that opens it, TQ-14), couch mode and the red-zone sound cue still work under it; team logos that are not ESPN's
// never become an image (SR-03: main.js blanks them, this checks the renderer with an empty logo). Same harness as smoke.test.js.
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
const TOUR_OFF = { eval: `(localStorage.setItem('fl.tour', '1'), true)` };

test('CSP: the page cannot read a local file (connect-src \'none\'), and refuses frames, objects, forms and workers (SR-01)', () => {
  const csp = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  for (const d of ["connect-src 'none'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "worker-src 'none'"]) assert.ok(csp.includes(d), d);
  const res = run([
    { send: 'snapshot-full.json' },
    // a fetch of a file next to the page and of a system file: both refused before any read
    { eval: `fetch(location.href.replace(/index\\.html.*$/, 'package.json')).then(() => 'read', e => 'refused: ' + e.name)`, want: 'refused: TypeError' },
    { eval: `new Promise(r => { const x = new XMLHttpRequest(); try { x.open('GET', 'file:///etc/hostname'); x.onload = () => r('read'); x.onerror = () => r('refused'); x.send(); } catch (e) { r('refused'); } })`, want: 'refused' },
    { eval: `new Promise(r => { try { const w = new Worker('data:text/javascript,postMessage(1)'); w.onmessage = () => r('ran'); w.onerror = () => r('refused'); setTimeout(() => r('silent'), 2000); } catch (e) { r('refused'); } })`, want: 'refused' }
  ]);
  assert.deepStrictEqual(res.failures, []);
  // the only console errors are the policy's own refusals
  assert.ok(res.consoleErrors.length >= 1 && res.consoleErrors.every(m => /Content Security Policy|connect-src|worker-src|Refused to/i.test(m)), JSON.stringify(res.consoleErrors));
});

test('under the CSP: the chart modal of a prop opens with its price history and ladder and closes (TQ-14)', () => {
  const res = run([
    TOUR_OFF,
    { send: 'snapshot-full.json' },
    { exists: '#h2h' },
    { exists: '.prop[data-tk]' },
    { eval: `(document.querySelector('.prop[data-tk]').click(), true)` },
    { visible: '#modal .dlg' },
    { exists: '#mTitle' },
    { exists: '#mcv svg.mchart' },                                  // the price history (IPC mhist) drawn
    { count: { sel: '#mlad table.ladt tbody tr', min: 2 } },          // the prop's full ladder beside it
    { exists: '#mlad tr.cur' },                                      // the rung that was clicked is marked
    { eval: `/Kalshi price history/.test(document.querySelector('#modal .dlg').innerText)` },
    { click: '#mClose' },
    { absent: '#modal .dlg' },
    // Escape closes it too, and focus goes back to the chip
    { eval: `(document.querySelector('.prop[data-tk]').click(), true)` },
    { visible: '#modal .dlg' },
    { eval: `(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)` },
    { absent: '#modal .dlg' },
    { calls: { ch: 'mhist', n: 2 } }
  ]);
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
});

test('under the CSP: couch mode and the red-zone sound cue run without a policy error', () => {
  const RZ = `const g = s.games.find(x => x.state === 'in' && x.klive && x.klive.down != null); delete g.klive; g.sit.red = true; g.sit.possText = 'MIA 8'; g.sit.dd = '1st & Goal at MIA 8'; g.sit.poss = g.away.id; g.kalshi.asOf = now;`;
  const res = run([
    TOUR_OFF, { eval: `(localStorage.setItem('fl.rzSound', '1'), true)` },
    { send: 'snapshot-full.json' },
    { send: 'snapshot-full.json', mut: RZ },
    { exists: '#rz:not(.hid) .rzr' },
    { eval: `(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true })), true)` },
    { exists: 'body.couch' },
    { eval: `(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)` },
    { absent: 'body.couch' }
  ]);
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
});

test('a team without a logo (main.js blanks any logo not served by ESPN) shows its initials, never a broken image', () => {
  const res = run([
    TOUR_OFF,
    { send: 'snapshot-full.json', mut: `for (const t of s.teams) t.logo = ''; s.me.logo = ''; s.op.logo = '';` },
    { exists: '#h2h' },
    { eval: `[...document.querySelectorAll('img')].every(i => !i.getAttribute('src') || /^(https:|data:|[^:]+$)/.test(i.getAttribute('src')))` },
    { eval: `[...document.querySelectorAll('img')].filter(i => i.getAttribute('src') && /^file:/i.test(i.src) && !/\\/src\\/renderer\\/img\\//.test(i.src)).length`, want: 0 }
  ]);
  assert.deepStrictEqual({ failures: res.failures, consoleErrors: res.consoleErrors }, { failures: [], consoleErrors: [] });
});
