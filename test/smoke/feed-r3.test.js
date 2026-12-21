// Smoke tests of the round-3 feed fixes in the real renderer: a row that settles into a touchdown is celebrated once (GC-03), the
// win-chance line under an item is its own move (AS-03), and the Live feed keeps the reader's row at its 300-row cap (RG-03).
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
// Feed rows: [player id, name, pos, points, extra fields], mine unless extra says otherwise, row i stamped t0 - i (a row keeps its identity).
const rows = (list, t0) => `const mk = (i, [id, n, pos, d, x]) => ({ t: ${t0} - i, id, n, pos, ab: 'BUF', head: '', d, act: 20, tid: s.me.id, team: s.me.name, tot: 100, oppName: s.op.name, oppTot: 90, mine: true, opp: false, play: '', ...x });
  s.feed = ${JSON.stringify(list)}.map((r, i) => mk(i, r));`;
const WATCH = `(window.__c = [], new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && (n.classList.contains('celeb') || n.classList.contains('celeb-toast'))) window.__c.push({ kind: n.dataset.kind }); }).observe(document.body, { childList: true }), true)`;
const TDP = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD.';

test('GC-03: a row whose touchdown text came after its points is celebrated once, also when it settled more than a minute after the change', () => {
  const T0 = Date.now() - 80000;   // the points came 80 s ago; the text arrives now (st)
  const waiting = [41, 'Late Text', 'WR', 7.2, { unmatched: true }];
  const settled = x => [41, 'Late Text', 'WR', 7.2, { td: true, scorer: true, play: TDP, playKey: 'g|1|41', playId: 'g|1', ...x }];
  const caught = [42, 'Away Player', 'RB', 6.5, { catchup: true }];
  const res = run([
    { send: 'u2-feed.json' }, { eval: WATCH },
    { send: 'u2-feed.json', mut: rows([waiting, caught], T0) },
    { wait: 400 }, { eval: 'window.__c.length', want: 0 },
    { send: 'u2-feed.json', mut: rows([settled({}), caught], T0) + ' s.feed[0].st = now;' },
    { eval: 'window.__c.map(c => c.kind)', want: ['TOUCHDOWN!'] },
    { send: 'u2-feed.json', mut: rows([settled({ d: 7.4 }), caught], T0) + ' s.feed[0].st = now - 3000;' },
    { wait: 400 }, { eval: 'window.__c.length', want: 1 },   // never twice
    // without st, an 80-second-old row is old news: nothing
    { send: 'u2-feed.json', mut: rows([[43, 'Old Text', 'WR', 7, { unmatched: true }]], T0 - 5) },
    { send: 'u2-feed.json', mut: rows([[43, 'Old Text', 'WR', 7, { td: true, scorer: true, play: TDP, playKey: 'g|2|43', playId: 'g|2' }]], T0 - 5) },
    { wait: 400 }, { eval: 'window.__c.length', want: 1 }
  ]);
  expectClean(res);
});

test('AS-03: the win-chance line shows the move from the reading before the change to the reading that holds it', () => {
  const T0 = Date.now() - 30000;
  const res = run([
    { send: 'u2-feed.json', mut: rows([[51, 'Win Mover', 'WR', 6, { play: TDP, playKey: 'g|1|51', playId: 'g|1', td: true, scorer: true }]], T0) +
      ` s.hist = [{ t: ${T0} - 60000, wp: 0.5, me: 94, op: 90 }, { t: ${T0} - 8000, wp: 0.52, me: 94, op: 90 }, { t: ${T0}, wp: 0.61, me: 100, op: 90 }, { t: ${T0} + 20000, wp: 0.6, me: 100, op: 91 }];` },
    { text: { sel: '#feed', includes: ['Win Mover', '52% → 61%'] } }
  ]);
  expectClean(res);
});

test('RG-03: at the 300-row cap new items do not move the row being read', () => {
  const T0 = Date.now() - 600000, N = 330;
  const mk = `const mk = i => ({ t: ${T0} - i * 1000, id: 1000 + i, n: 'Row ' + i, pos: 'WR', ab: 'BUF', head: '', d: 1, act: 20, tid: s.me.id, team: s.me.name, tot: 100, oppName: s.op.name, oppTot: 90, mine: true, opp: false, play: 'A play ' + i });`;
  const base = `${mk} s.feed = Array.from({ length: ${N} }, (_, i) => mk(i));`;
  const more = `${mk} s.feed = [...[3, 2, 1].map(j => ({ ...mk(-j), id: 5000 + j, n: 'New ' + j })), ...Array.from({ length: ${N} }, (_, i) => mk(i))];`;
  const where = `(() => { const f = document.querySelector('#feed .feed'), r = [...f.querySelectorAll('.fi')].find(e => /^Row 120\\b/.test(e.innerText)); return r ? Math.round(r.getBoundingClientRect().top - f.getBoundingClientRect().top) : null; })()`;
  const res = run([
    { send: 'u2-feed.json', mut: base },
    { eval: `document.querySelectorAll('#feed .fi').length`, want: 300 },
    { eval: `(() => { const f = document.querySelector('#feed .feed'), r = [...f.querySelectorAll('.fi')].find(e => /^Row 120\\b/.test(e.innerText)); f.scrollTop += r.getBoundingClientRect().top - f.getBoundingClientRect().top - 40; window.__y = ${where}; return f.scrollTop > 100 && Math.abs(window.__y - 40) <= 2; })()` },
    { send: 'u2-feed.json', mut: more },
    { eval: `document.querySelectorAll('#feed .fi').length === 300 && /New 3/.test(document.querySelector('#feed .fi').innerText)` },
    { eval: `Math.abs(${where} - window.__y) <= 2` }
  ]);
  expectClean(res);
});
