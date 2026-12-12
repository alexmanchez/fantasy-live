'use strict';
// RL-05: the test fixtures had drifted from what the app really sends (no envelope, no drives, no market projections...). snapshot-full.json
// is the snapshot main.js itself builds from the synthetic world in test/fixtures/world.js, so this test runs that build again and fails
// when buildSnapshot emits a key the fixture lacks (or stops emitting one it has): regenerate with `node test/fixtures/make-full.js`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { buildFull, keyPaths } = require('./fixtures/world');
const FIX = path.join(__dirname, 'fixtures', 'snapshot-full.json');

test('snapshot-full.json has the shape buildSnapshot emits today', { timeout: 90000 }, async () => {
  const fix = JSON.parse(fs.readFileSync(FIX, 'utf8')), built = await buildFull();
  const F = keyPaths(fix), B = keyPaths(built);
  const missing = [...B].filter(k => !F.has(k)), gone = [...F].filter(k => !B.has(k));
  assert.deepStrictEqual({ missing, gone }, { missing: [], gone: [] }, 'run node test/fixtures/make-full.js and review the diff of snapshot-full.json');
});

test('snapshot-full.json covers the parts of the real snapshot the old fixtures lacked, and holds no real names or secrets', () => {
  const s = JSON.parse(fs.readFileSync(FIX, 'utf8')), K = keyPaths(s);
  const want = ['auth', 'buildMs', 'bye', 'leagueId', 'needTeam', 'seasonYear', 'seasonAuto', 'seq', 'sources.espn.ok', 'sources.kalshi.backoff', 'stale', 'standingsOff', 'teams[].name', 'update.url',
    'games[].drive.plays[].t', 'games[].drives[].n', 'games[].klive.down', 'games[].kalshi.lines.total', 'games[].kalshi.home.p', 'games[].kalshi.home.src', 'games[].kalshi.home.wide',
    'games[].kalshi.home.chg', 'games[].kalshi.home.chgBase', 'games[].kalshi.home.volContracts', 'games[].kalshi.home.volUnit', 'games[].pm.fair.home.p', 'games[].pm.chg', 'games[].pm.chgBase',
    'games[].pm.spread.line', 'games[].pm.total.line', 'games[].sit.dist', 'games[].sit.down',
    'me.S[].mkt.det', 'me.S[].mkt.p10', 'me.S[].mkt.p90', 'me.S[].mkt.quality', 'me.S[].mkt.cov', 'me.S[].mkt.asOf', 'me.mktOf', 'me.mktAsOf', 'op.mktOf',
    'season.assumptions', 'season.bracket.byes', 'season.phase', 'season.roundLen', 'season.sdTeams', 'fa.rows[].up.d', 'fa.dst[].model.mean', 'faPlayer.model.ladder[].src', 'faPlayer.model.tiers[].espn', 'faPlayer.model.parts[].espn',
    'feed[].corr', 'feed[].playKey', 'feed[].unmatched', 'alerts[].lvl', 'alerts[].kind', 'propsById.#[].ladder[].src', 'propsById.#[].main.p', 'props.me[].id', 'hist[].wp'];
  assert.deepStrictEqual(want.filter(k => !K.has(k)), []);
  // fantasy teams are "Team A".."Team L" and the players are invented: the free-text fields hold nothing else
  const teamNames = new Set([...s.teams.map(t => t.name), ...s.standings.map(t => t.name)]);
  assert.ok([...teamNames].every(n => /^Team [A-L]$/.test(n)), [...teamNames].join(', '));
  assert.ok(!/espn_s2|SWID|\{F00D|world-s2|\/tmp\//i.test(JSON.stringify(s)), 'no cookie, account id or local path');
});
