// Smoke tests of wave 4 (other league types, the team picker, the season in use) in the real renderer: a league that is not
// head-to-head points (AL-02), before the draft (AL-10), a login with two teams and two teams of the same name (AL-07, AL-11), a past
// season said once with the current one a click away and its year in the header (AL-03), and the free-agent positions not listed (AL-08).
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
const NO_MATCH = 'delete s.me; delete s.op; delete s.props; delete s.propsById; delete s.hist; delete s.alerts; s.bye = false; s.season = null;';

test('AL-02 / AL-10: a total-points or category league and a league before its draft get an honest panel, not a bye or a 0.0 game', () => {
  expectClean(run([
    { send: 'snapshot-full.json', mut: NO_MATCH + ' s.leagueType = "TOTAL_POINTS";' },
    { text: { sel: '#hero', includes: ['This league scores by total points.', 'head-to-head points leagues', 'Free agents'], notRe: 'no matchup this week|0\\.0|undefined' } },
    { send: 'snapshot-full.json', mut: NO_MATCH + ' s.leagueType = "H2H_CATEGORY";' },
    { text: { sel: '#hero', includes: ['head-to-head categories'] } },
    { click: '#nSeason' },
    { text: { sel: '#vSeason', includes: ['head-to-head points leagues'], notRe: 'Running the season simulation' } },
    { click: '#nMatch' },
    { send: 'snapshot-full.json', mut: NO_MATCH + ' s.predraft = { at: now + 5 * 86400000 };' },
    { text: { sel: '#hero', includes: ["Your league hasn't drafted yet.", 'The draft is on', 'after the draft'], notRe: 'no matchup this week|undefined|Invalid' } },
    { send: 'snapshot-full.json', mut: NO_MATCH + ' s.predraft = { at: null };' },
    { text: { sel: '#hero', includes: ["Your league hasn't drafted yet."], notRe: 'The draft is on' } }
  ]));
});

test('AL-07 / AL-11: the picker offers only the teams the login manages, and tells same-named teams apart by manager', () => {
  const PICK = `delete s.me; delete s.op; delete s.props; delete s.propsById; delete s.hist; delete s.alerts; s.myId = null; s.needTeam = true; s.teams[1].name = 'Same Name'; s.teams[3].name = 'Same Name'; s.teams[1].mgr = 'mgr_two';`;
  expectClean(run([
    { send: 'snapshot-full.json', mut: PICK + ' s.ownTeams = [2, 4];' },
    { text: { sel: '#hero', includes: ['Which team is yours?', 'manages 2 teams', 'Same Name', 'mgr_two', 'TD'], notRe: 'Team A|Team C|doesn\'t own' } },
    { eval: `document.querySelectorAll('#hero .onb-team').length`, want: 2 },
    { send: 'snapshot-full.json', mut: PICK },
    { eval: `document.querySelectorAll('#hero .onb-team').length`, want: 12 },
    { text: { sel: '#hero', includes: ["doesn't own a team", 'mgr_two'] } },
    { eval: `document.querySelectorAll('#hero .onb-mgr').length`, want: 2 }
  ]));
});

test('AL-03: a past season is said in the banner with the current season a click away, and its year is in the header', () => {
  expectClean(run([
    { send: 'snapshot-full.json', mut: 's.seasonAuto = false; s.seasonYear = 2024;' },
    { text: { sel: '#banner', includes: ["You're following the 2024 season of this league.", 'Follow the current season', 'Keep 2024'] } },
    { text: { sel: '#crumb', includes: ['2024 · Week 14'] } },
    { click: '#banner [data-fl="keepSeason"]' },
    { send: 'snapshot-full.json', mut: 's.seasonAuto = false; s.seasonYear = 2024;' },
    { eval: `document.getElementById('banner').textContent.includes('2024 season')`, want: false },
    { send: 'snapshot-full.json', mut: 's.seasonAuto = true;' },
    { text: { sel: '#crumb', includes: ['Week 14'], notRe: '20\\d\\d ·' } }
  ]));
});

test('AL-08: the Free agents tab says which positions of the league it does not list yet', () => {
  expectClean(run([
    { send: 'snapshot-full.json', mut: 's.fa.unlisted = ["defensive players", "punters"];' },
    { click: '#nFA' },
    { text: { sel: '#vFA', includes: ['defensive players, punters are not listed yet'] } }
  ]));
});
