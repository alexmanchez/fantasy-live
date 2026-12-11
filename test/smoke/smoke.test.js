// Smoke tests: the real renderer (index.html + src/renderer + preload.js) runs in a hidden Electron window fed with the
// sanitised fixtures in test/fixtures. Each case is one Electron launch running harness-main.js with a plan.
// Run: node --test test/smoke/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const electron = require('electron'); // from plain node this is the path of electron.exe

const MAIN = path.join(__dirname, 'harness-main.js');
const FIX = path.join(__dirname, '..', 'fixtures');
const live = JSON.parse(fs.readFileSync(path.join(FIX, 'snapshot-live.json'), 'utf8'));
const ME = live.me.name, OP = live.op.name;
const FIRST_STANDING = live.standings[0].name;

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

const TABS = [
  { click: '#nMatch' }, { exists: '#hero' },
  { click: '#nPlayers' }, { count: { sel: '.pcard', min: 1 } },
  { click: '#nMarket' }, { text: { sel: '#vMarket', re: '\\S', notRe: 'error|failed|undefined|NaN' } },
  { click: '#nSeason' }, { count: { sel: '#vSeason table.stbl tbody tr', min: 1 } },
  { click: '#nFA' }, { text: { sel: '#vFA', re: '\\S', notRe: 'error|failed|undefined|NaN' } }
];
// signed out there is no league to show: the tabs only have to render without errors
const CLICK_ALL = [{ click: '#nPlayers' }, { click: '#nMarket' }, { click: '#nSeason' }, { click: '#nFA' }, { click: '#nMatch' }, { exists: '#hero' }];

test('live: matchup hero, lineups and sidebar game cards or final rows render', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { exists: '#hero' },
    { text: { sel: '#hero h1', includes: [ME, OP] } },
    { text: { sel: '#hero .big', re: '\\d+\\.\\d' } },
    { count: { sel: '#h2h table.h2h tbody tr', min: 1 } },
    { count: { sel: '#games .gc, #games .gfr', min: 1 } }
  ]);
  expectClean(res);
});

test('live: players tab lists cards and a player page shows the game log', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nPlayers' },
    { count: { sel: '.pcard', min: 1 } },
    { click: '.pcard' },
    { exists: '#glog table.glog' },
    { text: { sel: '#glog', includes: ['WK'] } }
  ]);
  expectClean(res);
});

test('live: market tab renders without error text', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nMarket' },
    { text: { sel: '#vMarket', re: '\\S', notRe: 'error|failed|undefined|NaN' } }
  ]);
  expectClean(res);
});

test('live: free agents tab ranks available players and labels each number', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { count: { sel: '#vFA tr.fa-r', min: 8 } },
    { text: { sel: '#vFA', includes: ['Player A', 'vs your starter'], re: 'Market[\\s\\S]*ESPN', notRe: 'undefined|NaN|null' } },
    { absent: '#vFA tr.fa-r.taken' },
    { click: '#vFA [data-fapos="D/ST"]' },
    { count: { sel: '#vFA tr.fa-r', min: 4 } },
    { absent: '#vFA tr.fa-r.taken' },
    { click: '#vFA [data-faavail]' },
    { count: { sel: '#vFA tr.fa-r.taken', min: 2 } },
    { click: '#vFA [data-fasort="own"]' },
    { exists: '#vFA .fa-th.on[data-fasort="own"]' },
    { click: '#vFA [data-fapos="K"]' },
    { count: { sel: '#vFA tr.fa-r', min: 2 } }
  ]);
  expectClean(res);
});

test('live: a free agent opens the full player page with the market math next to ESPN, and back returns to the list', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { click: '#vFA [data-fa="101"]' },
    { visible: '#vPlayers' },
    { text: { sel: '#vPlayers', includes: ['Market vs ESPN', 'Rec yds', 'Everything else', 'Kalshi props', 'Game log', 'Free agents'], notRe: 'undefined|NaN|Loading player' } },
    { exists: '#glog table.glog' },
    { send: 'snapshot-live.json' },
    { text: { sel: '#vPlayers', includes: ['Market vs ESPN'] } },
    { click: '#nMarket' },
    { text: { sel: '#vMarket', includes: ['Free agent', 'P. A'], notRe: 'undefined|NaN' } },
    { click: '#nFA' },
    { click: '#vFA [data-fa="101"]' },
    { click: '#pBack' },
    { visible: '#vFA' },
    { count: { sel: '#vFA tr.fa-r', min: 8 } }
  ]);
  expectClean(res);
});

test('live: a defense opens a player page with the D/ST model, the points-allowed chances and the Kalshi over/under prices', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { click: '#vFA [data-fapos="D/ST"]' },
    { click: '#vFA [data-fa="-16001"]' },
    { visible: '#vPlayers' },
    { text: { sel: '#vPlayers', includes: ['Aaa D/ST', 'D/ST model', 'Points allowed', 'Sacks', 'model output', 'Over 17.5', 'team total', 'touchdown', '22%'], notRe: 'undefined|NaN' } },
    { click: '#pBack' },
    { visible: '#vFA' }
  ]);
  expectClean(res);
});

test('live: season tab renders the standings table', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nSeason' },
    { count: { sel: '#vSeason table.stbl tbody tr', min: live.standings.length } },
    { text: { sel: '#vSeason', includes: [FIRST_STANDING] } }
  ]);
  expectClean(res);
});

test('live: every tab renders in Daylight theme with zero console errors', () => {
  const res = run([{ send: 'snapshot-live.json' }, { theme: 'light' }, ...TABS, { theme: 'dark' }]);
  expectClean(res);
});

test('signed out: sign-in button is visible and nothing errors', () => {
  const res = run([
    { send: 'snapshot-signedout.json' },
    { visible: '#bLogin' },
    { text: { sel: '#hero', includes: ['Welcome to Fantasy Live'], re: '[Ss]ign in' } },
    { absent: '#banner .bn' },
    ...CLICK_ALL
  ]);
  expectClean(res);
});

test('all games final: hero shows FINAL and every tab renders', () => {
  const res = run([
    { send: 'snapshot-final.json' },
    { text: { sel: '#hero .pill', includes: ['FINAL'] } },
    ...TABS
  ]);
  expectClean(res);
});

test('settings dialog opens and closes', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#bSet' },
    { text: { sel: '#modal', includes: ['Settings', 'League ID', 'Show the tour again'] } },
    { absent: '#sRef' },
    { click: '#sCancel' },
    { absent: '#sCancel' }
  ]);
  expectClean(res);
});

test('needTeam: shows the team picker, not anyone as mine, and tabs still render', () => {
  const res = run([
    { send: 'snapshot-needteam.json' },
    { text: { sel: '#hero', includes: ['Which team is yours?', FIRST_STANDING] } },
    { count: { sel: '#hero .onb-team', min: live.standings.length } },
    { absent: '#youChip:not(:empty)' },
    ...CLICK_ALL
  ]);
  expectClean(res);
});

test('notMember: banner explains it and offers Switch account and Change league', () => {
  const res = run([
    { send: 'snapshot-notmember.json' },
    { text: { sel: '#banner', includes: ["isn't in league 111111", 'Switch account', 'Change league'] } },
    { text: { sel: '#hero', includes: ['No matchup to show yet'] } },
    ...CLICK_ALL
  ]);
  expectClean(res);
});

test('bye week: hero says the team has no matchup and the You chip names the team', () => {
  const res = run([
    { send: 'snapshot-bye.json' },
    { text: { sel: '#hero', includes: ['has no matchup this week'] } },
    { text: { sel: '#youChip', re: '^You: ' } },
    { click: '#nPlayers' },
    { text: { sel: '#vPlayers', includes: ['no matchup this week'], notRe: 'Sign in' } },
    ...CLICK_ALL
  ]);
  expectClean(res);
});

test('error then healthy: the banner appears and then clears', () => {
  const res = run([
    { send: 'snapshot-error.json' },
    { exists: '#banner .bn' },
    { text: { sel: '#banner', includes: ['ESPN returned an error'] } },
    { send: 'snapshot-live.json' },
    { absent: '#banner .bn' }
  ]);
  expectClean(res);
});

test('u2: viewing another matchup shows the bar, team-name wording and a back button', () => {
  const res = run([
    { send: 'u2-viewing.json' },
    { text: { sel: '#viewing', includes: ['Viewing', OP, 'Back to my matchup'] } },
    { text: { sel: '#gTitle', includes: [ME + "'s games"] } },
    { text: { sel: '#insights', includes: [ME], notRe: '\byou\b|\byour\b' } },
    { send: 'snapshot-live.json' },
    { absent: '#viewing .vbar' },
    { text: { sel: '#gTitle', includes: ['Your games'] } }
  ]);
  expectClean(res);
});

test('u2: one throwing widget logs once and the others keep rendering', () => {
  const res = run([
    { send: 'u2-badwidget.json' },
    { text: { sel: '#hero h1', includes: [ME, OP] } },
    { count: { sel: '#h2h table.h2h tbody tr', min: 1 } },
    { count: { sel: '#games .gc, #games .gfr', min: 1 } },
    { send: 'u2-badwidget.json' },
    { wait: 1200 }
  ]);
  assert.deepStrictEqual(res.failures, []);
  assert.strictEqual(res.consoleErrors.length, 1, JSON.stringify(res.consoleErrors));
  assert.match(res.consoleErrors[0], /insights/);
});

test('u2: feed marks corrections, shows play text only when matched, and the source status is in the header', () => {
  const res = run([
    { send: 'u2-feed.json' },
    { text: { sel: '#feed', includes: ['Corr Player', 'stat correction', 'Long Player', 'A very long play'] } },
    { count: { sel: '#feed .fp', min: 2 } },
    { count: { sel: '#ticker2 .tci', min: 1 } },
    { count: { sel: '#srcStatus .sd', min: 4 } },
    { absent: '.celeb' }
  ]);
  expectClean(res);
});

test('d: four live games offer the compact density, the strip shows status chips and the section nav is there', () => {
  const res = run([
    { send: 'd-four-live.json' },
    { count: { sel: '#games .gc.live', min: 4 } },
    { count: { sel: '#strip button.mc', min: 2 } },
    { exists: '#strip button.mc.mine .mc-st' },
    { count: { sel: '#secnav [data-sec]', min: 3 } },
    { text: { sel: '#hero', includes: ['Win chance'] } },
    { click: '#gMulti' },
    { exists: 'body.multi' },
    { count: { sel: '#games .gc.live.dense', min: 4 } }
  ]);
  expectClean(res);
});

test('d: tabs are a tablist, the Market tab is called Projections, and the page has a heading', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { exists: '[role="tablist"] #nMarket[role="tab"][aria-selected="false"]' },
    { text: { sel: '#nMarket', includes: ['Projections'] } },
    { click: '#nMarket' },
    { exists: '#nMarket[aria-selected="true"]' },
    { text: { sel: '#vMarket', includes: ['Projections'] } }
  ]);
  expectClean(res);
});

test('d: Settings is a labelled modal dialog with the celebration and reduce-motion controls, and Reduce motion takes effect', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#bSet' },
    { exists: '#modal .dlg[role="dialog"][aria-modal="true"][aria-labelledby="sTitle"]' },
    { exists: 'select#sCeleb' },
    { click: '#sMotion' },
    { click: '#sSave' },
    { exists: 'html[data-motion="reduce"]' },
    { absent: '#modal .dlg' }
  ]);
  expectClean(res);
});

test('d: all games final collapses into one-line rows with a Final group', () => {
  const res = run([
    { send: 'snapshot-final.json' },
    { exists: '#games .gfin-h' },
    { count: { sel: '#games .gfr', min: 1 } },
    { absent: '#games .gc' }
  ]);
  expectClean(res);
});

// ---------- GameCast: the newest play only, touchdowns animate, the loop rests (SW-01, FT-03, FT-04, T-61) ----------
// Adds a live drive to the first live game of d-four-live.json: the first `n` of these plays. The first is a kneel-down (nothing to animate),
// the last a touchdown with its extra-point sentence. (A hidden test window gets only a few frames a second, so no step waits for an animation to end.)
const GC_GAME = '401873088';
const gcDrive = n => `const g = s.games.find(x => x.id === '${GC_GAME}');
  const P = [[25, 24, 'J.Allen kneels to NYG 24 for -1 yards.', 'Rush'], [24, 42, 'J.Allen pass short right to K.Shakir to NYG 42 for 18 yards.', 'Pass Reception'], [42, 42, 'J.Allen pass incomplete deep left.', 'Pass Incompletion'],
    [42, 42, 'J.Allen pass incomplete deep left.', 'Pass Incompletion'], [42, 60, 'J.Cook left end to IND 40 for 18 yards.', 'Rush'], [60, 88, 'J.Allen pass deep middle to K.Shakir to IND 12 for 28 yards.', 'Pass Reception'],
    [88, 100, 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.', 'Passing Touchdown']];
  g.drive = { id: 'd1', away: true, start: 25, live: true, desc: '${n} plays', result: '', plays: P.slice(0, ${n}).map(([a, b, t, ty], i) => ({ s: a, e: b, y: b - a, t, ty, dd: '1st & 10', sc: i === 6 })) };`;
const peek = `window.GC.peek('g${GC_GAME}')`;

test('gamecast: the loop rests when nothing animates, and a touchdown whose text carries the extra point animates', () => {
  const res = run([
    { send: 'd-four-live.json', mut: gcDrive(1) },
    { click: `#games .gc[data-gid="${GC_GAME}"]` },
    { exists: `.gcast[data-gcg="${GC_GAME}"]` },
    { eval: `(() => { const p = ${peek}; return p.playing === null && p.queued === 0 && p.looping === false; })()` },   // a kneel-down: drawn once, then no frames
    { send: 'd-four-live.json', mut: gcDrive(7) },
    { eval: `(() => { const p = ${peek}; return p.playing === 6 && p.queued === 0 && p.looping === true; })()` }
  ]);
  expectClean(res);
});

test('gamecast: plays that arrive while the tab is hidden are not replayed one after another', () => {
  const res = run([
    { send: 'd-four-live.json', mut: gcDrive(1) },
    { click: `#games .gc[data-gid="${GC_GAME}"]` },
    { exists: `.gcast[data-gcg="${GC_GAME}"]` },
    { click: '#nSeason' },
    { send: 'd-four-live.json', mut: gcDrive(2) }, { send: 'd-four-live.json', mut: gcDrive(3) },
    { send: 'd-four-live.json', mut: gcDrive(4) }, { send: 'd-four-live.json', mut: gcDrive(5) }, { send: 'd-four-live.json', mut: gcDrive(6) },
    { eval: `(() => { const p = ${peek}; return p.queued <= 1 && p.playing === null && p.looping === false; })()` },
    { click: '#nMatch' },
    { send: 'd-four-live.json', mut: gcDrive(6) },
    { eval: `(() => { const p = ${peek}; return p.queued === 0 && p.playing === 5; })()` }    // the newest only, never plays 1 to 4
  ]);
  expectClean(res);
});
