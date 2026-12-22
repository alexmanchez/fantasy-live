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
  for (const u of ['https://disneyphish.com/', 'https://my.disneyfake.com/', 'https://notespn.com/', 'https://espn.com.evil.example/', 'https://evilgo.com/', 'https://espn.com@evil.example/', 'https://user:pw@espn.com/', 'https://user@espn.com/', 'http://espn.com/', 'https://espn.com:8443/', 'file:///etc/passwd', 'javascript:alert(1)', '', null, undefined, {}, 'https://' + 'a'.repeat(3000) + '.espn.com/'])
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

test('external links: a prop line\'s page on Kalshi or Polymarket passes only in the shape venuelink.js writes', () => {
  for (const u of ['https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne', 'https://kalshi.com/markets/kxnflrecyds/kxnflrecyds-26dec21kcne', 'https://polymarket.com/event/nfl-kc-ne-2026-12-21'])
    assert.strictEqual(G.okExternalUrl(u), true, u);
  for (const u of ['https://kalshi.com/', 'https://kalshi.com/markets/kxnfltd', 'https://kalshi.com/markets/kxnfltd/other-26dec21kcne', 'https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne/x',
    'https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne?ref=x', 'https://kalshi.com/account/kxnfltd/kxnfltd-26dec21kcne', 'https://www.kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne',
    'https://kalshi.com.evil.example/markets/kxnfltd/kxnfltd-26dec21kcne', 'http://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne', 'https://kalshi.com/markets/kxnfltd/kxnfltd-26dec21kcne%2f..%2fx',
    'https://polymarket.com/', 'https://polymarket.com/event/x', 'https://polymarket.com/event/nfl', 'https://polymarket.com/event/nfl-kc-ne-2026-12-21/x', 'https://polymarket.com/event/nfl-kc-ne-2026-12-21#x',
    'https://polymarket.com/profile/nfl-kc-ne', 'https://user@polymarket.com/event/nfl-kc-ne-2026-12-21', 'https://polymarket.com/event/NFL-kc-ne'])
    assert.strictEqual(G.okExternalUrl(u), false, u);
});

test('external links: on GitHub only this app\'s releases page and the pages under it (BR-09, SR-10)', () => {
  for (const u of ['https://github.com/alexmanchez/fantasy-live/releases', 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.3.0', 'https://github.com/alexmanchez/fantasy-live/releases/latest'])
    assert.strictEqual(G.okExternalUrl(u), true, u);
  for (const u of ['https://user:pass@github.com/alexmanchez/fantasy-live/releases', 'https://user@github.com/alexmanchez/fantasy-live/releases', 'https://example.com/', 'https://www.espn.com/nfl/game/_/gameId/1', 'https://kalshi.com/markets/kxnflgame',
    'https://polymarket.com/event/x', 'https://github.com/o/r/releases', 'https://github.com/other/repo/releases/download/x.exe', 'https://gist.github.com/alexmanchez/fantasy-live/releases',
    'https://github.com/alexmanchez/fantasy-live/releases/../../../attacker/repo/releases', 'https://github.com/alexmanchez/fantasy-live/releases/%2e%2e/%2e%2e/%2e%2e/attacker/x',
    'https://github.com/alexmanchez/fantasy-live/releases/..%2f..%2fx', 'https://github.com/alexmanchez/fantasy-live/releases\\..\\x', 'https://github.com/alexmanchez/fantasy-livex/releases',
    'https://github.com/alexmanchez/fantasy-live/releasesx', 'https://github.com.evil.example/alexmanchez/fantasy-live/releases', 'http://github.com/alexmanchez/fantasy-live/releases',
    'https://github.com:8443/alexmanchez/fantasy-live/releases', 'file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:1', 'https://', 'github.com', 42, null, ['https://github.com/alexmanchez/fantasy-live/releases']])
    assert.strictEqual(G.okExternalUrl(u), false, String(u));
  // the URL that is opened is the parsed one
  assert.strictEqual(G.releasePage('https://github.com/alexmanchez/fantasy-live/releases/tag/v1.3.0#x'), 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.3.0#x');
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
  assert.strictEqual(G.okTeamLogoUrl('https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-444455556666'), true);
  for (const u of ['http://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/a', 'https://mystique-api.fantasy.espn.com/apis/v1/other', 'https://mystique-api.fantasy.espn.com.evil.com/apis/v1/domains/lm/images/a',
    'https://g.espncdn.com/lm-static/ffl/images/default_logos/1.svg', 'https://x.mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/a', 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/../../x',
    // SR-12: the rest of the path is one image id; encoded dot segments and slashes do not pass
    'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/..%2f..%2fx', 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-444455556666/..%2fx',
    'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/%2e%2e/0a1b2c3d-1111-4222-8333-444455556666', 'https://user@mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-444455556666',
    'https://mystique-api.fantasy.espn.com/apis/v1/other/0a1b2c3d-1111-4222-8333-444455556666', null])
    assert.strictEqual(G.okTeamLogoUrl(u), false, String(u));
  assert.deepStrictEqual(G.LOGO_FILTER, ['https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/*']);
});

test('team logos: only ESPN\'s image CDN or an uploaded logo reaches <img src>, anything else is \'\' (SR-03, SR-12)', () => {
  for (const u of ['https://g.espncdn.com/lm-static/ffl/images/default_logos/7.svg', 'https://g.espncdn.com/lm-static/logo-packs/ffl/Pack-Artist/Logo_3.svg', 'https://a.espncdn.com/i/teamlogos/nfl/500/wsh.png',
    'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/0a1b2c3d-1111-4222-8333-444455556666'])
    assert.strictEqual(G.teamLogo(u), u, u);
  for (const u of ['https://i.imgur.com/abc.png', 'https://tracker.example/pixel.png?u=1', 'https://espncdn.com.evil.example/x.png', 'https://evilespncdn.com/x.png', 'http://g.espncdn.com/x.svg',
    'https://g.espncdn.com:8443/x.svg', 'https://user@g.espncdn.com/x.svg', 'https://g.espncdn.com/..%2f..%2fx.svg', 'https://g.espncdn.com/%2e%2e/x.svg',
    'file:///usr/share/pixmaps/x.png', 'file://localhost/etc/x.png', 'file://attacker-host/share/x.png', '\\\\attacker-host\\share\\x.png', 'data:image/svg+xml,<svg/>', 'javascript:alert(1)',
    'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/..%2f..%2fx', 'https://mystique-api.fantasy.espn.com/apis/v1/other', '', null, undefined, 42, {}])
    assert.strictEqual(G.teamLogo(u), '', String(u));
});

test('ESPN team colours: six hex digits only, else the fallback (SR-09)', () => {
  assert.strictEqual(G.hexColor('0b2265'), '#0b2265'); assert.strictEqual(G.hexColor('A71930', '#444444'), '#A71930');
  for (const c of ['red;background:url(https://example.invalid/x)', 'red', '#0b2265', '0b226', '0b22655', '0b2265;', 'zzzzzz', '', null, undefined, 123456, {}])
    assert.strictEqual(G.hexColor(c, '#444444'), '#444444', String(c));
  assert.strictEqual(G.hexColor('nope'), '');
});

test('ESPN cookies: espn.com or a sub-domain, never a look-alike (SR-08)', () => {
  for (const d of ['espn.com', '.espn.com', 'fantasy.espn.com', '.fantasy.espn.com', 'ESPN.com']) assert.strictEqual(G.espnCookieDomain(d), true, d);
  for (const d of ['xespn.com', '.xespn.com', 'notespn.com', 'espn.com.evil.example', 'espn.co', '', null, undefined, 5]) assert.strictEqual(G.espnCookieDomain(d), false, String(d));
});

test('IPC callers: only the main window\'s top frame showing the app page is answered (SR-11)', () => {
  const dir = path.resolve(__dirname, '..'), isAppPage = G.appPageGuard(dir), own = pathToFileURL(path.join(dir, 'index.html')).href;
  const wc = {}, win = { webContents: wc, isDestroyed: () => false };
  const ev = (o = {}) => ({ sender: wc, senderFrame: { url: own + '#x', parent: null }, ...o });
  assert.strictEqual(G.okIpcSender(ev(), win, isAppPage), true);
  assert.strictEqual(G.okIpcSender(ev({ sender: {} }), win, isAppPage), false, 'another window');
  assert.strictEqual(G.okIpcSender(ev({ senderFrame: { url: own, parent: {} } }), win, isAppPage), false, 'a sub-frame');
  assert.strictEqual(G.okIpcSender(ev({ senderFrame: { url: 'https://example.com/', parent: null } }), win, isAppPage), false, 'a navigated page');
  assert.strictEqual(G.okIpcSender(ev({ senderFrame: null }), win, isAppPage), false, 'a frame that is gone');
  assert.strictEqual(G.okIpcSender(ev(), { webContents: wc, isDestroyed: () => true }, isAppPage), false, 'a closed window');
  assert.strictEqual(G.okIpcSender(ev(), null, isAppPage), false);
  assert.strictEqual(G.okIpcSender(null, win, isAppPage), false);
  assert.strictEqual(G.okIpcSender(ev({ senderFrame: { get url() { throw new Error('gone'); }, parent: null } }), win, isAppPage), false, 'a frame that throws');
});
