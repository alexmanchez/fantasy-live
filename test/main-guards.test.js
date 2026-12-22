'use strict';
// main.js applies the guards of guards.js to what ESPN sends (SR-03, SR-09): a league member's team logo reaches the snapshot only when
// ESPN serves it, and ESPN's NFL team colours only as six hex digits. Built through the synthetic world (test/fixtures/world.js).
const test = require('node:test');
const assert = require('node:assert');
const { buildFull } = require('./fixtures/world');

test('team logos not served by ESPN and colours that are not hex never reach the snapshot', { timeout: 90000 }, async () => {
  const LOGOS = {
    1: 'https://i.imgur.com/abc.png',                                                                  // another host: would see every league mate's address
    2: 'file://attacker-host/share/x.png',                                                             // a UNC path on Windows
    3: 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/..%2f..%2fx',                  // a path trick on ESPN's host
    4: 'https://g.espncdn.com/lm-static/ffl/images/default_logos/4.svg',                               // ESPN's default logo: kept
    5: 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-444455556666'   // an uploaded logo: kept
  };
  const s = await buildFull(W => {
    for (const t of W.status.teams) if (LOGOS[t.id]) t.logo = LOGOS[t.id];
    const sb = W.scoreboard;
    W.scoreboard = () => { const d = sb(); const c = d.events[0].competitions[0].competitors; c[0].team.color = 'red;background:url(https://example.invalid/x)'; c[1].team.alternateColor = '#fff'; return d; };
  });
  const logo = id => s.teams.find(t => t.id === id).logo;
  assert.deepStrictEqual([1, 2, 3, 4, 5].map(logo), ['', '', '', LOGOS[4], LOGOS[5]]);
  assert.strictEqual(s.me.logo, '', 'my team (1) as the matchup shows it');
  assert.ok(!JSON.stringify(s).includes('imgur') && !JSON.stringify(s).includes('attacker-host') && !JSON.stringify(s).includes('%2f'));
  const g = s.games.find(x => x.id === '401990001');
  assert.strictEqual(g.home.color, '#444444', 'a colour that is not six hex digits falls back');
  assert.strictEqual(g.away.alt, '#888888');
  assert.strictEqual(g.away.color, '#0b2265', 'a hex colour is kept');
  assert.ok(!JSON.stringify(s).includes('example.invalid'));
});
