'use strict';
// The main process's input guards (guards.js): sign-in hosts, the app page, external links, ids from the renderer.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const G = require('../guards');

test('sign-in window: ESPN and Disney account hosts only, with a dot boundary (BR-07)', () => {
  for (const u of ['https://fantasy.espn.com/football/league?leagueId=1', 'https://espn.com/', 'https://www.espn.com/login', 'https://registerdisney.go.com/x', 'https://cdn.registerdisney.go.com/v4/', 'https://www.disney.com/', 'https://www.disneyplus.com/login'])
    assert.strictEqual(G.okLoginUrl(u), true, u);
  for (const u of ['https://disneyphish.com/', 'https://my.disneyfake.com/', 'https://notespn.com/', 'https://espn.com.evil.example/', 'https://evilgo.com/', 'https://espn.com@evil.example/', 'https://user:pw@espn.com/', 'http://espn.com/', 'https://espn.com:8443/', 'file:///etc/passwd', 'javascript:alert(1)', '', null, undefined, {}, 'https://' + 'a'.repeat(3000) + '.espn.com/'])
    assert.strictEqual(G.okLoginUrl(u), false, String(u).slice(0, 60));
});

test('main window: only this app\'s own index.html is the app page (BR-03)', () => {
  const dir = path.resolve(__dirname, '..'), isAppPage = G.appPageGuard(dir), own = pathToFileURL(path.join(dir, 'index.html')).href;
  assert.ok(isAppPage(own)); assert.ok(isAppPage(own + '#tab')); assert.ok(isAppPage(own + '?x=1#y'));
  for (const u of ['file://attacker-host/share/index.html', 'file:///tmp/Downloads/x/index.html', pathToFileURL(path.join(dir, 'qa', 'index.html')).href, own.replace('index.html', 'other.html'), own + '/../../index.html',
    'file://remote' + own.slice('file://'.length), 'https://example.com/index.html', 'about:blank', '', null])
    assert.strictEqual(isAppPage(u), false, String(u));
  // a folder with characters that are escaped in a URL (the default Windows install path has a space)
  const odd = path.join(dir, 'Fantasy Live #1'), g2 = G.appPageGuard(odd);
  assert.ok(g2(pathToFileURL(path.join(odd, 'index.html')).href)); assert.ok(!g2(own));
});

test('external links: https, no credentials, only the listed sites (BR-09)', () => {
  for (const u of ['https://www.espn.com/nfl/game/_/gameId/1', 'https://fantasy.espn.com/football/team?leagueId=1', 'https://kalshi.com/markets/kxnflgame', 'https://polymarket.com/event/x', 'https://github.com/o/r/releases'])
    assert.strictEqual(G.okExternalUrl(u), true, u);
  for (const u of ['https://user:pass@espn.com/', 'https://example.com/', 'https://espn.com.example.com/', 'https://fakekalshi.com/', 'http://espn.com/', 'file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:1', 'https://', 'espn.com', 42, null, ['https://espn.com/']])
    assert.strictEqual(G.okExternalUrl(u), false, String(u));
});

test('ids from the renderer: Kalshi tickers and positive integers only (BR-09)', () => {
  for (const t of ['KXNFLGAME-26DEC13DALWAS-DAL', 'KXNFLRECYDS-26DEC13DALWAS-DALCLAMB88-70', 'KXNFLTOTAL-26DEC13DALWAS-45.5', 'KXNFLFFPTS-26DEC13DALWAS-X1-B12.5'])
    assert.strictEqual(G.okTicker(t), true, t);
  for (const t of ['../../../portfolio/balance?x=', 'KXNFLGAME', 'KXNFLGAME-', 'KXNFLGAME-A/B', 'KXNFLGAME-A?x=1', 'KXNFLGAME-A#b', 'KXNFLGAME-..', 'KX-..-..', 'kxnflgame-a', 'KXNFLGAME-A%2F', 'KXNFLGAME-A B', '__proto__', 'KX' + 'A'.repeat(200) + '-A', 'KXA-' + 'A'.repeat(200), '', null, 5, {}])
    assert.strictEqual(G.okTicker(t), false, String(t).slice(0, 40));
  assert.strictEqual(G.posInt(4241389), 4241389); assert.strictEqual(G.posInt('4241389'), 4241389);
  for (const v of [0, -1, 1.5, 1e21, NaN, Infinity, '1e3', '12/..', ' 12', '', null, undefined, {}, [7], true]) assert.strictEqual(G.posInt(v), null, String(v));
  assert.strictEqual(G.intId(-16006), -16006); assert.strictEqual(G.intId('-16006'), -16006); assert.strictEqual(G.intId(15), 15);
  for (const v of [0, 1.5, 1e21, '5?x=1', '--5', '', null, {}]) assert.strictEqual(G.intId(v), null, String(v));
  assert.strictEqual(G.okKey('401772940'), '401772940'); assert.strictEqual(G.okKey(401772940), '401772940');
  for (const v of ['../x', 'a/b', 'a?b', '', 'x'.repeat(41), null, {}, 1.5]) assert.strictEqual(G.okKey(v), null, String(v));
  assert.strictEqual(G.okKey('__proto__'), '__proto__');   // a plain key; the handlers look it up with Object.hasOwn
});

test('team logo requests: only ESPN\'s uploaded-logo path on its own host gets the sign-in cookies', () => {
  assert.strictEqual(G.okTeamLogoUrl('https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/458bd200-e2c2-11f1-91e8-411430c1277e'), true);
  for (const u of ['http://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/a', 'https://mystique-api.fantasy.espn.com/apis/v1/other', 'https://mystique-api.fantasy.espn.com.evil.com/apis/v1/domains/lm/images/a',
    'https://g.espncdn.com/lm-static/ffl/images/default_logos/1.svg', 'https://x.mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/a', 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/../../x', null])
    assert.strictEqual(G.okTeamLogoUrl(u), false, String(u));
  assert.deepStrictEqual(G.LOGO_FILTER, ['https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/*']);
});
