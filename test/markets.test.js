'use strict';
const test = require('node:test');
const assert = require('node:assert');
const M = require('../mktprice');

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

// ---------- the one pricing rule ----------
test('fair: two-sided book is the mid; wide only flags', () => {
  assert.deepStrictEqual(M.fair({ bid: 0.48, ask: 0.5, last: 0.9 }), { p: 0.49, src: 'mid', wide: false });
  const w = M.fair({ bid: 0.2, ask: 0.5, last: 0.21 });   // 30c wide: still a mid, flagged
  near(w.p, 0.35); assert.strictEqual(w.src, 'mid'); assert.strictEqual(w.wide, true);
  assert.strictEqual(M.fair({ bid: 0.45, ask: 0.55 }).wide, false);       // exactly 10c is not wide (float noise)
  assert.strictEqual(M.fair({ bid: 0.18, ask: 0.28 }).wide, false);
});

test('SH2-01/02: a book wider than 30c is not a price; a 10c/90c or wider book is empty', () => {
  assert.deepStrictEqual(M.fair({ bid: 0.03, ask: 0.99, last: 0.02 }), { p: 0.02, src: 'last', wide: false });   // 3c/99c is an empty book: the trade, never a 51% mid
  assert.deepStrictEqual(M.fair({ bid: 0.3, ask: 0.8, last: 0.1 }), { p: 0.3, src: 'bid', wide: false });       // 50c wide, last below the bid
  assert.deepStrictEqual(M.fair({ bid: 0.05, ask: 0.6, last: 0.21 }), { p: 0.21, src: 'last', wide: false });   // 55c wide: last, inside the quote
  assert.strictEqual(M.fair({ bid: 0.05, ask: 0.6 }).p, null);
  assert.strictEqual(M.fair({ bid: 0.02, ask: 0.99 }).p, null);
  assert.strictEqual(M.fair({ bid: 0.05, ask: 0.95 }).p, null);
  assert.strictEqual(M.fair({ bid: 0.1, ask: 0.9 }).p, null);              // the empty-book boundary
  assert.strictEqual(M.fair({ bid: 0.05, ask: 0.95, last: 0.4 }).p, 0.4);   // empty book, a trade: the trade as 'last'
  assert.strictEqual(M.fair({ bid: 0.05, ask: 0.95, last: 0.4 }).src, 'last');
  assert.strictEqual(M.fair({ bid: 0.11, ask: 0.9 }).p, null);              // bid 11c is not empty, but 79c wide is no price
});

test('fair: one-sided book uses the last trade clamped into the quote', () => {
  assert.deepStrictEqual(M.fair({ bid: 0, ask: 0.11, last: 0.21 }), { p: 0.11, src: 'ask', wide: false });   // SH-08 / SH2-03: last above the ask is the ask
  assert.deepStrictEqual(M.fair({ bid: 0.4, ask: null, last: 0.3 }), { p: 0.4, src: 'bid', wide: false });
  assert.deepStrictEqual(M.fair({ bid: 0.2, ask: null, last: 0.1 }), { p: 0.2, src: 'bid', wide: false });
  assert.deepStrictEqual(M.fair({ bid: 0, ask: 0.3, last: 0.25 }), { p: 0.25, src: 'last', wide: false });
});

test('fair: a bare ask or an empty book is never a price (no ask/2, no 50%)', () => {
  assert.strictEqual(M.fair({ bid: 0, ask: 0.08 }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 1 }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 0.99 }).p, null);
  assert.strictEqual(M.fair({ bid: 0.01, ask: 0.99 }).p, null);            // 1c/99c placeholder quote
  assert.strictEqual(M.fair({ bid: 0.08, ask: 0.93 }).p, null);
  assert.strictEqual(M.fair({}).p, null);
  assert.strictEqual(M.fair({ bid: 'x', ask: NaN, last: 'y' }).p, null);
  assert.strictEqual(M.fair({ bid: 0, ask: 1, last: 0.21 }).p, 0.21);       // empty book but a trade exists: the trade, labelled last
});

test('fair: never outside [bid, ask] when both exist', () => {
  let s = 12345; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 5000; i++) {
    const a = Math.round(r() * 100) / 100, b = Math.round(r() * 100) / 100, bid = Math.min(a, b), ask = Math.max(a, b), last = r() < 0.3 ? null : Math.round(r() * 100) / 100;
    const f = M.fair({ bid, ask, last });
    if (f.p != null && bid > 0 && ask < 1 && !(bid <= 0.1 && ask >= 0.9)) assert.ok(f.p >= bid - 1e-12 && f.p <= ask + 1e-12, JSON.stringify({ bid, ask, last, f }));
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
  near(k.away.chg, 0.10); assert.strictEqual(k.away.chgKind, 'trade'); assert.strictEqual(k.away.chgBase, 'prevClose');   // last trade 0.50 clamped into the 60/64 book, minus the trade of 24h ago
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
  assert.strictEqual(M.kmid({ yes_bid_dollars: '0.20', yes_ask_dollars: '0.50', last_price_dollars: '0.21' }), 0.35);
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
  assert.strictEqual(r.venue, 'Kalshi'); assert.strictEqual(r.chgBase, 'prevClose'); near(r.chg, 0.10); assert.strictEqual(r.chgKind, 'trade'); assert.strictEqual(r.volUnit, 'contracts');   // trade vs trade, not mid vs trade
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

test('SH2-10: in a final game a rung the box score did not reach is a miss (src box) before Kalshi settles', () => {
  const mk = [row('Star QB', 'KC', 'KXNFLPASSYDS', '50+', 49.5, { last: 0.31, bid: 0.3, ask: 0.32 }), row('Star QB', 'KC', 'KXNFLPASSYDS', '30+', 29.5, { last: 0.6, bid: 0.58, ask: 0.62 })];
  const fin = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'FINAL' }, box: { passYds: 49 } })[0];
  const r50 = fin.ladder.find(r => r.line === '50+'), r30 = fin.ladder.find(r => r.line === '30+');
  assert.strictEqual(r50.miss, true); assert.strictEqual(r50.p, 0); assert.strictEqual(r50.src, 'box'); assert.strictEqual(r50.hit, false);
  assert.strictEqual(r30.hit, true); assert.strictEqual(r30.src, 'box'); assert.strictEqual(fin.main, null, 'nothing left to be the main rung');
  const live = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'LIVE' }, box: { passYds: 49 } })[0];
  assert.ok(!live.ladder.find(r => r.line === '50+').miss, 'a live game can still reach it');
  const nobox = M.pickProps(mk, { full: 'Star QB', pos: 'QB', g: { ab: 'KC', state: 'FINAL' } })[0];
  assert.ok(!nobox.ladder[0].miss, 'no box score, no verdict');
  const none = M.pickProps([row('A Back', 'KC', 'KXNFLREC', '3+', 2.5, { last: 0.5, bid: 0.48, ask: 0.52 })], { full: 'A Back', pos: 'WR', g: { ab: 'KC', state: 'FINAL' }, box: { recYds: 0 } })[0];
  assert.strictEqual(none.ladder[0].miss, true, 'a stat the box does not list is 0');
});

test('SH2-01: the main rung of an item is a tight mid, never a wide or one-sided one when a tight rung exists', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLRECYDS', '40+', 39.5, { last: 0.5, bid: 0.3, ask: 0.55 }),     // wide mid .425, closest to 50%
    row('A Back', 'DAL', 'KXNFLRECYDS', '60+', 59.5, { last: 0.2, bid: 0.18, ask: 0.22 }),
    row('A Back', 'DAL', 'KXNFLRECYDS', '80+', 79.5, { last: 0.1, bid: 0, ask: 0.12 })];
  const it = M.pickProps(mk, P('A Back', 'DAL'))[0];
  assert.strictEqual(it.main.line, '60+');
  assert.deepStrictEqual(it.ladder.map(r => [r.src, r.wide]), [['mid', true], ['mid', false], ['last', false]]);
  const onlyWide = M.pickProps(mk.slice(0, 1), P('A Back', 'DAL'))[0];
  assert.strictEqual(onlyWide.main.line, '40+', 'with no tight rung the wide one is still shown');
});

test('props: rungs and items carry the time of the read (asOf)', () => {
  const it = M.pickProps([row('A Back', 'DAL', 'KXNFLRECYDS', '40+', 39.5, { last: 0.5, asOf: 123 })], P('A Back', 'DAL'))[0];
  assert.strictEqual(it.ladder[0].asOf, 123); assert.strictEqual(it.asOf, 123);
  assert.strictEqual(M.pickProps([row('A Back', 'DAL', 'KXNFLRECYDS', '40+', 39.5, { last: 0.5 })], P('A Back', 'DAL'))[0].asOf, null);
});

// ---- December 2026 audit: one change rule ----
test('SH-02: a Kalshi change compares like with like, never a midpoint with a last trade', () => {
  // a 1c-wide book that has not traded since the baseline: no phantom half-cent move
  let c = M.change({ bid: 0.37, ask: 0.38, last: 0.38, prev: 0.38 });
  assert.deepStrictEqual(c, { chg: 0, chgKind: 'trade' });
  c = M.change({ bid: 0.37, ask: 0.38, last: 0.37, prev: 0.37 });
  assert.strictEqual(c.chg, 0);
  // trade vs trade
  near(M.change({ bid: 0.6, ask: 0.62, last: 0.61, prev: 0.55 }).chg, 0.06);
  // a stale trade outside today's book is clamped into it, so the move the book shows is not lost and not overstated
  near(M.change({ bid: 0.6, ask: 0.64, last: 0.5, prev: 0.5 }).chg, 0.1);
  // quote vs quote when Kalshi sent the book of 24 hours ago
  c = M.change({ bid: 0.6, ask: 0.62, last: 0.2, prev: 0.2, prevBid: 0.5, prevAsk: 0.54 });
  near(c.chg, 0.09); assert.strictEqual(c.chgKind, 'quote');
  // an empty or one-sided book of 24 hours ago is not a baseline quote: trade vs trade again
  assert.strictEqual(M.change({ bid: 0.6, ask: 0.62, last: 0.61, prev: 0.55, prevBid: 0.01, prevAsk: 0.99 }).chgKind, 'trade');
  // nothing like-for-like: no change, never a guess
  assert.deepStrictEqual(M.change({ bid: 0.6, ask: 0.62, last: null, prev: 0.5 }), { chg: null, chgKind: null });
  assert.deepStrictEqual(M.change({ bid: 0.6, ask: 0.62, last: 0.61, prev: null }), { chg: null, chgKind: null });
  assert.deepStrictEqual(M.change({ bid: null, ask: null, last: null, prev: 0.5 }), { chg: null, chgKind: null });
  // a price that is a last trade (no two-sided book) is trade vs trade on the shown price
  near(M.change({ bid: null, ask: null, last: 0.3, prev: 0.25 }).chg, 0.05);
  // game sides use the same rule and read Kalshi's previous book
  const k = M.kalshiFor(game('2026-11-29T18:00:00Z'), [ev('KXNFLGAME-26NOV29CINCLE', 'CIN', 'CLE', { yes_bid_dollars: '0.37', yes_ask_dollars: '0.38', last_price_dollars: '0.38', previous_price_dollars: '0.38' })]);
  assert.strictEqual(k.away.chg, 0);
  const k2 = M.kalshiFor(game('2026-11-29T18:00:00Z'), [ev('KXNFLGAME-26NOV29CINCLE', 'CIN', 'CLE', { yes_bid_dollars: '0.40', yes_ask_dollars: '0.42', previous_yes_bid_dollars: '0.30', previous_yes_ask_dollars: '0.34' })]);
  near(k2.away.chg, 0.09); assert.strictEqual(k2.away.chgKind, 'quote');
});
test('SH-01: a prop chip (item.main) is its ladder row: same price, change and baseline', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLRSHYDS', '55+', 54.5, { last: 0.56, bid: 0.5, ask: 0.52, prev: 0.48, vol: 9 }), row('A Back', 'DAL', 'KXNFLRSHYDS', '75+', 74.5, { last: null, bid: 0.2, ask: 0.22, prev: 0.3 }),
    row('A Back', 'DAL', 'KXNFLRSHYDS', '35+', 34.5, { status: 'finalized', result: 'yes', prev: 0.8, last: 0.99 })];
  const it = M.pickProps(mk, P('A Back', 'DAL'))[0], r = it.ladder.find(x => x.line === '55+');
  assert.strictEqual(it.main.line, '55+');
  for (const k of ['p', 'src', 'wide', 'chg', 'chgKind', 'chgBase', 'bid', 'ask', 'status', 'hit', 'miss', 'venue']) assert.deepStrictEqual(it.main[k], r[k], k);
  near(r.chg, 0.04);                                                    // last 0.56 clamped to the 0.52 ask, minus 0.48: not mid (0.51) minus last
  assert.strictEqual(it.ladder.find(x => x.line === '75+').chg, null);  // never traded: no baseline of the same kind
  assert.strictEqual(it.ladder.find(x => x.line === '35+').chg, null);  // settled: no change
});
test('SH-07: one stale or wide rung no longer moves the implied total by a touchdown', () => {
  const tot = (x, bid, ask, last) => ({ ticker: 'KXNFLTOTAL-X-' + x, floor_strike: x, yes_bid_dollars: bid == null ? null : String(bid), yes_ask_dollars: ask == null ? null : String(ask), last_price_dollars: last == null ? null : String(last) });
  const clean = [[38.5, 0.82], [41.5, 0.7], [44.5, 0.6], [47.5, 0.48], [50.5, 0.36], [53.5, 0.25]];
  const mk = over => clean.map(([x, p]) => (over[x] ? tot(x, ...over[x]) : tot(x, p - 0.01, p + 0.01, p)));
  const total = ms => M.linesFromEvents([], ms, 'AAA', 'BBB', 1).total;
  const base = total(mk({}));
  assert.strictEqual(base, 47);
  assert.strictEqual(total(mk({ 41.5: [0.2, 0.6, 0.25] })), base, 'a 40c-wide book priced by its stale last trade is ignored');
  assert.strictEqual(total(mk({ 41.5: [0.35, 0.62, 0.3] })), base, 'a 27c-wide midpoint is ignored');
  // with too few tight rungs everything is used, and an out-of-line rung is averaged with its neighbours, not copied down the ladder
  assert.deepStrictEqual(M.isotone([0.8, 0.3, 0.6, 0.4]).map(x => Math.round(x * 100) / 100), [0.8, 0.45, 0.45, 0.4]);
  assert.deepStrictEqual(M.isotone([0.9, 0.7, 0.5]), [0.9, 0.7, 0.5]);
  const few = M.ladderMedian([[40.5, 0.7, true], [43.5, 0.25, false], [46.5, 0.55, true], [49.5, 0.3, false]]);
  assert.ok(Math.abs(few - 42.5) < 1e-9, String(few));   // 0.25 and 0.55 pool to 0.4; the running minimum copied 0.25 down and gave 41.8
});
test('SH-09: implied scores add up to the total, and a raised live score takes the spread and total with it', () => {
  const v = M.linesFromEvents([sm('CLE', 9.5, 0.62), sm('CLE', 10.5, 0.55), sm('CLE', 11.5, 0.42)], [tm(52.5, 0.6), tm(53.5, 0.52), tm(54.5, 0.4)], 'LV', 'CLE', 1);
  assert.strictEqual(v.home + v.away, v.total);
  const live = M.applyScore({ margin: -1, total: 47, home: 23, away: 24, kind: 'median', asOf: 1, clamped: false }, { state: 'in', home: { score: 10 }, away: { score: 31 } });
  assert.deepStrictEqual([live.away, live.home, live.margin, live.total, live.clamped], [31, 23, -8, 54, true]);
});
test('SH-12/SH-13/SH-14: touchdown props wait for settlement, a "D. St..." player is not the defense, accents are folded', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLTD', '1+', 0.5, { bid: 0.02, ask: 0.04 }), row('A Back', 'DAL', 'KXNFLRSHYDS', '90+', 89.5, { bid: 0.02, ask: 0.04 })];
  const it = M.pickProps(mk, P('A Back', 'DAL', { g: { ab: 'DAL', state: 'FINAL' }, box: { td: 0, rushYds: 40 } }));
  assert.strictEqual(it.find(i => i.ser === 'KXNFLTD').ladder[0].miss, false, 'a return touchdown is not in the box score line');
  assert.strictEqual(it.find(i => i.ser === 'KXNFLRSHYDS').ladder[0].miss, true);
  const dst = [{ ...row('Kansas City', 'KC', 'KXNFLFFPTS', 'Over 6.5', 6.5), seg: 'KCDST', key: 'kansascity' }, { ...row('D Stewart', 'KC', 'KXNFLTD', '1+', 0.5), seg: 'KCDSTEWART9' }];
  assert.deepStrictEqual(M.marketsOf(dst, { full: 'Chiefs D/ST', pos: 'D/ST', g: { ab: 'KC' } }).map(m => m.seg), ['KCDST']);
  assert.strictEqual(M.norm('José Ramírez'), 'joseramirez'); assert.strictEqual(M.norm('Jose Ramirez Jr.'), 'joseramirez');
});

test('pmHist: data-api v2 rows become [ms, p], oldest first; broken rows are dropped', () => {
  const d = { data: [{ timestamp: 200, price: 0.4, resolution_seconds: 3600 }, { timestamp: 100, price: '0.3' }, { timestamp: 300, price: null }, { timestamp: 'x', price: 0.5 }, { timestamp: 400, price: 1.4 }, null] };
  assert.deepStrictEqual(M.pmHist(d), [[100000, 0.3], [200000, 0.4]]);
  assert.deepStrictEqual(M.pmHist(null), []); assert.deepStrictEqual(M.pmHist({ history: [] }), []);
});
test('joinHist: the long reading up to where the fine one begins, then the fine one', () => {
  const long = [[1, 0.1], [5, 0.2], [9, 0.3]], fine = [[5, 0.25], [6, 0.26]];
  assert.deepStrictEqual(M.joinHist(long, fine), [[1, 0.1], [5, 0.25], [6, 0.26]]);
  assert.deepStrictEqual(M.joinHist(long, []), long); assert.deepStrictEqual(M.joinHist(null, fine), fine); assert.deepStrictEqual(M.joinHist(), []);
});

test('pickProps: a started game measures its props against kickoff, like with like; before kickoff it stays 24 hours', () => {
  const mk = [row('A Back', 'DAL', 'KXNFLRECYDS', '40+', 39.5, { ticker: 'KXNFLRECYDS-X-40', last: 0.5, prev: 0.6, bid: 0.40, ask: 0.44, prevBid: 0.58, prevAsk: 0.62 }),
    row('A Back', 'DAL', 'KXNFLRECYDS', '60+', 59.5, { ticker: 'KXNFLRECYDS-X-60', last: 0.2, prev: 0.3, bid: 0.18, ask: 0.22, prevBid: 0.28, prevAsk: 0.32 })];
  const base = { [mk[0].ticker]: { bid: 0.50, ask: 0.54, last: 0.5 }, [mk[1].ticker]: null };
  const live = M.pickProps(mk, P('A Back', 'DAL', { g: { ab: 'DAL', state: 'LIVE' } }), base)[0];
  assert.strictEqual(live.ladder[0].chgBase, 'kickoff'); near(live.ladder[0].chg, -0.10); assert.strictEqual(live.ladder[0].chgKind, 'quote');
  assert.strictEqual(live.ladder[1].chgBase, 'kickoff'); assert.strictEqual(live.ladder[1].chg, null);   // no kickoff price: none, never the 24 hour number
  assert.strictEqual(live.main.chgBase, 'kickoff');
  const pre = M.pickProps(mk, P('A Back', 'DAL'), base)[0];
  assert.strictEqual(pre.ladder[0].chgBase, 'prevClose'); near(pre.ladder[0].chg, -0.18);
  const none = M.pickProps(mk, P('A Back', 'DAL', { g: { ab: 'DAL', state: 'LIVE' } }), {})[0];   // kickoff prices not read yet
  assert.strictEqual(none.ladder[0].chgBase, 'prevClose'); near(none.ladder[0].chg, -0.18);
});

test('kickBase: the last candle that ended by kickoff, per ticker; a market without a price is left out', () => {
  const c = (ts, bid, ask, close) => ({ end_period_ts: ts, yes_bid: { close_dollars: bid }, yes_ask: { close_dollars: ask }, price: close ? { close_dollars: close } : { previous_dollars: '0.3000' } });
  const d = { markets: [{ market_ticker: 'KXA-1', candlesticks: [c(940, '0.40', '0.44'), c(1000, '0.50', '0.54', '0.5200'), c(1200, '0.90', '0.94')] }, { market_ticker: 'KXA-2', candlesticks: [] }, { market_ticker: 'KXA-3', candlesticks: [{ end_period_ts: 990 }] }] };
  assert.deepStrictEqual(M.kickBase(d, 1000 * 1000), { 'KXA-1': { bid: 0.5, ask: 0.54, last: 0.52 } });
  assert.deepStrictEqual(M.kickBase(null, 1), {});
});
