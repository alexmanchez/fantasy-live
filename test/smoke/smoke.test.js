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

// ---- December 2026 audit: numbers ----
test('SW-05: a team\'s projected total is one number everywhere, and ESPN\'s is shown as ESPN\'s', () => {
  const res = run([
    { send: 'd-four-live.json', set: { 'me.live': 111.1, 'me.espn': 99.9, 'league.3.a.live': 111.1 } },
    { text: { sel: '#hero', includes: ['Projected 111.1', 'ESPN projects 99.9'] } },
    { text: { sel: '#h2h tr.tot', includes: ['Projected 111.1'] } },
    { text: { sel: '#league', includes: ['projected 111.1'] } },
    { text: { sel: '#hero', re: 'Projected', notRe: 'time-weighted|Projected 99\\.9' } }
  ]);
  expectClean(res);
});

const K_SIDES = { away: { p: 0.575, src: 'mid', wide: false, bid: 0.57, ask: 0.58, last: 0.57, prev: 0.57, chg: 0.005, chgKind: 'quote', chgBase: 'prevClose' }, home: { p: 0.425, src: 'mid', wide: false, bid: 0.42, ask: 0.43, last: 0.43, prev: 0.43, chg: -0.005, chgKind: 'quote', chgBase: 'prevClose' } };
test('SH-04/SH-02: a half-cent midpoint prints as 57.5% / 42.5% and a half-point change is no arrow', () => {
  const res = run([
    { send: 'd-four-live.json', set: { 'games.1.kalshi': K_SIDES, 'games.1.kalshi.asOf': '$now-1000', 'games.1.pm.asOf': '$now-1000' } },
    { text: { sel: '#games .gc', includes: ['57.5%', '42.5%'], notRe: 'delayed|▲|▼|min old' } }
  ]);
  expectClean(res);
});
test('SH-03: a market price that has stopped refreshing is dimmed and tagged "delayed", with no age', () => {
  const res = run([
    { send: 'd-four-live.json', set: { 'games.1.kalshi': K_SIDES, 'games.1.kalshi.asOf': '$now-600000', 'games.1.pm.asOf': '$now-600000' } },
    { text: { sel: '#games .gc', re: 'KALSHI\\s*DELAYED[\\s\\S]*POLY\\s*DELAYED', notRe: '\\d+ ?(s|min|h) (old|ago)' } },
    { count: { sel: '#games .gc .px.stl', min: 4 } },
    // fresh again: the tag and the dimming go away on their own
    { send: 'd-four-live.json', set: { 'games.1.kalshi': K_SIDES, 'games.1.kalshi.asOf': '$now-1000', 'games.1.pm.asOf': '$now-1000' } },
    { absent: '#games .gc .px.stl' },
    { absent: '#games .gc .age.delayed' }
  ]);
  expectClean(res);
});
test('SH-05: Kalshi\'s fantasy-points line always carries the Sleeper label, also under "Not projected from markets"', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nMarket' },
    { text: { sel: '#vMarket', includes: ['Not projected from markets', 'Kalshi pts (Sleeper PPR)'], notRe: 'lists[^:]*Fantasy pts' } }
  ]);
  expectClean(res);
});


// ---------- package C: transport, silent status ----------
const SRC_OK = { ok: true, lastOk: 'now', err: null, backoff: false };   // 'now': the harness fills in the time of sending
const SOURCES = { espn: SRC_OK, nfl: SRC_OK, kalshi: SRC_OK, pm: SRC_OK };

test('RL-03: a snapshot sent as one JSON string renders like an object; prop chips come from propsById', () => {
  const res = run([
    { send: 'snapshot-live.json', as: 'string', propsRow: true, set: { seq: 10, sources: SOURCES } },
    { text: { sel: '#hero h1', includes: [ME, OP] } },
    { count: { sel: '#props table.pr tr', min: 1 } },
    { count: { sel: '#props .prop', min: 1 } },
    { text: { sel: '#props', notRe: 'undefined|NaN' } },
    ...TABS
  ]);
  expectClean(res);
});

test('RL-01 / DS-08: a failing ESPN shows "Reconnecting" with no age counter and no retry button; it clears by itself', () => {
  const bad = { ok: false, lastOk: 1, err: 'ESPN did not answer', backoff: false };
  const res = run([
    { send: 'snapshot-live.json', as: 'string', set: { seq: 10, sources: SOURCES } },
    { absent: '#banner .bn' },
    { send: 'snapshot-live.json', as: 'string', set: { seq: 11, stale: true, errors: ['ESPN did not answer'], sources: { ...SOURCES, espn: bad } } },
    { text: { sel: '#banner', includes: ['Reconnecting to ESPN', 'ESPN did not answer'], notRe: '\\bago\\b|seconds?|minutes?|retry|refresh|F5' } },
    { absent: '#banner button' },
    { exists: '#srcBtn.bad' },
    { click: '#srcBtn' },
    { text: { sel: '#srcPop', includes: ['Reconnecting. ESPN did not answer.', 'Up to date'], notRe: '\\bago\\b|last updated|\\d+ ?(s|m|h)\\b|retry|refresh' } },
    { wait: 1200 },
    { text: { sel: '#banner', includes: ['Reconnecting to ESPN'], notRe: '\\bago\\b|seconds?' } },
    { absent: '#upd:not(:empty)' },
    { send: 'snapshot-live.json', as: 'string', set: { seq: 12, sources: SOURCES } },
    { absent: '#banner .bn' },
    { exists: '#srcBtn.ok' }
  ]);
  expectClean(res);
});

test('DS-08: the error banner has no retry button', () => {
  const res = run([
    { send: 'snapshot-error.json' },
    { text: { sel: '#banner', includes: ['ESPN returned an error'], notRe: 'retry|refresh|\\bago\\b' } },
    { absent: '#banner button' }
  ]);
  expectClean(res);
});

test('BR2-09: a late duplicate (slightly lower seq) is dropped, a much lower seq is a new run and is shown', () => {
  const res = run([
    { send: 'snapshot-live.json', set: { seq: 1000 } },
    { absent: '#banner .bn' },
    { send: 'snapshot-live.json', set: { seq: 998, stale: true } },
    { wait: 300 },
    { absent: '#banner .bn' },
    { send: 'snapshot-live.json', set: { seq: 3, stale: true } },
    { text: { sel: '#banner', includes: ['Reconnecting to ESPN'] } }
  ]);
  expectClean(res);
});
