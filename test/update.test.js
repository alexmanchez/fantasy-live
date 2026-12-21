'use strict';
// "New version available" (update.js): semver order, which release counts, and the request it makes (a stubbed getJSON / fetch).
const test = require('node:test');
const assert = require('node:assert');
const U = require('../update');
const net = require('../net');
const pkg = require('../package.json');

test('cmp: semver order, v prefix, pre-releases below their release', () => {
  assert.strictEqual(U.cmp('1.1.0', '1.0.0'), 1);
  assert.strictEqual(U.cmp('v1.0.9', '1.1.0'), -1);
  assert.strictEqual(U.cmp('1.10.0', '1.9.3'), 1, 'numbers, not strings');
  assert.strictEqual(U.cmp('v2.0.0', '2.0.0'), 0);
  assert.strictEqual(U.cmp('1.2.0-rc.1', '1.2.0'), -1);
  assert.strictEqual(U.cmp('1.2.0-rc.10', '1.2.0-rc.2'), 1);
  assert.strictEqual(U.cmp('1.2.0-alpha', '1.2.0-beta'), -1);
  assert.strictEqual(U.cmp('1.2.0+build.5', '1.2.0'), 0, 'build metadata is ignored');
  assert.strictEqual(U.cmp('latest', '1.0.0'), null);
  assert.strictEqual(U.cmp('1.0', '1.0.0'), null);
});

test('check: a newer release gives { v, url }; same, older, draft, pre-release or junk gives null', async () => {
  const rel = o => async () => ({ tag_name: 'v1.2.0', html_url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.2.0', draft: false, prerelease: false, ...o });
  assert.deepStrictEqual(await U.check(rel(), '1.1.0'), { v: '1.2.0', url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.2.0' });
  assert.strictEqual(await U.check(rel(), '1.2.0'), null);
  assert.strictEqual(await U.check(rel(), '1.3.0'), null);
  assert.strictEqual(await U.check(rel({ draft: true }), '1.1.0'), null);
  assert.strictEqual(await U.check(rel({ prerelease: true }), '1.1.0'), null);
  assert.strictEqual(await U.check(rel({ tag_name: 'nightly' }), '1.1.0'), null);
  assert.strictEqual(await U.check(async () => null, '1.1.0'), null);
  assert.strictEqual(await U.check(async () => [], '1.1.0'), null);
  // the link only ever points into this repository's releases
  assert.strictEqual((await U.check(rel({ html_url: 'https://evil.example/x' }), '1.1.0')).url, U.PAGE);
  assert.strictEqual((await U.check(rel({ html_url: 'https://github.com/someone/else/releases/tag/v9' }), '1.1.0')).url, U.PAGE);
  assert.strictEqual((await U.check(rel({ html_url: undefined }), '1.1.0')).url, U.PAGE);
  // SR-10: the path is compared after dot segments are resolved, so a release URL cannot climb out of this repository
  for (const u of ['https://github.com/alexmanchez/fantasy-live/releases/../../../attacker/repo/x', 'https://github.com/alexmanchez/fantasy-live/releases/%2e%2e/%2e%2e/%2e%2e/a/b', 'https://github.com/alexmanchez/fantasy-live/releases/..%2f..%2fx'])
    assert.strictEqual((await U.check(rel({ html_url: u }), '1.1.0')).url, U.PAGE, u);
});

test('check: a failed request rejects (the caller stays silent), and the request goes to the GitHub API through net.getJSON', async () => {
  await assert.rejects(U.check(async () => { throw Object.assign(new Error('x'), { status: 403 }); }, '1.1.0'));
  const seen = [], orig = globalThis.fetch;
  globalThis.fetch = async (url, o) => { seen.push({ url, h: o.headers }); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ tag_name: 'v9.0.0', html_url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v9.0.0' }) }; };
  try {
    net.reset();
    const r = await U.check(net.getJSON, pkg.version);
    assert.deepStrictEqual(r, { v: '9.0.0', url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v9.0.0' });
    assert.strictEqual(seen[0].url, 'https://api.github.com/repos/alexmanchez/fantasy-live/releases/latest');
    assert.ok(seen[0].h['User-Agent'], 'GitHub asks every API client for a User-Agent');
  } finally { globalThis.fetch = orig; net.reset(); }
});

test('package.json version is a semver at 1.1.0 or later, and package-lock.json agrees', () => {
  assert.ok(U.parse(pkg.version)); assert.ok(U.cmp(pkg.version, '1.1.0') >= 0);
  const lock = require('../package-lock.json');
  assert.strictEqual(lock.version, pkg.version); assert.strictEqual(lock.packages[''].version, pkg.version);
});
