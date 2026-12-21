// Smoke tests of the season's end and the playoff weeks in the real renderer (AL-01, TB-03, DC-07, TB-09, AC-04), the red zone after a
// score (GC-02), a zero-yard play in the GameCast (GC-04), whole player chips on compact game cards (DC-02) and the widget layout reset
// (RG-01). Same harness as smoke.test.js.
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

test('AL-01: after the last week the scorebug shows the last game with its final score, "Season over" and the champion, never 0.0 to 0.0', () => {
  expectClean(run([
    { send: 'snapshot-seasonover.json' },
    { text: { sel: '#hero .sb-r1', includes: ['FINAL', 'Season over · Consolation · Week 17', 'Champion:', 'Team C'] } },
    { text: { sel: '#hero', includes: ['107.2', '125.1'], notRe: 'Final, tied|0\\.0 – 0\\.0|NaN|undefined' } },
    // no game of mine in the last week: the season-over panel, not "no matchup this week"
    { send: 'snapshot-seasonover.json', mut: 'delete s.me; delete s.op; s.bye = true;' },
    { text: { sel: '#hero', includes: ['The season is over.', 'Champion:', 'Team C'], notRe: 'no matchup this week' } }
  ]));
});

// a playoff week built on snapshot-full: my team (1) plays team 2 in a quarterfinal in progress, 3 and 4 have the byes
const PLAYOFF = `const z = s.season; z.phase = 'playoffs'; z.cur = z.regN + 1; z.weeks = {}; s.round = 'Quarterfinal'; s.standingsOff = true; s.standings = [];
  for (const r of z.standings) r.sure = ['po', 'bye'];
  z.bracket = { seeds: [3, 4, 1, 5, 2, 6], byes: [3, 4], champ: 1, rounds: [
    { name: 'Quarterfinal · Week 15', games: [{ a: 1, b: 2, am: 110, bm: 100, p: 0.74, live: true, as: 58.3, bs: 45.9 }, { a: 5, b: 6, am: 120, bm: 105, p: 0.7, live: true, as: 40, bs: 30 }] },
    { name: 'Semifinal · Week 16', games: [{ a: 3, b: 5, am: 130, bm: 120, p: 0.6 }, { a: 4, b: 1, am: 115, bm: 118, p: 0.45 }] },
    { name: 'Final · Week 17', games: [{ a: 3, b: 1, am: 130, bm: 118, p: 0.64 }] }] };`;
test('TB-03 / DC-07 / TB-09: a playoff week names its round, "Your path" is the quarterfinal and the next round, the bracket leads the Season tab', () => {
  expectClean(run([
    { send: 'snapshot-full.json', mut: PLAYOFF },
    { text: { sel: '#hero .sb-wk', includes: ['Quarterfinal · Week 14'] } },
    // the standings card has nothing to say after the regular season: hidden, not "Regular season is over"
    { eval: `getComputedStyle(document.getElementById('w-lg')).display`, want: 'none' },
    { absent: '#standings .mut' },
    { click: '#nSeason' },
    // my live chance is the scorebug model's (63%), not the bracket's pre-game 74%; the semifinal opponent; the odds are simulated
    { text: { sel: '#vSeason .yp', includes: ['Your path', 'QUARTERFINAL · WEEK 15', 'Team B', '58.3 – 45.9 now', '73%', 'SEMIFINAL · WEEK 16', 'if you advance: vs Team D', 'Title', 'simulated'], notRe: 'No regular-season games left|74%|NaN|undefined' } },
    { eval: `(() => { const v = document.getElementById('vSeason'), y = v.querySelector('.yp'), b = v.querySelector('.sbr'), t = v.querySelector('.sst'); return !!(y && b && t) && !!(y.compareDocumentPosition(b) & 4) && !!(b.compareDocumentPosition(t) & 4); })()` },
    // TB-09: no trophy before the title is decided; the last column is the simulation's title favourite
    { text: { sel: '#vSeason .sbr', includes: ['TITLE FAVOURITE'], notRe: '🏆' } },
    // a bye seed: the bye this week, then the winner of the quarterfinal that feeds its semifinal
    { send: 'snapshot-full.json', mut: PLAYOFF + ` z.bracket.seeds = [1, 4, 3, 5, 2, 6]; z.bracket.byes = [1, 4]; z.bracket.rounds[0].games[0] = { a: 3, b: 2, am: 110, bm: 100, p: 0.74, live: true, as: 50, bs: 40 }; z.bracket.rounds[1].games[1] = { a: 1, b: 3, am: 120, bm: 110, p: 0.6 };` },
    { text: { sel: '#vSeason .yp', includes: ['Bye', 'winner of Team C – Team B', 'if you advance: vs Team C'], notRe: 'No regular-season games left|NaN|undefined' } }
  ]));
});

test('AC-04: the Season tab prints a simulated 0 or 1 as <1% / >99%, and 0% / 100% only when settled', () => {
  expectClean(run([
    { send: 'snapshot-full.json', mut: `const r = s.season.standings; r[0].champ = 1; r[0].sure = []; r[11].po = 0; r[11].champ = 0; r[11].sure = []; s.season.weeks['14'][0].p = 0.9996;` },
    { click: '#nSeason' },
    { eval: `(() => { const rows = [...document.querySelectorAll('#vSeason .sst-t tbody tr')]; const first = rows[0].innerText, last = rows[rows.length - 1].innerText; return [/>99%/.test(first) && !/100%/.test(first), /<1%/.test(last) && !/(^|\\s)0%/.test(last)]; })()`, want: [true, true] },
    { text: { sel: '#vSeason .schtbl', includes: ['>99%', '<1%'], notRe: '100%|(^|\\s)0%' } },
    { send: 'snapshot-full.json', mut: `const r = s.season.standings; r[11].po = 0; r[11].champ = 0; r[11].sure = ['po', 'champ'];` },
    { eval: `(() => { const rows = [...document.querySelectorAll('#vSeason .sst-t tbody tr')]; return /(^|\\s)0%/.test(rows[rows.length - 1].innerText); })()` }
  ]));
});

// the live game of snapshot-full (BUF at MIA, 17-14 at 8:12 of the 3rd) right after a BUF touchdown and the extra point: the ball is at
// the try's spot, no down. ESPN: dd '', down -1, isRedZone still on. Kalshi: down null, the spot of the try.
const GID = '401990001';
const ESPN_TRY = `const g = s.games.find(x => x.id === '${GID}'); delete g.klive; Object.assign(g.sit, { red: true, down: -1, dist: 0, dd: '', possText: 'MIA 15', poss: g.away.id, last: 'H.Larkspur extra point is GOOD.' });`;
const K_TRY = over => `const g = s.games.find(x => x.id === '${GID}'); Object.assign(g.sit, { red: true, down: -1, dd: '' }); g.kalshi.asOf = now;
  g.klive = Object.assign({}, g.klive, { down: null, yfd: null, goal: false, pos: 85, possHome: false, last: 'extra point is GOOD.', upd: now - 2000 }, ${JSON.stringify(over)});`;
const CARD = `(() => { const c = document.querySelector('#games .gc[data-gid="${GID}"]'); return c ? [c.querySelector('.clk').dataset.clk, /RED ZONE/.test(c.innerText)] : null; })()`;
test('GC-02: after a touchdown and the extra point there is no red zone (card, strip, field), from either source', () => {
  expectClean(run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { send: 'snapshot-full.json', mut: ESPN_TRY },
    { eval: CARD, want: ['espn', false] }, { exists: '#rz.hid' }, { absent: '#rz .rzr' },
    { send: 'snapshot-full.json', mut: K_TRY({}) },
    { eval: CARD, want: ['kalshi', false] }, { exists: '#rz.hid' }, { absent: '#rz .rzr' },
    // the same spot with a live down is the red zone, on the card and in the strip naming the team with the ball
    { send: 'snapshot-full.json', mut: K_TRY({ down: 1, yfd: 10, goal: false }) },
    { eval: CARD, want: ['kalshi', true] }, { exists: '#rz:not(.hid) .rzr' }, { text: { sel: '#rz', includes: ['RED ZONE', 'BUF'] } }
  ]));
});

test('GC-04: a 0-yard play keeps 0 yards in the GameCast (not a loss made up from the spots)', () => {
  expectClean(run([
    { send: 'snapshot-full.json' },
    { eval: `(() => { const m = { away: { ab: 'BUF' }, home: { ab: 'MIA' } }, inc = { s: 44, e: 56, y: 0, t: 'A.Ashgrove pass incomplete short right', ty: 'Pass Incompletion', dd: '4th & 2' };
      return [window.GC.prep(inc, m, 1).y, window.GC.prep({ ...inc, y: undefined }, m, 1).y, window.GC.prep({ s: 30, e: 37, y: 7, t: 'B.Fairweather run for 7 yards', ty: 'Rush' }, m, 1).y]; })()`, want: [0, 12, 7] }
  ]));
});

test('DC-02: compact game cards show every player chip whole, also on a second and third row', () => {
  const MANY = `const g = s.games.find(x => x.state === 'in'); const p = (n, i) => ({ id: 9000 + i, n, act: 5.1 + i, live: 11.2 + i, rem: 6, pos: 'WR', ab: g.home.ab });
    s.byGame[g.id] = { gid: g.id, net: 3, me: ['C. Longername', 'D. Henryson', 'E. Westwood', 'F. Northcott'].map(p), op: ['Commanders D/ST', 'G. Hartfield', 'H. Ironsides'].map((n, i) => p(n, i + 5)) };`;
  expectClean(run([
    { send: 'd-four-live.json', mut: MANY },
    { exists: '#games .gc.dense .chips' },
    { eval: `(() => { const c = [...document.querySelectorAll('#games .gc.dense .chips')].find(x => x.children.length >= 7); if (!c) return 'no card with the chips'; const r = c.getBoundingClientRect();
      const rows = new Set([...c.children].map(x => Math.round(x.getBoundingClientRect().top))).size;
      return rows >= 2 && c.scrollHeight <= c.clientHeight + 1 && [...c.children].every(x => { const b = x.getBoundingClientRect(); return b.bottom <= r.bottom + 0.5 && b.height > 10; }) || 'clipped: ' + rows + ' rows, ' + c.scrollHeight + ' > ' + c.clientHeight; })()` }
  ]));
});

test('RG-01: "Reset widget layout" puts a dragged widget back in its default column', () => {
  const DRAG = `(() => { const h = document.querySelector('#w-lg .h'), dst = document.getElementById('c-right'); if (!h || !dst) return 'missing';
    const a = h.getBoundingClientRect(), ev = (t, x, y) => document.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId: 1 }));
    h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: a.left + 20, clientY: a.top + 8, pointerId: 1 }));
    ev('pointermove', a.left + 40, a.top + 30);
    // the point to drop on must be on screen (elementsFromPoint), away from the auto-scroll edges
    dst.scrollIntoView({ block: 'center' }); const b = dst.getBoundingClientRect(), x = b.left + b.width / 2, y = Math.min(Math.max(b.top + 40, 120), innerHeight - 120);
    ev('pointermove', x, y); ev('pointermove', x, y + 2); ev('pointerup', x, y + 2); return true; })()`;
  expectClean(run([
    // the two widget columns exist side by side in the command center (from a 1955 px window, zoom.js cmdOn; a 2200 px window is 1913 CSS px after the page zoom)
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` }, { size: '2200x1100' },
    { send: 'snapshot-full.json' },
    { eval: `document.getElementById('w-lg').parentElement.id`, want: 'c-left' },
    { eval: DRAG },
    { eval: `document.getElementById('w-lg').parentElement.id`, want: 'c-right' },
    { eval: `JSON.parse(localStorage.getItem('fl.layout3'))['c-right'].includes('w-lg')` },
    { wait: 600 },   // the click right after a drag is swallowed (layout.js)
    { click: '#bSet' }, { click: '#sLay' }, { click: '#sLayYes' },
    { wait: 1500 },
    { send: 'snapshot-full.json' },
    { eval: `[localStorage.getItem('fl.layout3'), document.getElementById('w-lg').parentElement.id]`, want: [null, 'c-left'] }
  ]));
});
