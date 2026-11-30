'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../mktprice');

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

// ---------- the one pricing rule ----------
test('fair: two-sided book is the mid; wide only flags', () => {
  assert.deepStrictEqual(M.fair({ bid: 0.48, ask: 0.5, last: 0.9 }), { p: 0.49, src: 'mid', wide: false });
  const w = M.fair({ bid: 0.05, ask: 0.6, last: 0.21 });
  near(w.p, 0.325); assert.strictEqual(w.src, 'mid'); assert.strictEqual(w.wide, true);
});

test('fair: one-sided book uses the last trade clamped into the quote', () => {
  assert.deepStrictEqual(M.fair({ bid: 0, ask: 0.11, last: 0.21 }), { p: 0.11, src: 'last', wide: false });   // SH-08: last above the ask
  assert.deepStrictEqual(M.fair({ bid: 0.4, ask: null, last: 0.3 }), { p: 0.4, src: 'last', wide: false });
  assert.deepStrictEqual(M.fair({ bid: 0, ask: 0.3, last: 0.25 }), { p: 0.25, src: 'last', wide: false });
});

test('fair: a bare ask or an empty book is never a price (no ask/2, no 50%)', () => {
  assert.strictEqual(M.fair({ bid: 0, ask: 0.08 }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 1 }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 0.99 }).p, null);
  assert.strictEqual(M.fair({ bid: 0.01, ask: 0.99 }).p, null);            // 1c/99c placeholder quote
  assert.strictEqual(M.fair({}).p, null);
  assert.strictEqual(M.fair({ bid: 'x', ask: NaN, last: 'y' }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 1, last: 0.21 }).p, 0.21);       // empty book but a trade exists: the trade, labelled last
});

test('fair: never outside [bid, ask] when both exist', () => {
  let s = 12345; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5000; i++) {
    const a = Math.round(r() * 100) / 100, b = Math.round(r() * 100) / 100, bid = Math.min(a, b), ask = Math.max(a, b), last = r() < 0.3 ? null : Math.round(r() * 100) / 100;
    const f = M.fair({ bid, ask, last });
    if (f.p != null && bid > 0 && ask < 1) assert.ok(f.p >= bid - 1e-12 && f.p <= ask + 1e-12, JSON.stringify({ bid, ask, last, f }));
  }
});

// ---------- Kalshi event matching (T-34) ----------
const ev = (t, aw, hm, extra = {}) => ({ event_ticker: t, markets: [{ ticker: t + '-' + aw, last_price_dollars: '0.5', ...extra }, { ticker: t + '-' + hm, last_price_dollars: '0.5' }] });
const game = (date, a = 'CIN', h = 'CLE') => ({ away: { ab: a }, home: { ab: h }, date });

test('kalshiFor: rematch picks the event dated closest to the kickoff, not the first by string', () => {
  const evs = [ev('KXNFLGAME-26DEC06CINCLE', 'CIN', 'CLE'), ev('KXNFLGAME-26NOV29CINCLE', 'CIN', 'CLE')];
  assert.strictEqual(M.kalshiFor(game('2026-11-29T18:00:00Z'), evs).ticker, 'KXNFLGAME-26NOV29CINCLE');
  assert.strictEqual(M.kalshiFor(game('2026-12-06T18:00:00Z'), evs).ticker, 'KXNFLGAME-26DEC06CINCLE');
});

test('kalshiFor: month names are parsed (SEP before OCT, DEC before JAN of next year) and a far-off event is no match', () => {
  assert.strictEqual(M.kalshiFor(game('2026-09-27T17:00:00Z'), [ev('KXNFLGAME-26OCT04CINCLE', 'CIN', 'CLE'), ev('KXNFLGAME-26SEP27CINCLE', 'CIN', 'CLE')]).ticker, 'KXNFLGAME-26SEP27CINCLE');
  assert.strictEqual(M.kalshiFor(game('2027-01-03T18:00:00Z'), [ev('KXNFLGAME-26DEC27CINCLE', 'CIN', 'CLE'), ev('KXNFLGAME-27JAN03CINCLE', 'CIN', 'CLE')]).ticker, 'KXNFLGAME-27JAN03CINCLE');
  assert.strictEqual(M.kalshiFor(game('2026-11-29T18:00:00Z'), [ev('KXNFLGAME-26DEC06CINCLE', 'CIN', 'CLE')]), null);
  assert.strictEqual(M.tickerDay('26NOV30'), Date.UTC(2026, 10, 30));
  assert.strictEqual(M.tickerDay('26XXX30'), null);
});

test('kalshiFor: late Eastern kickoff that is already the next UTC day still matches its ticker date', () => {
  assert.ok(M.kalshiFor({ away: { ab: 'CAR' }, home: { ab: 'TB' }, date: '2026-12-01T01:15:00Z' }, [ev('KXNFLGAME-26NOV30CARTB', 'CAR', 'TB')]));
});

test('kalshiFor: sides carry fair price, contract volume unit and the change baseline', () => {
  const k = M.kalshiFor(game('2026-11-29T18:00:00Z'), [ev('KXNFLGAME-26NOV29CINCLE', 'CIN', 'CLE', { yes_bid_dollars: '0.60', yes_ask_dollars: '0.64', previous_price_dollars: '0.50', volume_fp: '710537.87' })]);
  near(k.away.p, 0.62); assert.strictEqual(k.away.src, 'mid'); assert.strictEqual(k.away.wide, false);
  near(k.away.chg, 0.12); assert.strictEqual(k.away.chgBase, 'prevClose');
  assert.strictEqual(k.away.volUnit, 'contracts'); assert.strictEqual(k.away.volContracts, k.away.vol);
  assert.strictEqual(k.away.last, 0.5);   // existing fields stay
  assert.strictEqual(k.home.p, 0.5); assert.strictEqual(k.home.src, 'last');
});

test('kalshiFor: Jacksonville and Washington use the Kalshi codes', () => {
  assert.ok(M.kalshiFor({ away: { ab: 'JAX' }, home: { ab: 'WSH' }, date: '2026-11-29T18:00:00Z' }, [ev('KXNFLGAME-26NOV29JACWAS', 'JAC', 'WAS')]));
});

// ---------- spread/total ladders (T-21) ----------
const sm = (tm, x, p, spread = 0.02) => ({ ticker: 'KXNFLSPREAD-26NOV29LVCLE-' + tm + Math.round(x - 0.5), floor_strike: x, last_price_dollars: String(p), yes_bid_dollars: String(p - spread / 2), yes_ask_dollars: String(p + spread / 2) });
const tm = (x, p) => ({ floor_strike: x, last_price_dollars: String(p), yes_bid_dollars: String(p - 0.01), yes_ask_dollars: String(p + 0.01) });

test('lines: medians are rounded to 0.5 with kind and asOf', () => {
  const sp = [sm('CLE', 2.5, 0.62), sm('CLE', 3.5, 0.55), sm('CLE', 4.5, 0.47)];
  const v = M.linesFromEvents(sp, [tm(40.5, 0.6), tm(43.5, 0.4)], 'LV', 'CLE', 1234);
  assert.strictEqual(v.kind, 'median'); assert.strictEqual(v.asOf, 1234);
  for (const k of ['margin', 'total', 'home', 'away']) assert.strictEqual(v[k] * 2, Math.round(v[k] * 2), k);
  assert.strictEqual(v.margin, 4);
});

test('lines: live implied final is never below the current score', () => {
  const v = M.linesFromEvents([sm('CLE', 0.5, 0.6), sm('CLE', 6.5, 0.4)], [tm(40.5, 0.6), tm(43.5, 0.4)], 'LV', 'CLE', 1);
  const live = M.applyScore(v, { state: 'in', home: { score: 30 }, away: { score: 24 } });
  assert.ok(live.home >= 30 && live.away >= 24); assert.strictEqual(live.clamped, true);
  assert.strictEqual(M.applyScore(v, { state: 'pre', home: { score: 0 }, away: { score: 0 } }), v);
  const same = M.applyScore(v, { state: 'in', home: { score: 3 }, away: { score: 0 } });
  assert.strictEqual(same.clamped, false);
});

test('kmid is the shared rule: stale last never beats a two-sided mid; a bare ask is no price', () => {
  assert.strictEqual(M.kmid({ yes_bid_dollars: '0.05', yes_ask_dollars: '0.60', last_price_dollars: '0.21' }), 0.325);
  assert.strictEqual(M.kmid({ yes_bid_dollars: '0.00', yes_ask_dollars: '0.11' }), null);
});

// ---------- props (T-35, T-36, T-20, T-37) ----------
const row = (name, team, ser, line, strike, extra = {}) => ({ ser, label: ser, name, key: M.norm(name), seg: team + name.replace(/\W/g, '').toUpperCase() + '1', line, strike, last: null, prev: null, ask: null, bid: null, status: 'active', result: '', ticker: ser + '-' + team + name, ...extra });
const P = (full, ab, extra = {}) => ({ full, pos: 'WR', g: { ab, state: 'PRE' }, ...extra });

test('pickProps: same name on two teams never merges; the ticker team decides', () => {
  const mk = [row('Josh Allen', 'BUF', 'KXNFLPASSYDS', '250+', 249.5, { last: 0.6 }), row('Josh Allen', 'JAC', 'KXNFLPASSYDS', '10+', 9.5, { last: 0.3 })];
  assert.deepStrictEqual(M.pickProps(mk, P('Josh Allen', 'BUF'))[0].ladder.map(r => r.line), ['250+']);
  assert.deepStrictEqual(M.pickProps(mk, P('Josh Allen', 'JAX'))[0].ladder.map(r => r.line), ['10+']);   // ESPN JAX -> Kalshi JAC
});

test('pickProps: two same-named players on one team: only the exact Jr/III match is used, else none', () => {
  const mk = [row('Marvin Harrison', 'ARI', 'KXNFLRECYDS', '10+', 9.5, { last: 0.9 }), row('Marvin Harrison Jr.', 'ARI', 'KXNFLRECYDS', '60+', 59.5, { last: 0.5 })];
  mk[0].seg = 'ARIMHARRISON1'; mk[1].seg = 'ARIMHARRISONJR2';
  assert.deepStrictEqual(M.pickProps(mk, P('Marvin Harrison Jr.', 'ARI'))[0].ladder.map(r => r.line), ['60+']);
  assert.deepStrictEqual(M.pickProps(mk, P('Marvin Harrison', 'ARI'))[0].ladder.map(r => r.line), ['10+']);
  assert.deepStrictEqual(M.pickProps(mk, P('Marvin  Harrison III', 'ARI')), []);
});

test('pickProps: a suffix on one side only still matches when unambiguous', () => {
  const mk = [row('Marvin Harrison Jr.', 'ARI', 'KXNFLRECYDS', '60+', 59.5, { last: 0.5 })];
  assert.strictEqual(M.pickProps(mk, P('Marvin Harrison', 'ARI')).length, 1);
});

test('pickProps: a 99c price is not a hit, before or during the game', () => {
  const mk = [row('Star QB', 'KC', 'KXNFLPASSYDS', '150+', 149.5, { last: 0.99, bid: 0.98, ask: 0.99 }), row('Star QB', 'KC', 'KXNFLPASSYDS', '250+', 249.5, { last: 0.7, bid: 0.68, ask: 0.72 })];
  const pre = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'PRE' } })[0];
  assert.strictEqual(pre.hit, null); assert.ok(pre.ladder.every(r => !r.hit));
  const live = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'LIVE' }, box: { passYds: 80 } })[0];
  assert.strictEqual(live.hit, null);
});

test('pickProps: hit = finalized yes, or started and the box score meets the strike', () => {
  const mk = [row('Star QB', 'KC', 'KXNFLPASSYDS', '150+', 149.5, { last: 0.9 }), row('Star QB', 'KC', 'KXNFLPASSYDS', '250+', 249.5, { last: 0.4, bid: 0.38, ask: 0.42 }),
    row('Star QB', 'KC', 'KXNFLPASSTDS', '1+', 0.5, { status: 'finalized', result: 'yes', last: 1 }), row('Star QB', 'KC', 'KXNFLPASSTDS', '3+', 2.5, { status: 'finalized', result: 'no', last: 0 })];
  const live = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'LIVE' }, box: { passYds: 160, passTd: 1 } });
  const yds = live.find(i => i.ser === 'KXNFLPASSYDS'), td = live.find(i => i.ser === 'KXNFLPASSTDS');
  assert.strictEqual(yds.hit, '150+'); assert.strictEqual(yds.ladder[0].hit, true); assert.strictEqual(yds.ladder[0].src, 'box'); assert.strictEqual(yds.ladder[1].hit, false);
  assert.strictEqual(yds.main.line, '250+');
  assert.strictEqual(td.hit, '1+'); assert.strictEqual(td.ladder[1].miss, true);
  const pre = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'PRE' }, box: { passYds: 160 } });
  assert.strictEqual(pre.find(i => i.ser === 'KXNFLPASSYDS').hit, null);   // never before kickoff, whatever a box says
});

test('pickProps: rungs carry fair price, venue, change baseline and volume unit; main is chosen on the fair price', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLRECYDS', '40+', 39.5, { last: 0.9, bid: 0.88, ask: 0.9, prev: 0.8, vol: 100 }), row('A Back', 'DAL', 'KXNFLRECYDS', '60+', 59.5, { last: 0.2, bid: 0.4, ask: 0.46 })];
  const it = M.pickProps(mk, P('A Back', 'DAL'))[0], r = it.ladder[0];
  assert.strictEqual(r.venue, 'Kalshi'); assert.strictEqual(r.chgBase, 'prevClose'); near(r.chg, 0.09); assert.strictEqual(r.volUnit, 'contracts');
  near(r.p, 0.89); assert.strictEqual(r.src, 'mid'); assert.strictEqual(r.last, 0.9);
  near(it.ladder[1].p, 0.43);                       // the stale 0.2 last is ignored: the book is two-sided
  assert.strictEqual(it.main.line, '60+'); near(it.main.p, 0.43);
});

test('pickProps: Kalshi fantasy points are Sleeper scoring: labelled, never hit against ESPN points, only a settled yes counts', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLFFPTS', 'Over 10.9', 10.9, { last: 0.99, bid: 0.99, ask: 1 }), row('A Back', 'DAL', 'KXNFLFFPTS', 'Over 20.9', 20.9, { status: 'finalized', result: 'yes', last: 1 })];
  const it = M.pickProps(mk, { full: 'A Back', pos: 'WR', g: { ab: 'DAL', state: 'FINAL' }, box: { td: 9, rec: 99, recYds: 999 } })[0];
  assert.strictEqual(it.scoring, 'sleeper-ppr'); assert.ok(it.ladder.every(r => r.scoring === 'sleeper-ppr'));
  assert.strictEqual(it.ladder[0].hit, false); assert.strictEqual(it.ladder[1].hit, true);
});

test('Polymarket touchdown rung: venue, no ticker, fair mid', () => {
  const r = M.pmTdRung({ bid: 0.48, ask: 0.52, vol: 90 });
  assert.strictEqual(r.venue, 'Polymarket'); assert.strictEqual(r.ticker, null); near(r.p, 0.5); assert.strictEqual(r.src, 'mid'); assert.strictEqual(r.volUnit, 'usd');
});

// ---------- Polymarket game lines (T-04, T-38, SH-18, BR-26) ----------
const mkt = (type, q, outs, px, bid, ask, vol, extra = {}) => ({ sportsMarketType: type, question: q, outcomes: JSON.stringify(outs), outcomePrices: JSON.stringify(px), bestBid: bid, bestAsk: ask, volumeNum: vol, closed: false, active: true, acceptingOrders: true, ...extra });
const pmG = { id: '1', state: 'pre', away: { ab: 'CAR', name: 'Panthers', loc: 'Carolina' }, home: { ab: 'TB', name: 'Buccaneers', loc: 'Tampa Bay' } };
const pmEv = (markets) => ({ slug: 'nfl-car-tb-2026-12-01', markets });
const ml = mkt('moneyline', 'Panthers vs. Buccaneers', ['Panthers', 'Buccaneers'], [0.365, 0.635], 0.36, 0.37, 323217, { clobTokenIds: '["tA","tH"]', oneHourPriceChange: 0.01 });

test('pmGame: moneyline sides are fair prices mapped by team; missing prices are null, not 0', () => {
  const v = M.pmGame(pmEv([ml]), pmG, null);
  near(v.away, 0.365); near(v.home, 0.635); assert.strictEqual(v.tokAway, 'tA'); assert.strictEqual(v.tokHome, 'tH');
  assert.strictEqual(v.chgBase, '1h'); near(v.ch1h, 0.01); assert.strictEqual(v.closed, false);
  assert.strictEqual(v.spread, null); assert.strictEqual(v.total, null);
  const none = M.pmGame(pmEv([mkt('moneyline', 'x', ['Panthers', 'Buccaneers'], [], null, null, 5)]), pmG, null);
  assert.strictEqual(none.away, null); assert.strictEqual(none.home, null);
});

test('pmGame: outcomes are matched case-insensitively by name, location or abbreviation; swapped order maps correctly', () => {
  const swapped = mkt('moneyline', 'x', ['TAMPA BAY', 'carolina'], [0.7, 0.3], 0.69, 0.71, 10, { oneHourPriceChange: 0.02, clobTokenIds: '["tH","tA"]' });
  const v = M.pmGame(pmEv([swapped]), pmG, null);
  near(v.away, 0.3); near(v.home, 0.7); assert.strictEqual(v.tokAway, 'tA'); near(v.ch1h, -0.02);
  assert.ok(M.pmGame(pmEv([mkt('moneyline', 'x', ['CAR', 'TB'], [0.3, 0.7], 0.29, 0.31, 10)]), pmG, null));
});

test('pmGame: when neither outcome names a team the game is null, never "index 0 is away"', () => {
  assert.strictEqual(M.pmGame(pmEv([mkt('moneyline', 'x', ['Yes', 'No'], [0.3, 0.7], 0.29, 0.31, 10)]), pmG, null), null);
  assert.strictEqual(M.pmGame(pmEv([mkt('moneyline', 'x', ['Raiders', 'Chiefs'], [0.3, 0.7], 0.29, 0.31, 10)]), pmG, null), null);
  const half = M.pmGame(pmEv([mkt('moneyline', 'x', ['Buccaneers', 'Something Else'], [0.7, 0.3], 0.69, 0.71, 10)]), pmG, null);
  near(half.home, 0.7); near(half.away, 0.3);   // one side matches and there are only two outcomes: the other is the away side
});

test('pmGame: spread/total rows are only open, two-sided, traded markets; the closest to 50% wins; dead ones give null', () => {
  const sp = (line, bid, ask, vol, extra = {}) => mkt('spreads', `Spread: Panthers (${line})`, ['Panthers', 'Buccaneers'], [(bid + ask) / 2, 1 - (bid + ask) / 2], bid, ask, vol, { line, ...extra });
  const v = M.pmGame(pmEv([ml, sp(-20.5, 0.001, 0.063, 5), sp(-1.5, 0.35, 0.36, 55), sp(-3.5, 0.45, 0.46, 0), sp(-4.5, 0.49, 0.5, 100, { closed: true }), sp(-5.5, 0.4, 0.55, 100), sp(-2.5, 0.33, 0.34, 10)]), pmG, null);
  assert.strictEqual(v.spread.line, -1.5);   // -20.5 and -5.5 wide, -3.5 untraded, -4.5 closed: of -1.5 (35.5c) and -2.5 (33.5c) the nearer to 50% wins
  const dead = M.pmGame(pmEv([ml, sp(-20.5, 0.001, 0.99, 5), mkt('totals', 'O/U 56.5', ['Over', 'Under'], [0.5, 0.5], 0, 1, 0, { line: 56.5 })]), pmG, null);
  assert.strictEqual(dead.spread, null); assert.strictEqual(dead.total, null);
});

test('pmGame: in a live game a line more than 6 points from the Kalshi-implied line is dropped', () => {
  const sp = (line, p) => mkt('spreads', `Spread: Panthers (${line})`, ['Panthers', 'Buccaneers'], [p, 1 - p], p - 0.005, p + 0.005, 50, { line });
  const tot = (line, p) => mkt('totals', `Panthers vs. Buccaneers: O/U ${line}`, ['Over', 'Under'], [p, 1 - p], p - 0.005, p + 0.005, 50, { line });
  const ev = pmEv([ml, sp(-20.5, 0.5), sp(-2.5, 0.42), tot(56.5, 0.5), tot(35.5, 0.45)]);
  const kl = { margin: -2.5, total: 35 };   // Kalshi: the away team (Panthers) by 2.5, so the home margin is -2.5
  const live = M.pmGame(ev, { ...pmG, state: 'in' }, kl);
  assert.strictEqual(live.spread.line, -2.5);
  assert.strictEqual(live.total.line, 35.5);
  const pre = M.pmGame(ev, pmG, kl);                  // not live: the plain closest-to-50% rule
  assert.strictEqual(pre.spread.line, -20.5); assert.strictEqual(pre.total.line, 56.5);
  const off = M.pmGame(pmEv([ml, sp(-20.5, 0.5), tot(56.5, 0.5)]), { ...pmG, state: 'in' }, kl);
  assert.strictEqual(off.spread, null); assert.strictEqual(off.total, null);
});

test('pmGame: a closed market is flagged and has no 1h change', () => {
  const v = M.pmGame(pmEv([{ ...ml, closed: true, outcomePrices: '["1","0"]', bestBid: null, bestAsk: null }]), { ...pmG, state: 'post' }, null);
  assert.strictEqual(v.closed, true); assert.strictEqual(v.ch1h, null); assert.strictEqual(v.chg, null);
  assert.strictEqual(v.away, 1); assert.strictEqual(v.home, 0);
  assert.strictEqual(M.pmGame(pmEv([{ ...ml, outcomePrices: '["0.99","0.01"]' }]), { ...pmG, state: 'post' }, null).closed, true);
});

test('pmTdFrom: only open, tight, two-sided anytime-TD rows', () => {
  const td = (q, bid, ask, extra = {}) => mkt('anytime_touchdowns', q, ['Yes', 'No'], [0.5, 0.5], bid, ask, 10, extra);
  const o = M.pmTdFrom({ markets: [td('Some Player: Anytime Touchdown', 0.3, 0.34), td('Wide Guy: Anytime Touchdown', 0.1, 0.5), td('Closed Guy: Anytime Touchdown', 0.3, 0.34, { closed: true }), td('No Bid: Anytime Touchdown', 0, 0.2)] });
  assert.deepStrictEqual(Object.keys(o), [M.norm('Some Player')]);
  assert.strictEqual(o[M.norm('Some Player')].vol, 10);
});

// ---------- chart candles (T-66) ----------
test('candle: bid/ask mid close beats the trade close; no-trade candles are kept via the book; non-finite dropped', () => {
  const c = M.candle({ end_period_ts: 100, price: { close_dollars: '0.40' }, yes_bid: { close_dollars: '0.50' }, yes_ask: { close_dollars: '0.54' }, volume_fp: '3' });
  assert.strictEqual(c[0], 100000); near(c[1], 0.52); assert.strictEqual(c[6], 'mid'); assert.strictEqual(c[5], 0.4);
  const noTrade = M.candle({ end_period_ts: 101, price: { close_dollars: null, previous_dollars: null }, yes_bid: { close_dollars: '0.2' }, yes_ask: { close_dollars: '0.3' } });
  near(noTrade[1], 0.25);
  assert.strictEqual(M.candle({ end_period_ts: 102, price: {}, yes_bid: {}, yes_ask: {} }), null);
  assert.strictEqual(M.candle({ end_period_ts: 'x', price: { close_dollars: '0.5' } }), null);
  const lastOnly = M.candle({ end_period_ts: 103, price: { close_dollars: '0.61' } });
  assert.strictEqual(lastOnly[1], 0.61); assert.strictEqual(lastOnly[6], 'last');
});
