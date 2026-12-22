'use strict';
// The league box (src/renderer/leagueid.js): a league number or a pasted ESPN league link (CO-04). ES module, loaded with import().
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'leagueid.js')).href);
const DEC = new Date(2026, 11, 12), MAR = new Date(2027, 2, 1);

test('parseLeague: digits, a pasted league link with or without a season, and what it refuses', async () => {
  const { parseLeague, nflSeason } = await load();
  assert.deepStrictEqual(parseLeague(' 123456 ', DEC), { leagueId: 123456 });
  assert.deepStrictEqual(parseLeague('https://fantasy.espn.com/football/league?leagueId=987654', DEC), { leagueId: 987654 });
  assert.deepStrictEqual(parseLeague('https://fantasy.espn.com/football/league/standings?leagueId=987654&seasonId=2025', DEC), { leagueId: 987654, season: 2025 });
  assert.deepStrictEqual(parseLeague('fantasy.espn.com/football/team?seasonId=2024&leagueId=55&teamId=3', DEC), { leagueId: 55, season: 2024 }, 'any order, no scheme');
  assert.deepStrictEqual(parseLeague('https://fantasy.espn.com/football/league?leagueId=987654&seasonId=2027', DEC), { leagueId: 987654 }, 'a season that has not started is ignored');
  assert.deepStrictEqual(parseLeague('https://fantasy.espn.com/football/league?LEAGUEID=42', DEC), { leagueId: 42 });
  for (const bad of ['', '   ', '0', '-5', '12.5', 'abc', 'https://fantasy.espn.com/football/players/add', 'https://example.com/?x=1', '1'.repeat(13)]) assert.ok(parseLeague(bad, DEC).err, bad);
  assert.match(parseLeague('https://fantasy.espn.com/football/players/add', DEC).err, /no league in it/);
  assert.strictEqual(nflSeason(DEC), 2026); assert.strictEqual(nflSeason(MAR), 2026, 'January to May is still last season'); assert.strictEqual(nflSeason(new Date(2027, 5, 1)), 2027);
});

test('AL-05 / RG-10: a basketball, baseball, hockey or women\'s basketball league link is named as such, not taken as football', async () => {
  const { parseLeague } = await load();
  for (const [u, sport] of [['https://fantasy.espn.com/basketball/league?leagueId=999888', 'basketball'], ['https://fantasy.espn.com/baseball/team?leagueId=999888&teamId=2', 'baseball'],
    ['fantasy.espn.com/hockey/league?leagueId=999888&seasonId=2026', 'hockey'], ['https://fantasy.espn.com/womens-basketball/league?leagueId=999888', "women's basketball"],
    ['https://www.espn.com/fantasy/basketball/league?leagueId=999888', 'basketball']]) {
    const r = parseLeague(u, DEC);
    assert.strictEqual(r.leagueId, undefined, u); assert.match(r.err, new RegExp(`ESPN ${sport} league\\. Fantasy Live follows football leagues`), u);
  }
  assert.deepStrictEqual(parseLeague('https://fantasy.espn.com/football/league?leagueId=999888', DEC), { leagueId: 999888 }, 'football is accepted');
  assert.deepStrictEqual(parseLeague('https://www.espn.com/fantasy/football/league?leagueId=999888', DEC), { leagueId: 999888 });
});
