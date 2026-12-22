'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('../net');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const okRes = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
const errRes = (status, ra) => ({ ok: false, status, headers: { get: k => (k === 'retry-after' ? ra : null) }, json: async () => ({}) });
const saved = { ...net.opts };
function setup(fetchImpl) {
  net.reset(); Object.assign(net.opts, saved, { baseBackoffMs: 40, maxBackoffMs: 160, retryMinMs: 5, retryMaxMs: 15 });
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
  // ordering, not wall-clock time (a loaded CI runner can be slow): the prio-1 request ends while every slow one is still running
  let slowDone = 0; for (const p of slow) p.then(() => slowDone++);
  await net.getJSON(h + 'board', {}, 1000, 1);
  assert.strictEqual(slowDone, 0, 'the prio-1 request did not wait for the slow ones');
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
  let slowDone = 0; for (const p of slow) p.then(() => slowDone++);
  await net.getJSON('https://site.api.espn.com/fast');
  assert.strictEqual(slowDone, 0, 'the other host did not wait for the slow one');
  await Promise.all(slow);
});

test('429 starts a cooldown: later requests fail fast without hitting the network', async () => {
  const calls = setup(async () => errRes(429));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/a'), e => e.status === 429);
  const n = calls.length;
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/b'), e => e.status === 429 && e.backoff === true);
  assert.strictEqual(calls.length, n, 'failed without a request (that is what "fast" means here: no wall-clock bound)');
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
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang', {}, 60), e => e.timeout === true && /timed out/.test(e.message) && e.code === 'ETIMEDOUT' && e.tries === 2 && e.ms >= 50);
  assert.ok(Date.now() - t < 5000, 'ends by its timeouts (the stub never answers); generous for a loaded runner');
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang2', {}, 60));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/hang3', {}, 60));
  assert.strictEqual(calls.length, 5, 'the first two timed-out requests were retried once; by the third the host is known to be down');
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

// ---------- RL-02 / RL-04 / BR2-04: one quick retry, cause codes, Retry-After: 0 ----------
const netErr = code => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('socket'), { code }) });

test('RL-02: a connection failure is retried once after a short pause, and the retry rescues the call', async () => {
  let n = 0;
  const calls = setup(async () => { if (n++ === 0) throw netErr('ECONNRESET'); return okRes({ v: 1 }); });
  const t = Date.now();
  assert.deepStrictEqual(await net.getJSON('https://site.api.espn.com/s'), { v: 1 });
  assert.strictEqual(calls.length, 2);
  assert.ok(Date.now() - t < 2000, 'the retry is quick (well under a backoff of several seconds)');
  const st = net.hostState()['site.api.espn.com'];
  assert.strictEqual(st.fails, 0); assert.ok(st.lastOk); assert.strictEqual(st.lastErr, null, 'a rescued call is not a failure');
  assert.deepStrictEqual(Object.keys(net.takeStats()), ['site.api.espn.com']);
});

test('RL-02: one retry only; the error keeps the cause code, the tries and the elapsed time (RL-04)', async () => {
  const calls = setup(async () => { throw netErr('ENOTFOUND'); });
  await assert.rejects(net.getJSON('https://site.api.espn.com/s'), e => e.net === true && e.code === 'ENOTFOUND' && e.tries === 2 && typeof e.ms === 'number' && /could not be reached/.test(e.message));
  assert.strictEqual(calls.length, 2);
  const st = net.hostState()['site.api.espn.com'];
  assert.strictEqual(st.lastErr.code, 'ENOTFOUND'); assert.strictEqual(st.fails, 1); assert.ok(st.failSince > 0);
  const n = net.takeStats()['site.api.espn.com'];
  assert.deepStrictEqual([n.ok, n.fail, n.retried], [0, 1, 1]);
  assert.deepStrictEqual(net.takeStats(), {}, 'counters restart after each read');
});

test('RL-02: a host that keeps failing is not retried any more (an outage costs no extra time); a success re-arms the retry', async () => {
  let down = true;
  const calls = setup(async () => { if (down) throw netErr('UND_ERR_CONNECT_TIMEOUT'); return okRes({}); });
  const h = 'https://site.api.espn.com/o';
  await assert.rejects(net.getJSON(h + 1)); await assert.rejects(net.getJSON(h + 2));
  assert.strictEqual(calls.length, 4, 'the first two failed calls were each retried');
  await assert.rejects(net.getJSON(h + 3), e => e.tries === 1); await assert.rejects(net.getJSON(h + 4), e => e.tries === 1);
  assert.strictEqual(calls.length, 6, 'then one attempt per call');
  down = false; await net.getJSON(h + 5); down = true;
  await assert.rejects(net.getJSON(h + 6), e => e.tries === 2);
});

test('RL-02: { retry: false } makes a single attempt; an HTTP error is never retried', async () => {
  let calls = setup(async () => { throw netErr('ECONNREFUSED'); });
  await assert.rejects(net.getJSON('https://external-api.kalshi.com/s', {}, 1000, 1, { retry: false }), e => e.code === 'ECONNREFUSED' && e.tries === 1);
  assert.strictEqual(calls.length, 1);
  for (const st of [403, 404, 500]) {
    calls = setup(async () => errRes(st));
    await assert.rejects(net.getJSON('https://site.api.espn.com/h' + st), e => e.status === st);
    assert.strictEqual(calls.length, 1, st + ' is an answer, not a connection failure');
  }
});

test('RL-02: no retry into a cooldown that started meanwhile', async () => {
  const h = 'https://api.elections.kalshi.com/';
  const calls = setup(async url => { if (url.includes('/games')) return errRes(429); await sleep(30); throw netErr('ECONNRESET'); });
  const slow = net.getJSON(h + 'low').catch(e => e);
  await sleep(5);
  await assert.rejects(net.getJSON(h + 'games', {}, 1000, 1), e => e.status === 429);
  const e = await slow;
  assert.strictEqual(e.tries, 1); assert.strictEqual(calls.length, 2);
});

test('RL-04: a 200 whose body is not JSON says "unreadable data" and is not retried', async () => {
  const calls = setup(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse('<html>') }));
  await assert.rejects(net.getJSON('https://site.api.espn.com/html'), e => e.unreadable === true && e.code === 'EBADJSON' && /unreadable data/.test(e.message) && !e.net);
  assert.strictEqual(calls.length, 1);
});

test('BR2-04: Retry-After: 0 still cools down (the usual backoff applies)', async () => {
  const calls = setup(async () => errRes(429, '0'));
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/z'), e => e.status === 429 && e.retryInMs === 40);
  assert.ok(net.hostState()['api.elections.kalshi.com'].cooldownMs > 0);
  await assert.rejects(net.getJSON('https://api.elections.kalshi.com/z2'), e => e.backoff === true);
  assert.strictEqual(calls.length, 1);
});

test('RL-08: a fractional priority runs ahead of prio 0 but stays in the low lane', async () => {
  const order = [];
  setup(async url => { order.push(url.split('/').pop()); await sleep(10); return okRes({}); });
  const h = 'https://api.elections.kalshi.com/';
  await Promise.all([net.getJSON(h + 'a'), net.getJSON(h + 'b'), net.getJSON(h + 'c'), net.getJSON(h + 'live', {}, 1000, 0.5)]);
  assert.deepStrictEqual(order, ['a', 'live', 'b', 'c']);
});

// ---------- round 3 RL-02: an HTTP answer proves the host is up ----------
test('round 3 RL-02: two 404s on a host leave the quick retry armed: a reset of the next call is still rescued', async () => {
  let n = 0;
  const calls = setup(async url => { if (url.includes('/prop')) return errRes(404); if (n++ === 0) throw netErr('ECONNRESET'); return okRes({ events: [] }); });
  const h = 'https://api.elections.kalshi.com/trade-api/v2/';
  for (const i of [1, 2, 3]) await assert.rejects(net.getJSON(h + 'events/prop' + i), e => e.status === 404 && e.tries === 1);
  assert.deepStrictEqual(await net.getJSON(h + 'events?list'), { events: [] });
  assert.strictEqual(calls.length, 5, 'three 404s (never retried) + the reset + its retry');
  const st = net.hostState()['api.elections.kalshi.com'];
  assert.strictEqual(st.fails, 0); assert.strictEqual(st.lastErr, null, 'a 404 is not recorded as a failure of the host');
  const x = net.takeStats()['api.elections.kalshi.com'];
  assert.deepStrictEqual([x.ok, x.fail, x.retried, x.h4xx], [1, 0, 1, 3]);
});

test('round 3 RL-02: 400, 401, 403 and 404 are answers (h4xx); 429, 500, 503, timeouts and unreadable bodies are host failures', async () => {
  for (const st of [400, 401, 403, 404]) {
    setup(async () => errRes(st));
    await assert.rejects(net.getJSON('https://site.api.espn.com/a' + st), e => e.status === st);
    const x = net.takeStats()['site.api.espn.com'];
    assert.deepStrictEqual([x.fail, x.h4xx, net.hostState()['site.api.espn.com'].fails], [0, 1, 0], String(st));
  }
  for (const st of [429, 500, 503]) {
    setup(async () => errRes(st));
    await assert.rejects(net.getJSON('https://site.api.espn.com/b' + st), e => e.status === st);
    const x = net.takeStats()['site.api.espn.com'];
    assert.deepStrictEqual([x.fail, x.h4xx, net.hostState()['site.api.espn.com'].fails], [1, 0, 1], String(st));
  }
  setup(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse('<html>') }));
  await assert.rejects(net.getJSON('https://site.api.espn.com/html'));
  assert.strictEqual(net.hostState()['site.api.espn.com'].fails, 1, 'an unreadable body is a failure of the host');
});

test('round 3 RL-02: a 404 between two connection failures re-arms the retry (the host answered)', async () => {
  let mode = 'down';
  const calls = setup(async () => { if (mode === '404') return errRes(404); throw netErr('ECONNRESET'); });
  const h = 'https://site.api.espn.com/r';
  await assert.rejects(net.getJSON(h + 1)); await assert.rejects(net.getJSON(h + 2));
  await assert.rejects(net.getJSON(h + 3), e => e.tries === 1, 'two failed calls in a row: no more retries');
  mode = '404'; await assert.rejects(net.getJSON(h + 4), e => e.status === 404);
  mode = 'down'; const before = calls.length;
  await assert.rejects(net.getJSON(h + 5), e => e.tries === 2 && e.code === 'ECONNRESET');
  assert.strictEqual(calls.length - before, 2);
});

test('TQ-11 N1 / N6: the 429 backoff stops at its cap; the retry pause stays within retryMinMs..retryMaxMs', async () => {
  setup(async () => errRes(429));
  Object.assign(net.opts, { baseBackoffMs: 5, maxBackoffMs: 40 });
  const host = 'api.elections.kalshi.com';
  let last = 0;
  for (let i = 0; i < 8; i++) {
    await assert.rejects(net.getJSON(`https://${host}/c${i}`), e => { last = e.retryInMs; return e.status === 429; });
    await sleep(last + 5);
  }
  assert.strictEqual(last, 40, 'after 8 consecutive 429s the cooldown is the cap, no more');
  let n = 0, t1 = 0, t2 = 0;
  setup(async () => { if (n++ === 0) { t1 = Date.now(); throw netErr('ECONNRESET'); } t2 = Date.now(); return okRes({}); });
  Object.assign(net.opts, { retryMinMs: 60, retryMaxMs: 120 });
  await net.getJSON('https://site.api.espn.com/p');
  assert.ok(t2 - t1 >= 55 && t2 - t1 < 400, `pause ${t2 - t1} ms`);
});

test('o.text: the body comes back as text (a CSV file), through the same queue; the JSON request for the same URL is a separate call', async () => {
  const calls = setup(async (_u, o) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ a: 1 }), text: async () => `accept=${o.headers.Accept}\nx,y\n1,2\n` }));
  const [t, j] = await Promise.all([net.getJSON('https://github.com/f.csv', { Accept: 'text/csv' }, 1000, 0, { text: true }), net.getJSON('https://github.com/f.csv', { Accept: 'text/csv' })]);
  assert.strictEqual(t, 'accept=text/csv\nx,y\n1,2\n');
  assert.deepStrictEqual(j, { a: 1 });
  assert.strictEqual(calls.length, 2);
});
