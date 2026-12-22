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
  { click: '#nPlayers' }, { count: { sel: '#vPlayers tr.pb-r', min: 1 } },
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
    { text: { sel: '#hero .sb-r2', re: '\\d+\\.\\d' } },
    { count: { sel: '#h2h table.h2h tbody tr', min: 1 } },
    { count: { sel: '#games .gc, #games .gfr', min: 1 } }
  ]);
  expectClean(res);
});

test('live: players tab lists cards and a player page shows the game log', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nPlayers' },
    { count: { sel: '#vPlayers tr.pb-r', min: 1 } },
    { click: '#vPlayers tr.pb-r' },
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
    { text: { sel: '#vFA', includes: ['Player A', 'Vs my starter', 'WOULD START FOR YOU', 'BENCH DEPTH', 'GAME STARTED, PLAYED OR ON BYE'], re: 'Mkt[\\s\\S]*ESPN', notRe: 'undefined|NaN|null' } },
    // DS-04: compact rows, headers aligned like their cells, sort buttons that fill the header, no focusable source tag in a row
    { eval: `[...document.querySelectorAll('#vFA tr.fa-r')].every(r => r.getBoundingClientRect().height <= 46)` },
    { eval: `[...document.querySelectorAll('#vFA .fa-th')].every(b => b.getBoundingClientRect().height >= 32)` },
    { eval: `[...document.querySelectorAll('#vFA thead th')].every((h, i) => { const c = document.querySelector('#vFA tr.fa-r td:nth-child(' + (i + 1) + ')'); return getComputedStyle(h.querySelector('button') || h).textAlign.replace('start', 'left') === getComputedStyle(c).textAlign.replace('start', 'left'); })` },
    { absent: '#vFA tr.fa-r .term' }, { absent: '#vFA tr.fa-r [tabindex] [tabindex]' },
    // the break: every "would start" row comes before the bench-depth header
    { eval: `(() => { const rs = [...document.querySelectorAll('#vFA tbody tr')], g = rs.findIndex(r => r.classList.contains('go')), b = rs.findIndex((r, i) => i > g && r.classList.contains('fa-g')); return g === 0 && b > 1 && rs.slice(1, b).every(r => /\\+\\d/.test(r.querySelector('.fa-up').innerText)); })()` },
    { exists: '#vFA .fa-up .fa-src' },   // a comparison made on ESPN's numbers for both players is tagged
    { absent: '#vFA tr.fa-r.taken' },
    { click: '#vFA [data-faplayed]' },
    { count: { sel: '#vFA tr.fa-r.over', min: 3 } },
    { click: '#vFA [data-fapos="D/ST"]' },
    { count: { sel: '#vFA tr.fa-r', min: 4 } },
    { absent: '#vFA tr.fa-r.taken' },
    { click: '#vFA [data-faavail]' },
    { count: { sel: '#vFA tr.fa-r.taken', min: 2 } },
    { click: '#vFA [data-fasort="own"]' },
    { exists: '#vFA .fa-th.on[data-fasort="own"]' },
    { absent: '#vFA tr.fa-g.go' },
    { click: '#vFA [data-fapos="K"]' },
    { count: { sel: '#vFA tr.fa-r', min: 2 } }
  ]);
  expectClean(res);
});

test('FT-14 / CO-13 / BR-04: a long list says how many rows are hidden, tabs follow the league, hostile strings stay text', () => {
  const X = '<img id=xssfa src=x>';
  const res = run([
    { send: 'snapshot-live.json', mut: `const r = s.fa.rows.find(x => x.id === 102); for (let i = 0; i < 80; i++) s.fa.rows.push({ ...r, id: 900 + i, full: 'Extra ' + i, n: 'E. ' + i, vs: ${JSON.stringify(X)}, kick: ${JSON.stringify(X)}, clock: ${JSON.stringify(X)} }); s.fa.pos = ['QB', 'RB', 'WR', 'TE'];` },
    { click: '#nFA' },
    { text: { sel: '#vFA .fa-more', re: 'Showing 60 of \\d+' } },
    { eval: `document.querySelectorAll('#vFA tr.fa-r').length`, want: 60 },
    { absent: '#xssfa' },
    { absent: '#vFA [data-fapos="K"]' }, { absent: '#vFA [data-fapos="D/ST"]' }, { exists: '#vFA [data-fapos="TE"]' },
    { eval: `![...document.querySelectorAll('#vFA tr.fa-r')].some(r => /Player C|D\\/ST/.test(r.innerText))` },
    { click: '#vFA [data-faall]' },
    { count: { sel: '#vFA tr.fa-r', min: 85 } },
    { absent: '#vFA .fa-more' }, { absent: '#xssfa' }
  ]);
  expectClean(res);
});

test('NF-01 / CO-13: with no team picked a free agent still opens his page, and the list has no "vs my starter" column', () => {
  const res = run([
    { send: 'snapshot-live.json', mut: 'delete s.me; delete s.op; s.myId = null; s.focusId = null; s.needTeam = true;' },
    { click: '#nFA' },
    { count: { sel: '#vFA tr.fa-r', min: 8 } },
    { eval: `!/starter/i.test(document.querySelector('#vFA thead').innerText) && !document.querySelector('#vFA .fa-up')` },
    { click: '#vFA [data-fa="101"]' },
    { visible: '#vPlayers' },
    { text: { sel: '#vPlayers', includes: ['MARKET PROJECTION', 'Market vs ESPN', 'Kalshi props', 'Free agents'], notRe: 'Pick your team|undefined|NaN|Loading player' } },
    { click: '#pBack' },
    { visible: '#vFA' }
  ]);
  expectClean(res);
});

test('DS-05: before kickoff the projection leads a free agent\'s page, labelled, and "Fantasy pts 0.0" is not shown', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { click: '#vFA [data-fa="101"]' },
    { text: { sel: '#vPlayers .ph', includes: ['MARKET PROJECTION', '11.0', 'ESPN 10.3', 'likely 6.0–16.6', 'over your WR'], notRe: 'Fantasy pts' } },
    { eval: `parseFloat(getComputedStyle(document.querySelector('#vPlayers .ph-big')).fontSize)`, want: 44 },
    { eval: `document.querySelector('#vPlayers .ph-side span').getClientRects().length`, want: 1 },   // the range does not wrap
    { click: '#pBack' },
    { click: '#vFA [data-fapos="D/ST"]' },
    { click: '#vFA [data-fa="-16001"]' },
    { text: { sel: '#vPlayers .ph', includes: ['MODEL PROJECTION', '6.2', 'ESPN 5.5'], notRe: 'Fantasy pts' } },
    // SH-10: each team-total price says what it is
    { text: { sel: '#vPlayers .fa-tiers', includes: ['wide', 'last'] } }
  ]);
  expectClean(res);
});

test('FT-06: a free agent who drops off the list while his page is open keeps his last data, marked as no longer available', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { click: '#vFA [data-fa="101"]' },
    { text: { sel: '#vPlayers', includes: ['Market vs ESPN'] } },
    { send: 'snapshot-live.json', mut: 's.faGone = 1;' },
    { text: { sel: '#vPlayers', includes: ['no longer available', 'Market vs ESPN', 'Free agents'], notRe: 'Loading player|undefined|NaN' } },
    { click: '#pBack' },
    { visible: '#vFA' }
  ]);
  expectClean(res);
});

test('FT-11: leaving a free agent\'s page through another tab closes it (the main process stops building him)', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nFA' },
    { click: '#vFA [data-fa="101"]' },
    { text: { sel: '#vPlayers', includes: ['Market vs ESPN'] } },
    { click: '#nMatch' },
    { eval: 'window.__faopen', want: null },   // the harness records the last faopen argument
    { click: '#nPlayers' },
    { count: { sel: '#vPlayers tr.pb-r', min: 1 } },
    { text: { sel: '#vPlayers', re: '\\S', notRe: 'Market vs ESPN|Loading player|no longer' } },
    // and opening a rostered player straight from a free agent's page closes it too
    { click: '#nFA' }, { click: '#vFA [data-fa="101"]' }, { eval: 'window.__faopen', want: 101 },
    { click: '#nMarket' }, { eval: 'window.__faopen', want: 101 },   // the Projections tab keeps him
    { click: '#nSeason' }, { eval: 'window.__faopen', want: null }
  ]);
  expectClean(res);
});

test('FT-05: a rostered D/ST opened from the Free agents list shows the model and goes back to Free agents', () => {
  const res = run([
    // make the fixture's open-page defense one that is on a roster in the league
    { send: 'snapshot-live.json', mut: `const d = s.league[0].h.S.find(p => p.pos === 'D/ST') || s.me.S.find(p => p.pos === 'D/ST'); s.rosteredDst = d.id; const row = s.fa.dst.find(x => x.id === -16001); row.id = d.id; row.status = 'T'; row.owner = 'TX';` },
    { click: '#nFA' },
    { click: '#vFA [data-fapos="D/ST"]' },
    { click: '#vFA [data-faavail]' },
    { click: '#vFA tr.fa-r.taken[data-fa]:not([data-fa="-16002"]):not([data-fa="-16004"])' },
    { visible: '#vPlayers' },
    { text: { sel: '#vPlayers', includes: ['Free agents', 'D/ST model', 'How 6.2 adds up'], notRe: 'All players|undefined|NaN' } },
    { click: '#pBack' },
    { visible: '#vFA' }
  ]);
  expectClean(res);
});

test('BR-02: lineup alerts are written from data and escaped', () => {
  const res = run([
    { send: 'snapshot-live.json', mut: `s.me.leftN = 1; s.me.S[0].g = { ...s.me.S[0].g, state: 'PRE' }; s.alerts = [{ lvl: 'red', kind: 'out', n: 'P. <img id=xssal src=x>', slot: '<b id=xssb>WR</b>' }, { lvl: 'warn"><img id=xsslvl src=x>', kind: 'swap', n: 'B. Bench', pts: 11, over: 'R. Back', overPts: 4, slot: 'FLEX', d: 7 }, { lvl: 'warn', kind: 'inj', n: 'T. End', inj: 'QUESTIONABLE' }, { lvl: 'warn', html: '<img id=xsshtml src=x>' }];` },
    { text: { sel: '#h2h .lnal', includes: ['is OUT and in your lineup: swap in someone who hasn\'t played yet', 'Start B. Bench (proj 11.0) over R. Back (proj 4.0) at FLEX: +7.0', 'T. End is listed questionable', '<img id=xssal'] } },
    { absent: '#xssal' }, { absent: '#xssb' }, { absent: '#xsslvl' }, { absent: '#xsshtml' },
    { count: { sel: '#h2h .lnal .al.red', min: 1 } },
    { absent: '#insights .al.red' },   // lineup advice is at the top of the Lineups card, not under "What you need"
    { eval: `document.querySelector('#h2h .lnal').getBoundingClientRect().top < document.querySelector('#h2h table').getBoundingClientRect().top` }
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

const typeIn = (id, v) => ({ eval: `(() => { const i = document.getElementById(${JSON.stringify(id)}); if (!i) return false; i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()` });
const cfgOf = k => `window.fl.getCfg().then(c => c[${JSON.stringify(k)}])`;

test('CO-04: with no league the welcome panel asks for it first and takes a pasted ESPN league link', () => {
  const res = run([
    { send: 'snapshot-signedout.json', set: { leagueId: null } },
    { text: { sel: '#hero', includes: ['Welcome to Fantasy Live', 'Your ESPN league', 'Sign in to ESPN'] } },
    { exists: '#hero #onbLg' }, { absent: '#hero [data-fl="lgCancel"]' },
    { eval: `(() => { const t = document.getElementById('hero').innerText; return t.indexOf('Your ESPN league') < t.indexOf('Sign in to ESPN'); })()` },
    typeIn('onbLg', 'https://fantasy.espn.com/football/players/add'), { click: '#hero [data-fl="lgSave"]' },
    { text: { sel: '#onbLgH', includes: ['no league in it'] } },
    typeIn('onbLg', 'https://fantasy.espn.com/football/league/standings?leagueId=424242&seasonId=2025'), { click: '#hero [data-fl="lgSave"]' },
    // AL-03 (round 3): last season's seasonId in an old link is not kept from the welcome box (Settings picks a past season)
    { eval: cfgOf('leagueId'), want: 424242 }, { eval: `window.fl.getCfg().then(c => c.season !== 2025)` },
    { text: { sel: '#hero', includes: ['424242'] } }
  ]);
  expectClean(res);
});

test('CO-04: signed in with no league, the hero asks which league; the other tabs say so', () => {
  const res = run([
    { send: 'snapshot-signedout.json', set: { leagueId: null, needLogin: false, auth: 'noLeague' } },
    { text: { sel: '#hero', includes: ['Which league do you want to follow?'] } },
    { absent: '#banner .bn' },
    { click: '#nPlayers' }, { text: { sel: '#vPlayers', includes: ['Choose your league'] } },
    { click: '#nMatch' },
    typeIn('onbLg', '777001'), { click: '#hero [data-fl="lgSave"]' }, { eval: cfgOf('leagueId'), want: 777001 }
  ]);
  expectClean(res);
});

test('CO-11 / CO-12: an expired sign-in says so; a missing season is not blamed on the league id', () => {
  const res = run([
    { send: 'snapshot-notmember.json', set: { auth: 'expired' } },
    { text: { sel: '#banner', includes: ['Your ESPN sign-in has expired', 'Sign in again'] } },
    { send: 'snapshot-notmember.json', set: { auth: 'leagueNotFound', seasonAuto: false, seasonYear: 2024 } },
    { text: { sel: '#banner', includes: ['has no 2024 season on ESPN', 'Pick another season'] } },
    { send: 'snapshot-notmember.json', set: { auth: 'leagueNotFound', seasonAuto: true, seasonBack: true, seasonYear: 2025 } },
    { text: { sel: '#banner', includes: ["wasn't found on ESPN for 2026 or 2025"] } },
    { send: 'snapshot-live.json', set: { seasonAuto: true, seasonBack: true, seasonYear: 2025 } },
    { text: { sel: '#banner', includes: ['has not been set up for 2026 on ESPN yet, so this is the 2025 season'] } }
  ]);
  expectClean(res);
});

test('RL-04 / CO-16: a newer release shows a quiet link in the top bar and a line in Settings; no notice without one', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { absent: '#newVer .newv' },
    { send: 'snapshot-live.json', set: { update: { v: '1.2.0', url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.2.0' } } },
    { text: { sel: '#newVer', includes: ['New version'] } },
    { eval: `document.querySelector('#newVer .newv').title.includes('1.2.0')` },
    { click: '#newVer .newv' },
    { click: '#bSet' },
    { text: { sel: '#modal', includes: ['Fantasy Live', 'Version 1.2.0 is available', 'Open the release page'] } },
    { click: '#sCancel' }
  ]);
  expectClean(res);
});

test('CO-04: Settings takes a pasted league link, fills in its season, and offers no season after the current one', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#bSet' },
    { eval: `[...document.getElementById('sSeason').options].every(o => Number(o.value) <= (new Date().getMonth() >= 5 ? new Date().getFullYear() : new Date().getFullYear() - 1))` },
    typeIn('sLeague', 'https://fantasy.espn.com/football/league?leagueId=5150&seasonId=2024'),
    { eval: `document.getElementById('sSeason').value`, want: '2024' },
    { click: '#sSave' }, { absent: '#sSave' },
    { eval: cfgOf('leagueId'), want: 5150 }, { eval: cfgOf('season'), want: 2024 }
  ]);
  expectClean(res);
});

test('RL-05 / RL-06: the full-shape fixture (as main.js builds it) renders every tab, its live game opens a GameCast that animates its own drive, with zero console errors', () => {
  const full = JSON.parse(fs.readFileSync(path.join(FIX, 'snapshot-full.json'), 'utf8')), gid = full.games.find(g => g.state === 'in').id;
  const res = run([
    { send: 'snapshot-full.json', set: { 'sources.espn.lastOk': 'now', 'sources.nfl.lastOk': 'now', 'sources.kalshi.lastOk': 'now', 'sources.pm.lastOk': 'now' } },
    { text: { sel: '#hero h1', includes: [full.me.name, full.op.name] } },
    { text: { sel: '#newVer', includes: ['New version'] } },
    ...TABS,
    { click: '#nMatch' },
    { click: `#games .gc[data-gid="${gid}"]` },
    { exists: `.gcast[data-gcg="${gid}"]` },
    { wait: 2000 },
    { send: 'snapshot-full.json', as: 'string', set: { seq: full.seq + 1 } },
    { wait: 500 },
    { text: { sel: 'body', notRe: 'undefined|NaN' } }
  ]);
  expectClean(res);
});

test('Game stats tabs: Leaders, Team stats, Box score and Scoring open inside the GameCast and go back to the field, in both themes, with zero console errors', () => {
  const full = JSON.parse(fs.readFileSync(path.join(FIX, 'snapshot-full.json'), 'utf8')), gid = full.games.find(g => g.state === 'in').id, pre = full.games.find(g => g.state === 'pre' && g.mine);
  const box = `.gcast[data-gcg="${gid}"]`;
  const res = run([
    { send: 'snapshot-full.json' },
    { click: `#games .gc[data-gid="${gid}"]` },
    { exists: `${box} canvas.gcfx` },
    { click: `${box} [data-gst="leaders"]` },
    { text: { sel: `${box} .gspanel`, includes: ['Passing yards', 'C. Ward', '122', 'J. Gough', '175', 'Sacks', 'None'], notRe: 'undefined|NaN' } },
    { click: `${box} [data-gst="team"]` },
    { text: { sel: `${box} .gspanel`, includes: ['Total yards', '148', '236', '3rd down', '2/6', 'Possession', '13:42', 'Yards per play'], notRe: 'undefined|NaN' } },
    { count: { sel: `${box} .gst-b .a`, min: 8 } },
    { click: `${box} [data-gst="box"]` },
    { text: { sel: `${box} .gspanel`, includes: ['PASSING', 'C/ATT', 'C. Ward', '11/18'], notRe: 'undefined|NaN' } },
    { click: `${box} [data-gsb="h"]` },
    { text: { sel: `${box} .gspanel`, includes: ['J. Wills', 'TGTS'] } },
    { click: `${box} [data-gst="scoring"]` },
    { text: { sel: `${box} .gspanel`, includes: ['1ST QUARTER', '2ND QUARTER', '44 Yd Field Goal', 'Stats from ESPN'], notRe: 'undefined|NaN' } },
    { theme: 'light' },
    { click: `${box} [data-gst="team"]` },
    { exists: `${box} .gst` },
    { click: `${box} [data-gst="cast"]` },
    { exists: `${box} canvas.gcfx` },
    { theme: 'dark' },
    ...(pre ? [{ click: `#games [data-gid="${pre.id}"]` }, { click: `.gcast[data-gcg="${pre.id}"] [data-gst="team"]` }, { text: { sel: `.gcast[data-gcg="${pre.id}"] .gspanel`, includes: ['once the game starts'] } }, { click: `.gcast[data-gcg="${pre.id}"] [data-gst="cast"]` }] : [])
  ]);
  expectClean(res);
});

test('SH-11: a player page says how much each prop line has traded, and tags a line with no trades yet', () => {
  const full = JSON.parse(fs.readFileSync(path.join(FIX, 'snapshot-full.json'), 'utf8'));
  const p = full.me.S.find(x => x.g.state === 'PRE' && (full.propsById[x.id] || []).some(it => it.ladder.some(r => r.vol === 0)));
  const res = run([
    { send: 'snapshot-full.json' },
    { click: '#nPlayers' },
    { click: `#vPlayers tr.pb-r[data-pid="${p.id}"]` },
    { text: { sel: '#vPlayers', includes: ['540 contracts', 'NO TRADES YET'] } }
  ]);
  expectClean(res);
});

test('the Venue column of the ladder in the market dialog links each line to its page on Kalshi or Polymarket', () => {
  const tk = 'KXNFLTD-26DEC21BUFMIA-BUFASHGROVE1-1';
  const ext = i => `document.querySelectorAll('#mlad .ladt tbody tr')[${i}].querySelector('.vlnk').dataset.ext`;
  const res = run([
    { send: 'snapshot-full.json' },
    { click: '#nPlayers' },
    { click: '#vPlayers tr.pb-r[data-pid="5001"]' },
    { click: `#vPlayers tr[data-tk="${tk}"]` },
    { count: { sel: '#mlad .ladt tbody tr .vlnk[role="button"]', min: 3 } },
    { eval: `${ext(0)} === 'https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21bufmia' && ${ext(2)} === 'https://polymarket.com/event/nfl-buf-mia-2026-12-21'` },
    { calls: { ch: 'open', n: 0 } },
    { click: '#mlad .ladt tbody tr .vlnk' },
    { calls: { ch: 'open', n: 1 } },
    { exists: '#mlad .ladt' }   // the dialog stays open, on the same line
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

test('u2: viewing another matchup shows no "Viewing" bar, team-name wording and a way back in the strip', () => {
  const res = run([
    { send: 'u2-viewing.json' },
    { absent: '#viewing .vbar' },
    { text: { sel: '#strip .mc-back', includes: ['My matchup'] } },
    { eval: `document.querySelector('#strip .mc-back').dataset.mu === document.querySelector('#strip .mc.mine').dataset.mu` },
    { text: { sel: '#gTitle', includes: [ME + "'s games"] } },
    { text: { sel: '#insights', includes: [ME], notRe: '\byou\b|\byour\b' } },
    { send: 'snapshot-live.json' },
    { absent: '#strip .mc-back' },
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
    { exists: 'body.multi' },                                // SW-14: compact by itself once 3 or more of my games are live
    { count: { sel: '#games .gc.live.dense', min: 4 } },
    { click: '#gMulti' },                                    // the switch turns it off, and the choice is kept
    { absent: 'body.multi' },
    { eval: `localStorage.getItem('fl.multi')`, want: '0' }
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

test('projections: "Through the game" charts the selected player with what the number is made of, and "Biggest moves" lists the jumps', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { click: '#nMarket' },
    { wait: 600 }, { send: 'snapshot-full.json' },
    { text: { sel: '#vMarket .pj', includes: ['Through the game', 'Markets to come', 'ESPN to come', 'market projection', 'rebuilt from Kalshi'], notRe: 'undefined|NaN' } },
    { exists: '#vMarket .pj svg.pj-svg path' },
    { exists: '#vMarket .pj .pj-bar i' },
    { text: { sel: '#vMarket', includes: ['Biggest moves'], notRe: 'undefined|NaN' } }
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
    { text: { sel: '#hero', includes: ['Projected 111.1'] } },
    { eval: `/ESPN 99\\.9/.test(document.querySelector('#hero .sb-pjl').dataset.pop)` },   // ESPN's own number, under ESPN's name, behind "Projected"
    { text: { sel: '#h2h tr.tot', includes: ['Projected 111.1'] } },
    { absent: '#league' }, { eval: `/projected 111\\.1 to /.test(document.querySelector('#strip .mc.mine').title) || document.querySelector('#strip .mc.mine').title` },
    { text: { sel: '#hero', re: 'Projected', notRe: 'time-weighted|Projected 99\\.9' } }
  ]);
  expectClean(res);
});

const K_SIDES = { away: { p: 0.575, src: 'mid', wide: false, bid: 0.57, ask: 0.58, last: 0.57, prev: 0.57, chg: 0.005, chgKind: 'quote', chgBase: 'prevClose' }, home: { p: 0.425, src: 'mid', wide: false, bid: 0.42, ask: 0.43, last: 0.43, prev: 0.43, chg: -0.005, chgKind: 'quote', chgBase: 'prevClose' } };
test('SH-04/SH-02: a half-cent midpoint prints as 57.5% / 42.5% and a half-point change is no arrow', () => {
  const res = run([
    { send: 'd-four-live.json', set: { 'games.1.kalshi': K_SIDES, 'games.1.kalshi.asOf': '$now-1000', 'games.1.pm.asOf': '$now-1000' } },
    { click: '#gMulti' }, { absent: 'body.multi' },          // full cards (four live games are compact by default): the market rows
    { text: { sel: '#games .gc', includes: ['57.5%', '42.5%'], notRe: 'delayed|▲|▼|min old' } }
  ]);
  expectClean(res);
});
test('SH-03: a market price that has stopped refreshing is dimmed and tagged "delayed", with no age', () => {
  const res = run([
    { send: 'd-four-live.json', set: { 'games.1.kalshi': K_SIDES, 'games.1.kalshi.asOf': '$now-600000', 'games.1.pm.asOf': '$now-600000' } },
    { click: '#gMulti' }, { absent: 'body.multi' },          // full cards (four live games are compact by default): the market rows
    // said once per card, in sentence case, not beside every number (C2)
    { text: { sel: '#games .gc', re: 'Kalshi and Polymarket prices paused, refreshing', notRe: '\\d+ ?(s|min|h) (old|ago)|DELAYED' } },
    { eval: `[...document.querySelectorAll('#games .gc')].filter(c => c.querySelector('.px.stl')).every(c => c.querySelectorAll('.age.delayed').length === 1)` },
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
    { text: { sel: '#vMarket', includes: ['Not projected from markets', 'Fantasy pts* (Kalshi, Sleeper PPR)'], notRe: 'lists[^:]*Fantasy pts\\*?[,;:]' } }   // never the bare chip name in a list (AC-17)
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

// ---------- feed and celebrations (SW-02, SW-03, SW-07, SW-11, N-01, N-04) ----------
// Feed rows for the smoke tests: [player id, name, pos, points, extra fields]; mine unless extra says otherwise; stamped now, or t0 so
// that a row keeps its identity (time + player) from one snapshot to the next. Row i is 1 ms older than row i - 1.
const feedRows = (rows, t0) => `const mk = (i, [id, n, pos, d, x]) => ({ t: ${t0 || 'now'} - i, id, n, pos, ab: 'BUF', head: '', d, act: 20, tid: s.me.id, team: s.me.name, tot: 100, oppName: s.op.name, oppTot: 90, mine: true, opp: false, play: '', ...x });
  s.feed = [...${JSON.stringify(rows)}.map((r, i) => mk(i, r)).map(x => x.opp ? { ...x, mine: false, tid: s.op.id, team: s.op.name, oppName: s.me.name } : x), ...(s.feed || [])];`;
const WATCH = `(window.__c = [], new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && (n.classList.contains('celeb') || n.classList.contains('celeb-toast'))) window.__c.push({ at: Date.now(), kind: n.dataset.kind, who: (n.querySelector('.cfoot b') || n.querySelector('span')).textContent.replace(/ [+-].*$/, ''), also: n.querySelectorAll('.calso').length }); }).observe(document.body, { childList: true }), true)`;
const TDP = 'J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD.';

test('feed: a catch-up item, a turnover, a defense losing points and a touchdown taken back each say what they are, and none is celebrated', () => {
  const res = run([
    { send: 'u2-feed.json' },
    { eval: WATCH },
    { send: 'u2-feed.json', mut: feedRows([
      [11, 'Away Player', 'WR', 15.3, { catchup: true }],
      [12, 'Pick Player', 'QB', -2, { play: 'P.Player pass deep right intended for X.Other INTERCEPTED by D.Back at MIA 20.', playKey: 'g|1|12', playId: 'g|1' }],
      [13, 'Bills D/ST', 'D/ST', -3, { allowed: true }],
      [14, 'Back Player', 'RB', 0.5, { rev: true, play: 'B.Player up the middle for 5 yards, TOUCHDOWN.', playKey: 'g|2|14', playId: 'g|2' }]]) },
    { text: { sel: '#feed', includes: ['Away Player', 'while you were away', 'INTERCEPTED by D.Back', 'points or yards allowed', 'touchdown taken back', 'stat correction'] } },
    { eval: `[...document.querySelectorAll('#feed .fi')].find(e => /Pick Player/.test(e.innerText)).innerText.includes('stat correction')`, want: false },
    { wait: 400 },
    { eval: 'window.__c.length', want: 0 },
    { absent: '.celeb' }, { absent: '.celeb-toast' }
  ]);
  expectClean(res);
});

test('celebrations: one per play (the passer joins the scorer\'s card), mine before the opponent\'s, and four at once share about 12 seconds', () => {
  const td = (id, n, playId, x = {}) => [id, n, 'WR', 7.2, { td: true, scorer: true, play: TDP, playKey: playId + '|' + id, playId, ...x }];
  const res = run([
    { send: 'u2-feed.json' },
    { eval: WATCH },
    { send: 'u2-feed.json', mut: feedRows([
      [21, 'Opp Scorer', 'WR', 7.2, { opp: true, td: true, scorer: true, play: TDP, playKey: 'g|1|21', playId: 'g|1' }],
      [22, 'My Passer', 'QB', 4.4, { td: true, scorer: false, play: TDP, playKey: 'g|2|22', playId: 'g|2' }],
      td(23, 'My Scorer', 'g|2'),
      td(24, 'My Second', 'g|3'),
      [25, 'Opp Big', 'RB', 5.1, { opp: true, play: 'O.Big left end for 51 yards.', playKey: 'g|4|25', playId: 'g|4' }],
      [26, 'My Kicker', 'K', 3, { play: 'M.Kicker 42 yard field goal is GOOD.', playKey: 'g|5|26', playId: 'g|5' }],
      [27, 'Opp Low', 'RB', 4.1, { opp: true, play: 'O.Low right end for 41 yards.', playKey: 'g|6|27', playId: 'g|6' }]]) },
    { eval: `document.querySelectorAll('.celeb, .celeb-toast').length`, want: 1 },
    { eval: `window.__c.length === 4 && !document.querySelector('.celeb, .celeb-toast')`, ms: 16000 },
    { eval: `window.__c.map(c => c.who + '/' + c.kind + '/' + c.also)`, want: ['My Second/TOUCHDOWN!/0', 'My Scorer/TOUCHDOWN!/1', 'My Kicker/FIELD GOAL!/0', 'Opp Scorer/TOUCHDOWN!/0'] },   // oldest first within a rank
    { eval: `(() => { const c = window.__c, gaps = c.slice(1).map((x, i) => x.at - c[i].at); return gaps.every(g => g >= 2400 && g <= 4200) && c[3].at - c[0].at <= 10500; })()` }
  ]);
  expectClean(res);
});

test('celebrations: a touchdown taken back while it waits is dropped, and a late scorer still gets his card after the passer\'s toast', () => {
  const T0 = Date.now(), first = [31, 'First Scorer', 'WR', 7.2, { td: true, scorer: true, play: TDP, playKey: 'g|1|31', playId: 'g|1' }];
  const gone = x => [32, 'Gone Scorer', 'RB', x.td ? 6.5 : 0.5, { ...x, play: 'G.Scorer up the middle for 5 yards, TOUCHDOWN.', playKey: 'g|2|32', playId: 'g|2' }];
  const passer = [33, 'Late Passer', 'QB', 4.4, { td: true, scorer: false, play: TDP, playKey: 'g|3|33', playId: 'g|3' }];
  const res = run([
    { send: 'u2-feed.json' },
    { eval: WATCH },
    { send: 'u2-feed.json', mut: feedRows([gone({ td: true, scorer: true }), first], T0) },
    { eval: `window.__c.map(c => c.who)`, want: ['First Scorer'] },
    // the second touchdown is reversed before its turn: the same row, now half a point and no td
    { send: 'u2-feed.json', mut: feedRows([gone({ rev: true }), first], T0) },
    { send: 'u2-feed.json', mut: feedRows([passer, gone({ rev: true }), first], T0 + 1) },
    { eval: `!document.querySelector('.celeb, .celeb-toast') && window.__c.map(c => c.who + '/' + c.kind).join()`, want: 'First Scorer/TOUCHDOWN!,Late Passer/TD PASS', ms: 12000 },
    { send: 'u2-feed.json', mut: feedRows([[34, 'Late Scorer', 'WR', 7.2, { td: true, scorer: true, play: TDP, playKey: 'g|3|34', playId: 'g|3' }], passer, gone({ rev: true }), first], T0 + 2) },
    { eval: `window.__c.map(c => c.who).join()`, want: 'First Scorer,Late Passer,Late Scorer' }
  ]);
  expectClean(res);
});

test('feed: "This matchup" follows the matchup on screen when another one is being viewed', () => {
  const res = run([
    { send: 'u2-viewing.json', mut: `const mk = (tid, n) => ({ t: now, id: tid * 100, n, pos: 'WR', ab: 'BUF', head: '', d: 2, act: 9, tid, team: 'T', tot: 1, oppName: 'U', oppTot: 2, mine: tid === s.myId, opp: false, play: '', unmatched: true });
      const [mine, other] = s.league.flatMap(m => [m.h.id, m.a.id]).filter(id => id !== s.me.id && id !== s.op.id);
      s.myId = mine; s.focusId = s.me.id;
      s.feed = [mk(s.me.id, 'Viewed Mine'), mk(s.op.id, 'Viewed Opp'), mk(s.myId, 'Really Mine'), mk(other, 'Somebody Else')];` },
    { text: { sel: '#feed', includes: ['Viewed Mine', 'Viewed Opp'], notRe: 'Really Mine|Somebody Else' } },
    { eval: `document.querySelectorAll('#feed .fi.mine').length === 1 && document.querySelectorAll('#feed .fi.opp').length === 1` }
  ]);
  expectClean(res);
});

// ---------- game cards: one source per card (SW-06), Around the NFL opens its game (BR-06) ----------
// Kalshi live data for the first live game of d-four-live.json (NYG at IND; ESPN: 10-7, 4:12 2nd, IND ball, 2nd & 7 at IND 35).
const KL = over => `const g = s.games.find(x => x.id === '${GC_GAME}'); g.clock = '4:12'; g.clockSec = 252; g.period = 2;
  g.klive = Object.assign({ away: 10, home: 7, clock: '4:12', quarter: 2, status: 'inprogress', review: false, toA: 3, toH: 2, down: 2, yfd: 7, goal: false, pos: 65, possHome: true, last: 'K last play', lastTs: now - 20000, upd: now - 2000 }, ${JSON.stringify(over)});`;
const CARD = `(() => { const c = document.querySelector('#games .gc[data-gid="${GC_GAME}"]'), q = x => { const e = c.querySelector(x); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; };
  return { sc: [...c.querySelectorAll('.sc')].map(e => e.innerText).join('-'), src: c.querySelector('.clk').dataset.clk, dd: q('.dd b'), rz: /RED ZONE/.test(q('.dd')), possA: !!c.querySelector('.t:not(.r) .poss'), possH: !!c.querySelector('.t.r .poss') }; })()`;

test('game card: score, down and distance, possession and red zone come from one source at a time', () => {
  const res = run([
    { send: 'd-four-live.json', mut: KL({}) },
    { eval: CARD, want: { sc: '10-7', src: 'kalshi', dd: '2nd & 7 at IND 35', rz: false, possA: false, possH: true } },
    // Kalshi has the touchdown first and no down yet: no ESPN down and distance under Kalshi's score
    { send: 'd-four-live.json', mut: KL({ home: 13, clock: '4:05', down: 0, yfd: 0, pos: null, last: 'TOUCHDOWN' }) },
    { eval: CARD, want: { sc: '10-13', src: 'kalshi', dd: '', rz: false, possA: false, possH: false } },
    // a stoppage: Kalshi has no down at the same clock and score, ESPN still has it, so the card is ESPN's
    { send: 'd-four-live.json', mut: KL({ down: null, yfd: null, pos: null }) },
    { eval: CARD, want: { sc: '10-7', src: 'espn', dd: '2nd & 7 at IND 35', rz: false, possA: false, possH: true } },
    // ESPN's old red-zone flag and possession never ride on Kalshi's ball at midfield
    { send: 'd-four-live.json', mut: KL({ home: 13, clock: '3:30', down: 2, yfd: 5, pos: 50, possHome: false }) + ` g.sit.red = true;` },
    { eval: CARD, want: { sc: '10-13', src: 'kalshi', dd: '2nd & 5 at 50', rz: false, possA: true, possH: false } },
    // goal to go at the 8 is the red zone although ESPN's flag is still off
    { send: 'd-four-live.json', mut: KL({ home: 13, clock: '3:10', down: 1, yfd: 8, goal: true, pos: 8, possHome: true }) },
    { eval: CARD, want: { sc: '10-13', src: 'kalshi', dd: '1st & Goal at NYG 8', rz: true, possA: false, possH: true } },
    // Kalshi stale: everything is ESPN's again, and its flag is checked against its own spot (IND 35 is not the red zone)
    { send: 'd-four-live.json', mut: KL({ home: 13, upd: 0, lastTs: 0 }) + ` g.sit.red = true;` },
    { eval: CARD, want: { sc: '10-7', src: 'espn', dd: '2nd & 7 at IND 35', rz: false, possA: false, possH: true } }
  ]);
  expectClean(res);
});

test('around the NFL: a row opens that game, also when none of my players is in it', () => {
  const OTHER = '401873094';   // CAR at TB, not mine; made live with a drive here
  const res = run([
    { send: 'd-four-live.json', mut: `const g = s.games.find(x => x.id === '${OTHER}'); g.state = 'in'; g.detail = '9:00 - 1st'; g.period = 1; g.away.score = 3; g.home.score = 0;
      g.drive = { id: 'd9', away: true, start: 25, live: true, desc: '1 play, 5 yards', result: '', plays: [{ s: 25, e: 30, y: 5, t: 'A.Back up the middle to CAR 30 for 5 yards.', ty: 'Rush', dd: '1st & 10', sc: false }] };
      g.drives = [{ id: 'd9', ab: 'CAR', away: true, desc: '1 play, 5 yards', result: '', isScore: false, q: 1, startText: '', endText: '', n: 1 }];` },
    { exists: `#ticker .tk[data-gid="${OTHER}"]` },
    // the game tabs list every game of the week, this matchup's games first
    { eval: `(() => { const t = [...document.querySelectorAll('#market .tabs .seg')], i = t.findIndex(b => b.classList.contains('oth')); return i > 0 && t.length - i === document.querySelectorAll('#ticker .tk').length && t.slice(i).every(b => b.classList.contains('oth')) && !t[0].classList.contains('oth'); })()` },
    { click: `#ticker .tk[data-gid="${OTHER}"]` },
    { exists: `#market .gcast[data-gcg="${OTHER}"]` },
    { text: { sel: '#market .tabs .seg.on.oth', includes: ['CAR', 'TB'] } },
    { text: { sel: '#market .dlist', includes: ['CAR', '1 play, 5 yards'] } },
    { send: 'd-four-live.json', mut: `const g = s.games.find(x => x.id === '${OTHER}'); g.state = 'in'; g.detail = '8:30 - 1st';` },
    { exists: `#market .gcast[data-gcg="${OTHER}"]` }
  ]);
  expectClean(res);
});

// ---------- hero, what you need, win chart (SW-08, DS-09, SW-09, SW-15) ----------
test('win chart: thinned history (a point every 121 s) is one line, a real gap is bridged by a dashed stretch, and a multi-day axis names the days', () => {
  const hist = `s.hist = []; for (let i = 0; i < 300; i++) s.hist.push({ t: now - 66 * 3.6e6 + i * 121070, wp: 0.5 + 0.2 * Math.sin(i / 20), me: 10, op: 12 });
    const base = now - 300 * 2000; for (let i = 0; i < 300; i++) s.hist.push({ t: base + i * 2000, wp: 0.6, me: 20, op: 12 });`;
  const moves = `(document.querySelector('#wpsvg path').getAttribute('d').match(/M/g) || []).length`;
  // a matchup still being played (snapshot-live.json is finished: its scorebug shows the result and no win chart, DC-14)
  const res = run([
    { eval: `(localStorage.setItem('showWP', '1'), true)` },
    { send: 'snapshot-full.json', mut: hist },
    { click: '#tWP' }, { exists: '#wpsvg path' },
    { eval: `document.querySelector('#tWP').getAttribute('aria-expanded')`, want: 'true' },
    { eval: moves, want: 2 },                                // the thinned part, then the long stretch with no samples before the recent part
    { eval: `[...document.querySelectorAll('#wpsvg svg text')].map(t => t.textContent).filter(t => /AM|PM/.test(t)).map(t => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \\d/.test(t)).join()`, want: 'true,true,true,true,true' },
    { send: 'snapshot-full.json', mut: `s.hist = []; for (let i = 0; i < 100; i++) s.hist.push({ t: now - 2600000 + i * 20000 + (i >= 50 ? 600000 : 0), wp: 0.5, me: 1, op: 2 });` },
    { eval: moves, want: 2 },                                // ten minutes asleep: the solid line stops there
    { eval: `document.querySelectorAll('#wpsvg path.wpgap').length`, want: 2 },   // and a dashed stretch carries each team's last reading across, so the line is in one piece
    { eval: `/^M[\\d.]+,[\\d.]+H[\\d.]+V[\\d.]+$/.test(document.querySelector('#wpsvg path.wpgap').getAttribute('d'))`, want: true },
    { eval: `[...document.querySelectorAll('#wpsvg svg text')].some(t => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(t.textContent))`, want: false }
  ]);
  expectClean(res);
});

test('final matchup: "What you need" states the result and asks for nothing more', () => {
  const res = run([
    { send: 'snapshot-final.json' },
    { text: { sel: '#insights', includes: ['Result', 'Final: you lost by 17.9'], notRe: 'more points than projected|Players left|What you need' } },
    { text: { sel: '#hero', includes: ['FINAL'] } }
  ]);
  expectClean(res);
});

test('hero: between game windows the matchup is IN PROGRESS, not UPCOMING', () => {
  const res = run([
    { send: 'snapshot-final.json', mut: `s.me.S[0].g.state = 'PRE'; s.me.leftN = 1;` },
    { text: { sel: '#hero .pill', includes: ['IN PROGRESS'] } },
    { text: { sel: '#insights', includes: ['What you need'], notRe: 'Players left' } },   // what is left is in the scorebug
    { send: 'snapshot-final.json', mut: `for (const x of [...s.me.S, ...s.op.S]) x.g.state = 'PRE';` },
    { text: { sel: '#hero .pill', includes: ['UPCOMING'] } }
  ]);
  expectClean(res);
});

test('final game rows: every player chip is shown whole (SW-10)', () => {
  const res = run([
    { send: 'snapshot-final.json' },
    { count: { sel: '#games .gfr .gfr-p .pc', min: 3 } },
    { eval: `[...document.querySelectorAll('#games .gfr')].every(r => { const b = r.getBoundingClientRect(); return [...r.querySelectorAll('.pc')].every(c => { const q = c.getBoundingClientRect(); return q.width > 0 && q.left >= b.left - 1 && q.right <= b.right + 1 && q.bottom <= b.bottom + 1; }); })` }
  ]);
  expectClean(res);
});

// ---------- layout (DS-01, DS-02, DS-10, DS-11, DS-12, DS-13, DS-16, SW-14) ----------
test('CO-01: superflex, IDP and unknown-slot starters appear in the Lineups table under their own slot names', () => {
  const res = run([
    { send: 'snapshot-live.json', mut: `s.me.S[0].slotName = 'OP'; s.me.S.push({ ...s.me.S[1], id: 990001, n: 'I. Defender', pos: 'LB', slotName: 'LB' }); s.op.S.push({ ...s.op.S[1], id: 990002, n: 'U. Known', pos: 'LB', slotName: 'Slot 24' });` },
    { text: { sel: '#h2h table.h2h', includes: ['OP', 'LB', 'Slot 24', 'I. Defender', 'U. Known'] } },
    { eval: `[...document.querySelectorAll('#h2h table.h2h tbody tr td.sl')].map(t => t.textContent).filter(t => t === 'LB' || t === 'Slot 24' || t === 'OP').length === 3` }
  ]);
  expectClean(res);
});

test('CO-02 / CO-09: a two-week matchup is not FINAL after its first week, and the header names both weeks', () => {
  const res = run([
    { send: 'snapshot-final.json', mut: `s.matchupPeriod = s.week; s.mpWeeks = [s.week, s.week + 1]; s.weeksLeft = 1;` },
    { text: { sel: '#hero .pill', notRe: 'FINAL' } },
    { text: { sel: '#crumb', re: 'Weeks [0-9]+-[0-9]+ · week 1 of 2' } }
  ]);
  expectClean(res);
});

test('CO-10 / CO-08: after the championship the Season tab shows the champion and the real scores, no paused notice', () => {
  const res = run([
    { send: 'w4a-snapshot-postseason.json' },
    { click: '#nSeason' },
    { text: { sel: '#vSeason', includes: ['Season complete', 'Champion', 'Team C', '115.9', '112.4', '121.7'], re: '[Ww][Ee][Ee][Kk] 17', notRe: 'paused|NaN|undefined|where you finish|%' } }
  ]);
  expectClean(res);
});

test('CO-14: viewing another matchup, the Players filter and the ticker use that matchup, not "Mine" / "your"', () => {
  const v = JSON.parse(fs.readFileSync(path.join(FIX, 'u2-viewing.json'), 'utf8'));
  const res = run([
    { send: 'u2-viewing.json', mut: 's.feed = [];' },
    { click: '#nPlayers' },
    { text: { sel: '#vPlayers .pfbar', includes: [v.me.name, v.op.name], notRe: 'Mine|Opponent' } },
    { text: { sel: '#ticker2', re: 'this matchup', notRe: 'your matchup' } }
  ]);
  expectClean(res);
});
const FEED_MINE = `Object.assign(s.feed[0], { mine: true, opp: false, tid: s.me.id, n: 'Scorer A', d: 6, play: 'Scorer A 24 yd pass, TOUCHDOWN', clk: '4:12 - 2nd' }); s.me.winProb = 0.31;`;
const ROWS = `[...document.querySelectorAll('#h2h table.h2h tbody tr:not(.tot)')]`;
// nothing in the header is cut off: the week is whole and every tab and button sits inside the window, left of the actions
const HEADER_WHOLE = `(() => { const c = document.getElementById('crumb'), a = document.querySelector('.top .actions').getBoundingClientRect();
  return c.scrollWidth <= c.clientWidth && [...document.querySelectorAll('.top .nav .seg')].every(b => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().right <= a.left)
    && [...document.querySelectorAll('.top .actions > *')].filter(e => e.getClientRects().length).every(e => e.getBoundingClientRect().right <= innerWidth); })()`;
const SECNAV_FLUSH = `(() => { const n = document.querySelector('.secnav'), m = document.querySelector('#hero .sbmini'), bg = getComputedStyle(n).backgroundColor;
  return Math.abs(n.getBoundingClientRect().top - m.getBoundingClientRect().bottom) <= 1 && (/^rgb\\(/.test(bg) || /, ?1\\)$/.test(bg)); })()`;
test('DS-01 / DS-02 / DS-11: at 1280x720 the scorebug is about 160 px, lineup rows are 44 px, most starters are on the first screen and the header is whole', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1280x720' },
    { send: 'd-four-live.json', mut: FEED_MINE },
    { eval: `(() => { const h = document.getElementById('hero').offsetHeight; return h >= 140 && h <= 172; })()` },
    { exists: '#hero .sb-wp #tWP .wpbar i' },   // the win chance is a bar across the scorebug
    { text: { sel: '#hero', includes: ['4 playing', '2 playing', 'Projected 107.2', 'Win chance', '31%', 'ESPN', 'Scorer A', 'Q2 4:12', 'Week 12'], notRe: 'TRAIL BY|LEAD BY' } },
    { absent: '#hero .sb-mg' },   // no margin pill between the scores
    { eval: `document.querySelector('#hero .sb-mid [role=status].vh').textContent === 'Trailing by 17.9'` },   // the words stay for screen readers
    { absent: '#hero .dots' },
    { eval: `${ROWS}.length >= 10 && ${ROWS}.every(r => Math.abs(r.offsetHeight - 44) <= 1)` },
    { eval: `${ROWS}.filter(r => r.getBoundingClientRect().bottom <= innerHeight - 44).length >= 5` },
    { text: { sel: '#crumb', includes: ['Week 12'], notRe: 'Test League' } },
    { eval: HEADER_WHOLE },
    { eval: `(window.scrollTo(0, 900), true)` },
    { eval: `document.body.classList.contains('sbstuck') && Math.abs(document.querySelector('#hero .sbmini').getBoundingClientRect().top - document.querySelector('.top').offsetHeight) <= 1` },
    { text: { sel: '#hero .sbmini', includes: ['107.2', '125.1', '31%'] } },
    // the section bar sits flush under the stuck scorebug (no gap) and is opaque in both themes, so rows never show through it
    { eval: SECNAV_FLUSH }, { theme: 'light' }, { eval: SECNAV_FLUSH }, { theme: 'dark' },
    { eval: `(window.scrollTo(0, 0), true)` },
    { eval: `!document.body.classList.contains('sbstuck')` }
  ]);
  expectClean(res);
});

test('DS-02: the scorebug row of the last change is absent until something happens, and a catch-up item is never shown there', () => {
  const res = run([
    { send: 'd-four-live.json', mut: `for (const x of s.feed) { x.mine = false; x.opp = false; }` },
    { absent: '#hero .sb-r4' },
    { send: 'd-four-live.json', mut: `Object.assign(s.feed[0], { mine: true, tid: s.me.id, catchup: true, play: '' });` },
    { absent: '#hero .sb-r4' },
    { send: 'snapshot-final.json' },
    { text: { sel: '#hero', includes: ['FINAL'], notRe: 'Projected|LOST −' } }
  ]);
  expectClean(res);
});

test('DS-10: large windows scale the page (1920 by 1.15, 2560 by 1.4), the header is still whole; 1920 keeps one main column, 2560 is the command center', () => {
  const res = run([
    { size: '1920x1080' },
    { send: 'd-four-live.json' },
    { eval: `Math.round(innerWidth)`, want: 1670 },
    { eval: HEADER_WHOLE },
    { eval: `document.getElementById('w-h2h').getBoundingClientRect().width >= 900` },
    { size: '2560x1440' },
    { eval: `Math.abs(innerWidth - 1829) <= 1` },
    { eval: `(() => { const h = document.getElementById('hero').offsetHeight; return h >= 140 && h <= 172; })()` },
    { exists: 'body.cmd' },   // from a 1955 px window (zoom.js cmdOn) the Matchup page is the three-column command center: the lineups column is narrower, rows keep their height
    { eval: `document.getElementById('w-h2h').getBoundingClientRect().width >= 540 && ${ROWS}.every(r => Math.abs(r.offsetHeight - 44) <= 1)` },
    { eval: HEADER_WHOLE },
    { eval: `Math.abs(document.querySelector('.top .brand').getBoundingClientRect().left - document.getElementById('hero').getBoundingClientRect().left) <= 2` }
  ]);
  expectClean(res);
});

test('DS-12 / SW-14: every game card uses one grid, labels stay on one line, and on a short window four compact cards fit', () => {
  const res = run([
    { send: 'd-four-live.json', mut: `for (const g of s.games) if (g.state === 'in') (g.kalshi = g.kalshi || { away: { p: 0.4, src: 'mid' }, home: { p: 0.6, src: 'mid' }, asOf: now }).lines = { margin: -3.5, away: 20.5, home: 24, asOf: now };` },
    { click: '#gMulti' }, { absent: 'body.multi' },          // full cards: these carry the market rows
    { count: { sel: '#games .gc .mk .mline', min: 4 } }, { text: { sel: '#games .gc .mk .mline', re: 'Spread [A-Z]{2,3} −3\\.5', notRe: 'IMPLIED' } },
    { eval: `new Set([...document.querySelectorAll('#games .gc .mk')].map(m => getComputedStyle(m).gridTemplateColumns.split(' ')[0])).size === 1 && [...document.querySelectorAll('#games .mk .src')].every(e => e.offsetHeight <= 20 && e.scrollWidth <= e.clientWidth)` },
    { size: '1280x720' },
    { click: '#gMulti' }, { exists: 'body.multi' },
    { eval: `[...document.querySelectorAll('#games .gc.live')].length === 4 && [...document.querySelectorAll('#games .gc.live')].every(c => c.getBoundingClientRect().bottom <= innerHeight - 44)` }
  ]);
  expectClean(res);
});

test('DS-16 / DS-13: no lower-case text under 12 px on Matchup, a popover term is a 24 px target, and paired cards do not stretch', () => {
  const res = run([
    { send: 'd-four-live.json', mut: FEED_MINE },
    { eval: `(() => { const w = document.createTreeWalker(document.getElementById('vMatch'), NodeFilter.SHOW_TEXT); let n, bad = 0; while ((n = w.nextNode())) { const t = n.textContent.trim(), e = n.parentElement; if (!t || !e.getClientRects().length) continue; const cs = getComputedStyle(e); if (parseFloat(cs.fontSize) < 12 && cs.textTransform !== 'uppercase' && t !== t.toUpperCase()) bad++; } return bad; })()`, want: 0 },
    // says what was hit instead of false, so a failure names the element covering the term
    { eval: `(() => { const t = document.querySelector('#hero .sb-pjl'), r = t.getBoundingClientRect(); const ext = -parseFloat(getComputedStyle(t, '::after').top) || 0; if (r.height + 2 * ext < 24) return 'hit area ' + (r.height + 2 * ext) + ' px tall';
      const d = e => e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/ +/).join('.') : '') : 'nothing';
      const bad = [r.top - 4, r.bottom + 4].map(y => { const e = document.elementFromPoint(r.left + r.width / 2, y); return !!e && e.closest('.term') === t ? '' : 'y=' + Math.round(y) + ' hits ' + d(e) + ' (term ' + Math.round(r.top) + '-' + Math.round(r.bottom) + ', window ' + innerWidth + 'x' + innerHeight + ')'; }).filter(Boolean);
      return bad.join('; ') || 'ok'; })()`, want: 'ok' },
    { eval: `getComputedStyle(document.getElementById('rowIns')).alignItems`, want: 'start' }
  ]);
  expectClean(res);
});
const CONTRAST = `(() => {
  const probe = document.createElement('i'); document.body.appendChild(probe);
  const rgba = v => { probe.style.color = ''; probe.style.color = 'var(--' + v + ')'; const m = getComputedStyle(probe).color.match(/[\\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = c => { const a = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const card = rgba('card'), bad = [];
  const pairs = [['tx','card'],['tx2','card'],['mut','card'],['mut','bg'],['dim','card'],['dim','card2'],['dim','bg'],['me','card'],['opp','card'],['live','card'],['live','live-bg'],
    ['up','up-bg'],['up-mark','card'],['dn','card'],['mkt','card'],['mkt','mkt-bg'],['warn','card'],['warn','warn-bg'],['alert-tx','card'],['pre','card'],['axis','card'],['chart-a','card'],['chart-b','card'],
    ['me2','me-bg'],['field','card'],['field','field-bg'],['mut','up-bg'],['mut','me-bg'],['mut','opp-bg'],['warn','card2'],['rz','card'],['warn-box-tx','warn-box'],['alert-box-tx','alert-box'],['good-box-tx','good-box'],['focus','card',3],['focus','bg',3],['ctl','card',3]];
  for (const [f, b, min = 4.5] of pairs) { const bg = over(rgba(b), card), r = cr(over(rgba(f), bg), bg); if (r < min) bad.push(f + ' on ' + b + ' ' + r.toFixed(2)); }
  probe.remove(); return bad;
})()`;
const TOKEN = v => `getComputedStyle(document.documentElement).getPropertyValue('--${v}').trim()`;

test('colour: every text token passes WCAG AA in both themes, and each colour has one meaning (DS-03, DS-17, DS2-17)', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { theme: 'dark' }, { eval: CONTRAST, want: [] },
    { eval: `${TOKEN('up')} !== ${TOKEN('live')} && ${TOKEN('up-bg')} !== ${TOKEN('live-bg')}` },
    { eval: `${TOKEN('chart-b')} !== ${TOKEN('dn')} && ${TOKEN('focus')} !== ${TOKEN('warn')} && ${TOKEN('s3')} !== ${TOKEN('warn')}` },
    { theme: 'light' }, { eval: CONTRAST, want: [] },
    { eval: `${TOKEN('up')} !== ${TOKEN('live')} && ${TOKEN('chart-b')} !== ${TOKEN('dn')} && ${TOKEN('focus')} !== ${TOKEN('warn')}` }
  ]);
  expectClean(res);
});

test('colour: Season paints only my matchup in my / opponent colours; stale market numbers are dimmed by colour, not opacity (DS-03c, DS-17a)', () => {
  const res = run([
    { send: 'snapshot-live.json' },
    { click: '#nSeason' },
    { count: { sel: '#vSeason .schtbl .wpt', min: 2 } },
    { eval: `[...document.querySelectorAll('#vSeason .schtbl tr')].every(r => r.classList.contains('me-row') === !r.querySelector('.wpt.neu'))` },
    { eval: `(() => { const s = document.getElementById('strip'); return s.classList.contains('idle') && getComputedStyle(s).visibility === 'hidden' && s.hasAttribute('inert'); })()` },
    { click: '#nMatch' },
    { eval: `(() => { const d = document.createElement('span'), e = document.createElement('span'); d.className = 'dim'; e.className = 'stl'; document.body.append(d, e); const r = getComputedStyle(e).opacity + ' ' + (getComputedStyle(e).color === getComputedStyle(d).color); d.remove(); e.remove(); return r; })()`, want: '1 true' }
  ]);
  expectClean(res);
});

test('silence: no age narration anywhere, and the feed shows the game clock of the change (DS-08)', () => {
  // an age, not a baseline: "vs 24h ago" labels a change and stays (market numbers say what they are)
  const AGE = '\\b\\d+ ?(s|m|min|minutes?|seconds?) ago\\b|\\b\\d+ ?(s|min|h) old\\b|refreshes every|Last updated|press F5|Retry now|since the app opened';
  const res = run([
    { send: 'snapshot-live.json', mut: `s.feed[0].clk = 'Q2 4:12'; s.feed[0].mine = true; for (const x of s.feed.slice(1)) delete x.clk;` },
    { text: { sel: '#feed', includes: ['Q2 4:12'] } },
    { absent: '[data-ago]' },
    { text: { sel: 'body', re: '\\S', notRe: AGE } },
    { click: '#nMarket' }, { text: { sel: 'body', re: '\\S', notRe: AGE } },
    { click: '#nPlayers' }, { text: { sel: 'body', re: '\\S', notRe: AGE } },
    // the feed's when-label does not tick: the same text a few seconds later
    { click: '#nMatch' },
    { eval: `(window.__fd = document.querySelector('#feed .fd .fclk').textContent, true)` },
    { wait: 2200 },
    { eval: `document.querySelector('#feed .fd .fclk').textContent === window.__fd` }
  ]);
  expectClean(res);
});

test('tour: never over the team picker or a banner; starts once a team is set and no banner shows (DS-06)', () => {
  const res = run([
    { send: 'snapshot-needteam.json' },
    { wait: 300 },
    { eval: `document.getElementById('tour').classList.contains('hid') && localStorage.getItem('fl.tour') !== '1'` },
    { send: 'snapshot-live.json', set: { errors: ['ESPN did not answer'] } },
    { text: { sel: '#banner', re: '\\S' } },
    { eval: `document.getElementById('tour').classList.contains('hid') && localStorage.getItem('fl.tour') !== '1'` },
    { send: 'snapshot-live.json' },
    { visible: '#tour' },
    // a banner that comes up mid-tour hides it
    { send: 'snapshot-live.json', set: { errors: ['ESPN did not answer'] } },
    { eval: `document.getElementById('tour').classList.contains('hid')` }
  ]);
  expectClean(res);
});

const STOPS = `[...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(e => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length)`;
test('keyboard: skip link, one Tab stop per tab list and toggle group, arrow keys, focus clear of the ticker (DS-07, DS2-13)', () => {
  const key = (k, sel) => `(document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true })), document.activeElement.id || document.activeElement.textContent)`;
  const res = run([
    { send: 'snapshot-live.json' },
    { eval: `localStorage.setItem('fl.tour', '1') || true` },
    { exists: '#h2h .lnk' },
    // the skip link is the first stop and lands on the lineups
    { eval: `${STOPS}[0].matches('a.skip')` },
    { click: 'a.skip' },
    { eval: `document.activeElement.id` , want: 'h2h' },
    // one stop for the five view tabs, one per toggle group, none for a repeated "likely range"
    { eval: `${STOPS}.filter(e => e.matches('[role=tab]')).map(e => e.id)`, want: ['nMatch'] },
    { eval: `[...document.querySelectorAll('.segs')].filter(g => g.getClientRects().length).every(g => [...g.querySelectorAll(':scope > button')].filter(b => b.tabIndex >= 0).length === 1)` },
    { eval: `${STOPS}.length <= 80` },
    { eval: `getComputedStyle(document.documentElement).scrollPaddingBottom`, want: '56px' },
    { eval: `document.querySelectorAll('main').length`, want: 1 },
    { eval: `document.querySelectorAll('[role=tabpanel]').length`, want: 5 },
    // arrow keys move along the tab list and open the tab
    { eval: `(document.getElementById('nMatch').focus(), true)` },
    { eval: key('ArrowRight'), want: 'nPlayers' },
    { eval: `document.getElementById('nPlayers').getAttribute('aria-selected') === 'true' && document.getElementById('nPlayers').tabIndex === 0 && document.getElementById('nMatch').tabIndex === -1 && !document.getElementById('vPlayers').classList.contains('hid')` },
    { eval: key('End'), want: 'nSeason' },
    { eval: key('ArrowRight'), want: 'nMatch' },
    { eval: key('ArrowLeft'), want: 'nSeason' },
    { eval: key('Home'), want: 'nMatch' },
    // arrow keys inside a toggle group move focus between its buttons
    { eval: `(document.querySelector('#feed .segs button.on').focus(), true)` },
    { eval: key('ArrowRight'), want: 'League' }
  ]);
  expectClean(res);
});

test('BR-08: a Projections tab that keeps failing logs its error once, not on every snapshot', () => {
  const bad = { send: 'snapshot-live.json', mut: `s.me.S[0].mkt = { mean: 9, floor: 1, ceil: 20, cov: ['x'], det: { stats: 5, sims: 1 } };` };
  const res = run([bad, { click: '#nMarket' }, { text: { sel: '#vMarket', includes: ['hit an error'] } }, bad, bad, bad, { wait: 400 }]);
  assert.deepStrictEqual(res.failures, []);
  assert.strictEqual(res.consoleErrors.length, 1, JSON.stringify(res.consoleErrors));
});

// ---------- review fixes: lineup row clock, BYE once, week label, one clock format, market change chip, player page without Retry ----------
const ROW_CLOCKS = `[...document.querySelectorAll('#h2h .lr1')].filter(r => r.querySelector('.lr-k')).map(r => { const k = r.querySelector('.lr-k').getBoundingClientRect(), b = r.getBoundingClientRect();
  return k.width > 0 && k.left >= b.left - 1 && k.right <= b.right + 1 && r.querySelector('.lr-k').scrollWidth <= r.querySelector('.lr-k').clientWidth + 1; })`;
// an opponent shown is shown whole: either its text fits or it sits on the hidden second line
const ROW_OPPS = `[...document.querySelectorAll('#h2h .lr-o')].every(o => { const c = o.querySelector('.lr-c'); return c.offsetTop - o.offsetTop >= o.clientHeight || c.getBoundingClientRect().right <= o.getBoundingClientRect().right + 0.5 && c.getBoundingClientRect().left >= o.getBoundingClientRect().left - 0.5; })`;
test('lineup rows at 1280 px: the game clock or kickoff is always whole; a bye says BYE once; the clock reads "Q3 8:12"', () => {
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1280x720' },
    { send: 'snapshot-full.json' },
    { eval: `${ROW_CLOCKS}.length >= 10` },
    { eval: `${ROW_CLOCKS}.every(Boolean)` },
    { eval: ROW_OPPS },
    { eval: `[...document.querySelectorAll('#h2h .lr-k')].map(k => k.textContent).filter(t => /\\d:\\d\\d/.test(t) && !/AM|PM/.test(t)).every(t => /^Q3 8:12$/.test(t))` },
    { eval: `[...document.querySelectorAll('#h2h tbody tr')].filter(r => /BYE/.test(r.innerText)).map(r => r.innerText.match(/BYE/gi).length)`, want: [1] },
    { size: '1920x1080' },
    { eval: `${ROW_CLOCKS}.every(Boolean)` },
    { eval: ROW_OPPS }
  ]);
  expectClean(res);
});

test('a two-week matchup: the scorebug names both weeks like the header', () => {
  const res = run([
    { send: 'snapshot-full.json', mut: `s.mpWeeks = [14, 15]; s.matchupPeriod = 14;` },
    { text: { sel: '#hero .sb-wk', includes: ['Weeks 14-15 · week 1 of 2'] } },
    { text: { sel: '#hero .sb-r1', notRe: '^Week 14' } }
  ]);
  expectClean(res);
});

test('one clock format ("Q3 8:12") on the matchup, the game cards, the Players and Free agents tabs', () => {
  const ESPN_CLOCK = '\\d:\\d\\d - (1st|2nd|3rd|4th)';
  const res = run([
    { send: 'snapshot-full.json' },
    { text: { sel: '#games', includes: ['Q3 8:12'], notRe: ESPN_CLOCK } },
    { text: { sel: '#h2h', includes: ['Q3 8:12'], notRe: ESPN_CLOCK } },
    { click: '#nPlayers' }, { text: { sel: '#vPlayers', includes: ['Q3 8:12'], notRe: ESPN_CLOCK } },
    { click: '#nFA' }, { text: { sel: '#vFA', re: '\\S', notRe: ESPN_CLOCK } },
    { click: '#nMatch' }, { text: { sel: 'body', re: '\\S', notRe: ESPN_CLOCK } }
  ]);
  expectClean(res);
});

test('game card market rows: the Kalshi change chip names its baseline and stays inside its column at 1280 and 1920', () => {
  const FITS = `(() => { const c = [...document.querySelectorAll('#games .mk .px .chg')]; return c.length >= 2 && c.every(x => { const p = x.closest('.px').getBoundingClientRect(), r = x.getBoundingClientRect(); return r.right <= p.right + 0.5 && r.left >= p.left - 0.5; }); })()`;
  const res = run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { size: '1280x720' },
    { send: 'snapshot-full.json' },
    { eval: FITS },
    { eval: `[...document.querySelectorAll('#games .mk .px .chg.up, #games .mk .px .chg.dn')].every(x => /24h$/.test(x.textContent) && /vs 24 hours ago/.test(x.title) && !!x.querySelector('.cb[data-pop]'))` },
    { size: '1920x1080' },
    { eval: FITS },
    // a narrow card (two compact cards side by side on the owner's screen): the chip wraps under the chance, still inside its cell
    { eval: `(document.querySelectorAll('#games .mk').forEach(m => { m.style.width = '250px'; }), true)` },
    { eval: FITS }
  ]);
  expectClean(res);
});

test('player page: a failed bio or game log shows a plain line, no Retry button, and loads by itself later (at most every 30 s)', () => {
  const res = run([
    { fail: ['gamelog', 'player'] },
    { send: 'snapshot-live.json' },
    { click: '#nPlayers' }, { click: '#vPlayers tr.pb-r' },
    { exists: '#glog [data-fail="log"]' }, { exists: '[data-fail="bio"]' },
    { text: { sel: '#vPlayers', includes: ['The game log is not available right now', 'The bio is not available right now'], notRe: 'Retry|Refresh|HTTP 503' } },
    { absent: '#vPlayers button.retry' },
    { send: 'snapshot-live.json' }, { send: 'snapshot-live.json' },
    { calls: { ch: 'gamelog', n: 1 } }, { calls: { ch: 'player', n: 1 } },   // no hammering on every snapshot
    { fail: [] },
    { wait: 30500 },
    { send: 'snapshot-live.json' },
    { exists: '#glog table.glog' },
    { absent: '[data-fail]' },
    { calls: { ch: 'gamelog', n: 2 } }
  ]);
  expectClean(res);
});

test('the standings card fits its card at 1280 and 1920, with short headers and one full-row tint on my row', () => {
  const fit = `(() => { const c = document.getElementById('standings'), t = c.querySelector('table.stw'), cr = c.getBoundingClientRect(), tr = t.getBoundingClientRect(); const cells = [...t.querySelectorAll('tr.me-row td')]; return tr.right <= cr.right - 15 && [...t.querySelectorAll('thead th')].map(x => x.textContent).join('|') === '#|Team|Now|Proj|PF|PA' && cells.length === 6 && cells.every(x => getComputedStyle(x).backgroundColor !== 'rgba(0, 0, 0, 0)') || 'table right ' + tr.right + ' card right ' + cr.right; })()`;
  const res = run([
    { size: '1280x720' }, { send: 'snapshot-full.json' }, { eval: fit },
    { size: '1920x1080' }, { send: 'snapshot-full.json' }, { eval: fit },
  ]);
  assert.ok(res.ok, res.msg);
});

// The full fixture is a weather week (heavy rain in the live game, wind and deep cold in the upcoming one): the ESPN line says so.
test('the projection popovers are small tables (ESPN / Market / Likely range), not a paragraph', () => {
  const res = run([
    { send: 'snapshot-full.json' },
    { eval: `(() => { const t = [...document.querySelectorAll('#h2h .lr-pm')].find(x => /^proj 22\\.3/.test(x.textContent)); t.click(); const p = document.getElementById('flpop'); const tx = [...p.querySelectorAll('.popt tr')].map(r => [...r.children].map(c => c.textContent.trim()).join('|')); p.remove; return tx.join(' / ') === '|So far|Rest|Total / ESPN + weather|17.0|5.3|22.3 / Market|17.0|10.0|27.0 / Likely range|||18.7–36.8' && p.querySelectorAll('.popn').length === 3 && /heavy rain takes −27% for a QB/.test(p.textContent) && /Kalshi props \\(TD, Pass yds, Pass TD\\)/.test(p.textContent) || tx.join(' / '); })()` },
    { eval: `(document.body.click(), !document.getElementById('flpop'))` },
    { eval: `(() => { const t = [...document.querySelectorAll('#h2h .lr-pm')].find(x => /^proj 11\\.5/.test(x.textContent)); t.click(); const tx = [...document.querySelectorAll('#flpop .popt tr')].map(r => [...r.children].map(c => c.textContent.trim()).join('|')).join(' / '); return tx === '|Projected / ESPN|13.5 / With cold −15%|11.5 / Market|14.0 / Likely range|4.6–25.3' || tx; })()` },
    { eval: `(() => { document.querySelector('#hero .sb-pjl').click(); const tx = [...document.querySelectorAll('#flpop .popt tr')].map(r => [...r.children].map(c => c.textContent.trim()).join('|')).join(' / '); return /^\\|Projected\\|ESPN\\|Market \\/ You\\|106\\.7\\|111\\.0\\|[0-9.]+ \\/ Opponent\\|91\\.7\\|112\\.0\\|/.test(tx) || tx; })()` },
  ]);
  assert.ok(res.ok, res.msg);
});

test('Matchup page: lineups, what you need, game, props, standings; nothing is squeezed or overlaps at 1280 and 1920; 2560 is the command center', () => {
  const OK = `(() => {
    const r = id => document.getElementById(id).getBoundingClientRect(), cmd = document.body.classList.contains('cmd'), side = document.getElementById('c-side').getBoundingClientRect();
    const bad = [];
    const ids = ['h2h', 'market', 'standings', 'insights', 'swings', 'props'];
    for (const id of ids) { const b = r(id); if (!b.width) continue; if (b.width < 300) bad.push(id + ' is ' + Math.round(b.width) + ' px wide'); if (b.right > side.left + 1) bad.push(id + ' runs under the games column'); }
    const t = document.querySelector('#standings table.stw'); if (t && t.getBoundingClientRect().right > r('standings').right) bad.push('standings table overflows its card');
    { const A = r('insights'), B = r('swings'); if (A.width && B.width && A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) bad.push('insights overlaps swings'); }
    const y = id => r(id).top;
    if (document.getElementById('league')) bad.push('the league scoreboard card is back');
    if (!cmd) {
      if (!(y('w-h2h') < y('w-ins') && y('w-ins') < y('w-market') && y('w-market') < y('w-props') && y('w-props') < y('w-lg'))) bad.push('order: lineups, what you need, game, props, standings');
      if (innerWidth * window.fl.zoomInfo().z >= 1955) bad.push('no command center at ' + innerWidth);
    } else {
      const L = document.getElementById('c-left').getBoundingClientRect(), R = document.getElementById('c-right').getBoundingClientRect(), H = r('hero');
      if (!(L.right <= R.left + 1 && R.right <= side.left + 1)) bad.push('the three columns overlap');
      if (!(H.left >= L.left - 1 && H.right <= L.right + 8 && H.bottom <= L.top + 1)) bad.push('the scorebug is not on top of the first column');
      if (document.documentElement.scrollHeight > innerHeight + 1) bad.push('the page scrolls (' + document.documentElement.scrollHeight + ' > ' + innerHeight + ')');
      for (const c of [L, R, side]) if (c.bottom > innerHeight - 40) bad.push('a column runs under the ticker');
      if (!(y('w-h2h') < y('w-ins') && y('w-ins') < y('w-lg') && y('w-market') < y('w-props'))) bad.push('order inside the columns');
      if (side.right > innerWidth + 1 || L.left < 0) bad.push('columns leave the window');
      if (getComputedStyle(document.getElementById('secnav')).display !== 'none') bad.push('section nav still shown');
    }
    return bad.length ? innerWidth + ' px: ' + bad.join('; ') : true; })()`;
  const steps = [{ eval: `(localStorage.setItem('fl.tour', '1'), true)` }];
  for (const size of ['1280x720', '1920x1080', '2560x1440', '3440x1440']) for (const fx of ['snapshot-full.json', 'd-four-live.json']) steps.push({ size }, { send: fx }, { eval: OK }, { eval: `document.body.classList.contains('cmd') === (innerWidth * window.fl.zoomInfo().z >= 1955)` });
  // the other tabs still scroll in the command center
  steps.push({ exists: 'body.cmd' }, { click: '#nSeason' }, { eval: `(() => { const c = document.getElementById('content'); return c.scrollHeight > c.clientHeight ? getComputedStyle(c).overflowY === 'auto' : true; })()` }, { click: '#nMatch' });
  expectClean(run(steps));
});

test('game day: who swings it, the red-zone strip, the win-chance move on a feed item, the two markets as one number', () => {
  const MUT = `
    const g = s.games.find(x => x.state === 'in'); delete g.klive;
    g.sit.red = true; g.sit.possText = 'MIA 8'; g.sit.dd = '1st & Goal at MIA 8'; g.sit.poss = g.away.id;
    g.kalshi.asOf = now; g.pm.asOf = now;
    s.feed.forEach((x, i) => { x.t -= i * 600000; });
    const f = s.feed[1]; s.hist = [{ t: f.t - 5000, wp: 0.5, me: 1, op: 1 }, { t: f.t, wp: 0.58, me: 2, op: 1 }];`;   // the reading before the change and the one that holds it (AS-03)
  expectClean(run([
    { eval: `(localStorage.setItem('fl.tour', '1'), true)` },
    { send: 'snapshot-full.json', mut: MUT },
    // who swings it: the app's model, named; every row has a quiet-game and a big-game win chance and the track
    { text: { sel: '#swings', includes: ['Who swings it', 'model'], notRe: 'Plays that could flip it' } },
    { count: { sel: '#swings .swt tr', min: 3 } },
    { eval: `[...document.querySelectorAll('#swings .swg')].every(e => /^(<1|>99|\\d+(\\.5)?)%\\s*(<1|>99|\\d+(\\.5)?)%$/.test(e.textContent.trim().replace(/\\s+/g, ' ')) && e.querySelector('.swb i') && e.querySelector('.swb u'))` },
    { eval: `(() => { const r = [...document.querySelectorAll('#swings .swt tr')].map(tr => { const b = tr.querySelectorAll('.swg b'); const n = e => parseFloat(e.textContent.replace(/[<>]/g, '')); return [tr.querySelector('.who').textContent, n(b[0]), n(b[1])]; }); return r.every(([w, lo, hi]) => w === 'YOU' ? lo <= hi : lo >= hi) || JSON.stringify(r); })()` },
    // red zone: the team with the ball, the down, and whose players are in the game; it opens the game
    { exists: '#rz:not(.hid) .rzr.both' },
    { text: { sel: '#rz', includes: ['RED ZONE', 'BUF', '1st & Goal at MIA 8', 'yours:', 'A. Ashgrove', 'theirs:', 'P. Dunmore'] } },
    { eval: `document.querySelector('#rz .rzr').dataset.gid === String(${'`'}401990001${'`'})` },
    // the feed item with a reading on both sides shows ESPN's win chance before and after; the others show nothing
    { count: { sel: '#feed .fwp', min: 1, max: 1 } },
    { text: { sel: '#feed .fwp', re: 'ESPN WIN\\s*50% → 58%' } },   // whose win chance it is, on screen (AC-17)
    { eval: `/ESPN's win chance for you before and after/.test(document.querySelector('#feed .fwp').title)` },
    // both markets live and two-sided: one headline row, each venue still on its own row
    { text: { sel: '#games .gc.live .mk', includes: ['Markets', 'Kalshi', 'Polymarket', 'ESPN'] } },
    { eval: `/average of Kalshi's and Polymarket's fair prices/.test(document.querySelector('#games .gc.live .mk .src.cns').dataset.pop)` },
    // without the red zone the strip is gone; a delayed venue means no consensus
    { send: 'snapshot-full.json' },
    { exists: '#rz.hid' }, { absent: '#rz .rzr' }, { absent: '#games .mk .src.cns' }, { absent: '#feed .fwp' },
    // the sound is a setting, off by default
    { click: '#bSet' }, { eval: `document.getElementById('sRz').checked === false` }, { click: '#sRz' }, { click: '#sSave' },
    { eval: `localStorage.getItem('fl.rzSound')`, want: '1' }
  ]));
});
