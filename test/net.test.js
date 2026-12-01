'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('../net');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const okRes = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const errRes = (status, ra) => ({ ok: false, status, headers: { get: k => (k === 'retry-after' ? ra : null) }, json: async () => ({}) });
const saved = { ...net.opts };
function setup(fetchImpl) {
  net.reset(); Object.assign(net.opts, saved, { baseBackoffMs: 40, maxBackoffMs: 160 });
  const calls = []; globalThis.fetch = (url, o) => { calls.push(url); return fetchImpl(url, o); };
  return calls;
}

test('concurrency cap per host: prio 0 uses cap - 1 (Kalshi 1, ESPN 3), prio 1 reaches the cap (2, 4)', async () => {
  let active = 0, peak = 0;
  setup(async () => { active++; peak = Math.max(peak, active); await sleep(20); active--; return okRes({}); });
  await Promise.all(Array.from({ length: 8 }, (_, i) => net.getJSON(`https://api.elections.kalshi.com/x/${i}`)));
  assert.strictEqual(peak, 1);
  peak = 0;
  await Promise.all(Array.from({ length: 10 }, (_, i) => net.getJSON(`https://site.api.espn.com/x/${i}`)));
  assert.strictEqual(peak, 3);
  peak = 0;
  await Promise.all(Array.from({ length: 10 }, (_, i) => net.getJSON(`https://site.api.espn.com/y/${i}`, {}, 1000, 1)));
  assert.strictEqual(peak, 4);
});

test('BR2-02: four slow prio-0 requests leave the reserved slot to a prio-1 request', async () => {
  const started = {};
  setup(async url => { started[url.split('/').pop()] = Date.now(); await sleep(url.includes('/slow') ? 300 : 5); return okRes({}); });
  const h = 'https://site.api.espn.com/';
  const slow = [1, 2, 3, 4].map(i => net.getJSON(h + 'slow' + i));
  await sleep(10);
  const t = Date.now();
  await net.getJSON(h + 'board', {}, 1000, 1);
  assert.ok(Date.now() - t < 100, 'the prio-1 request did not wait for the slow ones');
  await Promise.all(slow);
});

test('BR2-03: a 429 on a prio-0 request pauses only prio-0 traffic to that host', async () => {
  const calls = setup(async url => (url.includes('/prop') ? errRes(429) : okRes({ ok: 1 })));
  const h = 'https://api.elections.kalshi.com/';
  await assert.rejects(net.getJSON(h + 'prop1'), e => e.status === 429);
  await assert.rejects(net.getJSON(h + 'prop2'), e => e.backoff === true);
  assert.deepStrictEqual(await net.getJSON(h + 'games', {}, 1000, 1), { ok: 1 });
  assert.strictEqual(calls.length, 2, 'the second prop call never reached the network');
  assert.strictEqual(net.hostState()['api.elections.kalshi.com'].backoff, true);
});

test('BR2-03: a 429 on a prio >= 1 request pauses the whole host', async () => {
  setup(async url => (url.includes('/games') ? errRes(429) : okRes({ ok: 1 })));
  const h = 'https://api.elections.kalshi.com/';
  await assert.rejects(net.getJSON(h + 'games', {}, 1000, 1), e => e.status === 429);
  await assert.rejects(net.getJSON(h + 'prop'), e => e.backoff === true);
  await assert.rejects(net.getJSON(h + 'games2', {}, 1000, 1), e => e.backoff === true);
});

test('hosts do not block each other', async () => {
  setup(async url => { if (url.includes('kalshi')) await sleep(200); return okRes({ u: url }); });
  const slow = [1, 2, 3].map(i => net.getJSON(`https://api.elections.kalshi.com/${i}`));
  const t = Date.now();
  await net.getJSON('https://site.api.espn.com/fast');
  assert.ok(Date.now() - t < 100);
  await Promise.all(slow);
});

test('429 starts a cooldown: later requests fail fast without hitting the network', async () => {
  const calls = setup(async () => errRes(429));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/a'), e => e.status === 429);
  const n = calls.length;
  const t = Date.now();
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/b'), e => e.status === 429 && e.backoff === true);
  assert.ok(Date.now() - t < 20);
  assert.strictEqual(calls.length, n);
  const st = net.hostState()['api.elections.kalshi.com'];
  assert.strictEqual(st.backoff, true);
  assert.ok(st.cooldownMs > 0 && st.cooldownMs <= 40);
});

test('queued requests fail fast once the host enters cooldown', async () => {
  const calls = setup(async () => { await sleep(10); return errRes(503); });
  const rs = [1, 2, 3, 4].map(i => net.getJSON(`https://gamma-api.polymarket.com/${i}`).then(() => 'ok', e => e));
  const out = await Promise.all(rs);
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(out.map(e => e.status), [503, 429, 429, 429]);
  assert.ok(out[2].backoff && out[3].backoff);
});

test('backoff doubles up to the cap and resets after a success', async () => {
  let mode = 429;
  setup(async () => (mode === 429 ? errRes(429) : okRes({ ok: 1 })));
  const host = 'api.elections.kalshi.com', cd = () => net.hostState()[host].cooldownMs;
  await assert.rejects(net.getJSON(`https://${host}/1`));
  assert.ok(cd() <= 40 && cd() > 0);
  await sleep(50);
  await assert.rejects(net.getJSON(`https://${host}/2`));
  assert.ok(cd() > 40 && cd() <= 80);
  await sleep(90);
  mode = 200;
  assert.deepStrictEqual(await net.getJSON(`https://${host}/3`), { ok: 1 });
  assert.strictEqual(net.hostState()[host].backoff, false);
  mode = 429;
  await assert.rejects(net.getJSON(`https://${host}/4`));
  assert.ok(cd() <= 40, 'first failure after a success starts from the base delay again');
});

test('Retry-After is honoured', async () => {
  setup(async () => errRes(429, '2'));
  await assert.rejects(net.getJSON('https://lm-api-reads.fantasy.espn.com/a'));
  const st = net.hostState()['lm-api-reads.fantasy.espn.com'];
  assert.ok(st.cooldownMs > 1500 && st.cooldownMs <= 2000);
});

test('recovery: requests flow again after the cooldown', async () => {
  let n = 0;
  setup(async () => (n++ === 0 ? errRes(429) : okRes({ v: n })));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/r'));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/r2'), e => e.backoff);
  await sleep(60);
  assert.ok((await net.getJSON('https://api.elections.kalshi.com/r3')).v);
});

test('identical in-flight GETs are de-duplicated', async () => {
  const calls = setup(async () => { await sleep(20); return okRes({ x: 1 }); });
  const [a, b, c] = await Promise.all([net.getJSON('https://site.api.espn.com/d'), net.getJSON('https://site.api.espn.com/d'), net.getJSON('https://site.api.espn.com/d', { 'x-other': '1' })]);
  assert.deepStrictEqual([a, b, c], [{ x: 1 }, { x: 1 }, { x: 1 }]);
  assert.strictEqual(calls.length, 2, 'different headers are a different request');
  await net.getJSON('https://site.api.espn.com/d');
  assert.strictEqual(calls.length, 3, 'a finished request is not cached');
});

test('timeout rejects and frees the slot', async () => {
  const calls = setup(() => new Promise(() => {}));
  const t = Date.now();
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang', {}, 60), e => e.timeout === true && /timed out/.test(e.message));
  assert.ok(Date.now() - t < 500);
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang2', {}, 60));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang3', {}, 60));
  assert.strictEqual(calls.length, 3);
  assert.strictEqual(net.hostState()['api.elections.kalshi.com'].active, 0);
});

test('network failure and HTTP errors keep the status shape', async () => {
  setup(async url => { if (url.endsWith('/net')) throw new TypeError('fetch failed'); return errRes(404); });
  await assert.rejects(net.getJSON('https://site.api.espn.com/net'), e => e.net === true && e.status === undefined);
  await assert.rejects(net.getJSON('https://site.api.espn.com/nf'), e => e.status === 404 && !e.backoff);
});

test('higher priority jumps the queue', async () => {
  const order = [];
  setup(async url => { order.push(url.split('/').pop()); await sleep(15); return okRes({}); });
  const h = 'https://api.elections.kalshi.com/';
  await Promise.all([net.getJSON(h + 'a'), net.getJSON(h + 'b'), net.getJSON(h + 'low'), net.getJSON(h + 'high', {}, 1000, 1)]);
  assert.deepStrictEqual(order, ['a', 'high', 'b', 'low']);
});
