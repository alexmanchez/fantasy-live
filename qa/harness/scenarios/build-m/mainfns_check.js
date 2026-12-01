// node qa/harness/scenarios/build-m/mainfns_check.js
// Exercises the network-facing market functions of main.js offline: getJSON is mocked, electron is stubbed.
const assert = require('assert');
const T = require('./loadmain.js');
const urls = [];
let handler = () => { throw Object.assign(new Error('nope'), { status: 404 }); };
globalThis.__getJSON = async (url) => { urls.push(url); return handler(url); };
(async () => {
  // pmFor: Kalshi team codes first, Eastern day then UTC day, null when nothing matches
  const g = { id: 'g1', state: 'pre', date: '2026-12-01T01:15:00Z', away: { ab: 'JAX', name: 'Jaguars', loc: 'Jacksonville' }, home: { ab: 'WSH', name: 'Commanders', loc: 'Washington' } };
  const v0 = await T.pmFor(g);
  console.log('pmFor miss -> null:', v0 === null, '| urls:', urls.map(u => u.split('slug=')[1]).join(', '));
  assert.strictEqual(v0, null);
  assert.strictEqual(urls[0].split('slug=')[1], 'nfl-jac-was-2026-11-30');   // mapped code, Eastern day first
  assert.ok(urls.some(u => u.endsWith('nfl-jac-was-2026-12-01')) && urls.some(u => u.endsWith('nfl-jax-wsh-2026-12-01')));
  urls.length = 0; T.pmCache.g1 = undefined;
  handler = url => (/nfl-jac-was-2026-12-01$/.test(url) ? [{ slug: 'x', markets: [{ sportsMarketType: 'moneyline', outcomes: '["Commanders","Jaguars"]', outcomePrices: '["0.6","0.4"]', bestBid: 0.59, bestAsk: 0.61, volumeNum: 5, clobTokenIds: '["h","a"]' }] }] : []);
  const v1 = await T.pmFor(g);
  console.log('pmFor hit on the UTC-day slug: away', v1.away, 'home', v1.home, '| tokens', v1.tokAway, v1.tokHome);
  assert.strictEqual(v1.home, 0.6); assert.strictEqual(v1.away, 0.4); assert.strictEqual(v1.tokAway, 'a');
  // props: raw rows keep the real last trade (null when none) and a contract volume
  handler = () => ({ event: { markets: [{ ticker: 'KXNFLTD-26NOV30CARTB-TBEEGBUKA2-1', yes_sub_title: 'Emeka Egbuka: 1+', floor_strike: 0.5, yes_bid_dollars: '0.30', yes_ask_dollars: '0.34', last_price_dollars: '0.00', previous_price_dollars: '0.31', status: 'active', volume_fp: '12.5' }] } });
  const rows = await T.propsForGame('26NOV30CARTB', 0);
  const r = rows.find(x => x.ser === 'KXNFLTD');
  console.log('propsForGame row:', JSON.stringify({ seg: r.seg, last: r.last, prev: r.prev, vol: r.vol }));
  assert.strictEqual(r.last, null); assert.strictEqual(r.seg, 'TBEEGBUKA2');
  const it = T.pickProps(rows, { full: 'Emeka Egbuka', pos: 'WR', g: { ab: 'TB', state: 'PRE' } });
  console.log('pickProps from that row: p', it[0].ladder[0].p, it[0].ladder[0].src, 'chg', it[0].ladder[0].chg, it[0].ladder[0].chgBase);
  assert.ok(Math.abs(it[0].ladder[0].p - 0.32) < 1e-9);
  // candles: mid of bid/ask close, baseline on the first point
  handler = () => ({ candlesticks: [1, 2, 3, 4].map(i => ({ end_period_ts: 1000 + i * 60, price: { close_dollars: '0.5' }, yes_bid: { close_dollars: '0.40' }, yes_ask: { close_dollars: '0.44' }, volume_fp: '1' })).concat([{ end_period_ts: 9999, price: {}, yes_bid: {}, yes_ask: {} }]) });
  const c = await T.marketCandles('KXNFLTD-X-Y');
  console.log('marketCandles:', c.length, 'points; first', JSON.stringify(c[0]));
  assert.strictEqual(c.length, 4); assert.strictEqual(c[0][7].kind, 'first'); assert.ok(Math.abs(c[0][1] - 0.42) < 1e-9);
  // lines: a failed refresh must not re-stamp old ladders as fresh (asOf keeps the real read time)
  const lg = { id: 'g2', state: 'in', kalshi: { suffix: 'S1' }, away: { ab: 'LV', score: 3 }, home: { ab: 'CLE', score: 28 } };
  T.lineCache.S1 = { t: 1000, tried: 0, v: { margin: 3, total: 40, home: 21.5, away: 18.5, kind: 'median', asOf: 1000, clamped: false } };
  handler = () => { throw Object.assign(new Error('boom'), { status: 500 }); };
  const first = T.linesCached(lg);
  console.log('linesCached live clamp:', JSON.stringify(first));
  assert.strictEqual(first.home, 28); assert.strictEqual(first.clamped, true);
  await new Promise(r => setTimeout(r, 600));
  console.log('after failed refresh: cache t =', T.lineCache.S1.t, '(old read time kept), asOf =', T.linesCached(lg).asOf);
  assert.strictEqual(T.lineCache.S1.t, 1000); assert.strictEqual(T.linesCached(lg).asOf, 1000);
  console.log('OK');
  process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
