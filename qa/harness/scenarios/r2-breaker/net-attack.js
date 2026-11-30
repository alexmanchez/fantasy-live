// node qa/harness/scenarios/r2-breaker/net-attack.js   (plain node, stubbed fetch, no network)
const net = require('../../../../net');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const okRes = b => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => b });
const errRes = (s, ra) => ({ ok: false, status: s, headers: { get: k => (k === 'retry-after' ? ra : null) }, json: async () => ({}) });
const unh = []; process.on('unhandledRejection', e => unh.push(String(e && e.message)));
const out = (...a) => console.log(...a);
const saved = { ...net.opts };
function setup(f) { net.reset(); Object.assign(net.opts, saved); const calls = []; globalThis.fetch = (u, o) => { calls.push({ u, t: Date.now() }); return f(u, o); }; return calls; }
(async () => {
  // N1 priority inversion: four slow prio-0 box-score calls hold every ESPN slot, then the prio-1 scoreboard waits
  setup(async (u, o) => { if (/summary/.test(u)) { await sleep(1500); return okRes({}); } return okRes({ events: [] }); });
  for (let i = 0; i < 4; i++) net.getJSON('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=' + i, {}, 12000, 0);
  let t = Date.now(); await net.getJSON('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard', {}, 12000, 1);
  out('N1 scoreboard (prio1) waited behind 4 running prio0 summaries:', Date.now() - t, 'ms (summary latency 1500)');

  // N2 429 on a low-value prop call puts the whole Kalshi host in backoff, including the game-list call (prio 1)
  let c = setup(async u => /EVENTS_PROP/.test(u) ? errRes(429, null) : okRes({ events: [1] }));
  await net.getJSON('https://api.elections.kalshi.com/trade-api/v2/events/KXNFLTD-X?EVENTS_PROP', {}, 5000, 0).catch(e => out('N2 prop err', e.status, e.retryInMs));
  await net.getJSON('https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXNFLGAME', {}, 5000, 1).then(() => out('N2 game list OK'), e => out('N2 game list (prio 1) rejected without any request, backoff=', e.backoff, 'retryInMs=', e.retryInMs, 'fetch calls=', c.length));

  // N3 Retry-After of hours / 0 / negative / junk
  for (const ra of ['7200', '0', '-5', 'abc', 'Wed, 21 Oct 2099 07:28:00 GMT', '1e12']) {
    setup(async () => errRes(429, ra));
    await net.getJSON('https://gamma-api.polymarket.com/x').catch(() => {});
    const h = net.hostState()['gamma-api.polymarket.com'];
    out('N3 Retry-After', JSON.stringify(ra), '-> cooldownMs', h.cooldownMs, 'backoff', h.backoff);
  }
  // N3b Retry-After 0: hammer?
  c = setup(async () => errRes(429, '0'));
  for (let i = 0; i < 6; i++) await net.getJSON('https://gamma-api.polymarket.com/y' + i).catch(() => {});
  out('N3b Retry-After: 0, six sequential calls reached the network', c.length, 'times (no cooldown at all)');

  // N4 host stuck: cooldown never exceeds max
  setup(async () => errRes(503, null)); net.opts.baseBackoffMs = 30; net.opts.maxBackoffMs = 120;
  for (let i = 0; i < 8; i++) { await net.getJSON('https://x.example.com/a').catch(() => {}); await sleep(150); }
  out('N4 503 loop, cooldown after 8 failures:', net.hostState()['x.example.com'].cooldownMs, '(max 120 expected)');
  Object.assign(net.opts, saved);

  // N5 de-dup of a request that hangs; second caller with a short timeout shares the first's long one
  c = setup(() => new Promise(() => {}));
  const t0 = Date.now();
  const a = net.getJSON('https://x.example.com/h', {}, 600).catch(e => ['A', e.message, Date.now() - t0]);
  const b = net.getJSON('https://x.example.com/h', {}, 100).catch(e => ['B', e.message, Date.now() - t0]);
  out('N5 same url, timeouts 600 and 100:', JSON.stringify(await Promise.all([a, b])), 'fetch calls', c.length);
  const t1 = Date.now(); await net.getJSON('https://x.example.com/h', {}, 100).catch(() => {}); out('N5 retry after timeout took', Date.now() - t1, 'ms, fetch calls', c.length);

  // N6 queue growth when a host is slow: unbounded, and queue wait is not covered by the timeout
  c = setup(async () => { await sleep(300); return okRes({}); });
  const ps = []; for (let i = 0; i < 400; i++) ps.push(net.getJSON('https://api.elections.kalshi.com/p/' + i, {}, 100).catch(e => e.message));
  await sleep(50); const hs = net.hostState()['api.elections.kalshi.com'];
  out('N6 400 distinct requests, host answers in 300 ms, timeout 100 ms: active', hs.active, 'queued', hs.queued);
  const r = await Promise.all(ps); const tmo = r.filter(x => /timed out/.test(x)).length;
  out('N6 results: timed out', tmo, 'of', r.length, ' fetch calls reaching network', c.length);

  // N7 hang in body
  setup(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: () => new Promise(() => {}) }));
  const t7 = Date.now(); await net.getJSON('https://x.example.com/body', {}, 200).catch(e => out('N7 hung body ->', e.message, Date.now() - t7, 'ms'));
  // N8 stub ignores abort and rejects late
  setup(async (u, o) => { await sleep(400); throw new Error('late'); });
  await net.getJSON('https://x.example.com/late', {}, 100).catch(e => out('N8', e.message)); await sleep(500);
  // N9 HTML 200
  setup(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => { throw new SyntaxError('Unexpected token <'); } }));
  await net.getJSON('https://x.example.com/html').catch(e => out('N9 HTML 200 ->', e.message, 'status', e.status, 'net', e.net));
  // N10 shared object between de-duped callers
  setup(async () => okRes({ n: 1 }));
  const [p, q] = await Promise.all([net.getJSON('https://x.example.com/s'), net.getJSON('https://x.example.com/s')]);
  p.n = 99; out('N10 de-duped callers share one object (mutation visible to the other):', q.n === 99);
  // N11 dedup keeps the first caller's priority
  setup(async () => { await sleep(100); return okRes({}); });
  for (let i = 0; i < 2; i++) net.getJSON('https://api.elections.kalshi.com/fill' + i, {}, 5000, 0);
  const order = [];
  const lo = net.getJSON('https://api.elections.kalshi.com/shared', {}, 5000, 0).then(() => order.push('lo-first-caller'));
  const other = net.getJSON('https://api.elections.kalshi.com/other', {}, 5000, 0).then(() => order.push('other-prio0'));
  const hi = net.getJSON('https://api.elections.kalshi.com/shared', {}, 5000, 1).then(() => order.push('hi-second-caller'));
  await Promise.all([lo, hi, other]); out('N11 completion order', order.join(','));
  // N12 bad URL
  setup(async () => okRes({}));
  let sync = false; try { net.getJSON('not a url').catch(() => {}); } catch (e) { sync = true; }
  out('N12 getJSON(bad url) throws synchronously (callers using .catch miss it):', sync);
  await net.getJSON('https://x.example.com/z').then(() => out('N12 normal still fine'));
  await sleep(300);
  out('unhandledRejections:', unh.length, unh.slice(0, 3));
})();
