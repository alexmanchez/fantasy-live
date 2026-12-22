'use strict';
// The one pricing rule for every prediction-market number the app shows (Kalshi sides, props, spread/total
// ladders, the projection engine's rungs, Polymarket rungs), plus the pure market helpers main.js builds on.
// Pure module: no Electron, no network. Required by main.js and mktproj.js; tested by test/markets.test.js.
//
//   fair({ bid, ask, last }) -> { p, src, wide }
//     two-sided book: spread (ask - bid) up to 10c: p = mid, src 'mid'; over 10c up to 30c: still the mid, wide = true;
//       over 30c: the book is not a price: the last trade clamped into the quote (src 'last'), else p null.
//     a book with bid <= 10c and ask >= 90c is empty (a placeholder, not a view): treated like no quote at all.
//     one-sided or empty book: p = last trade clamped into the quoted side(s). src is 'last' when the trade sits inside the quote,
//       'ask' or 'bid' when the clamp moved it (the number is then the quote, not a trade).
//     nothing usable (no last trade): p = null, src null. A bare ask is an upper bound and a bare bid a lower bound, never a price.
//   Prices are fractions of $1 (0..1). Missing/NaN inputs are treated as absent.
//
// MARKET CONTRACT (fields added by the market-correctness package; nothing is removed or renamed):
//   price objects (Kalshi game sides, prop rungs, Polymarket TD rungs): p (fair price 0..1 or null), src ('mid'|'last'|'ask'|'bid'; prop rungs
//     also 'settled'|'box' once resolved; 'ask'/'bid' = the clamp boundary, a quote and not a trade), wide (mid of a book 10c to 30c wide), chg (p minus baseline, or null), chgBase
//     ('prevClose' Kalshi, '1h' Polymarket, 'kickoff' the rungs of a Kalshi prop whose game has started: see pickProps), venue ('Kalshi'|'Polymarket'; Polymarket rungs have ticker null and `slug`, the game's Polymarket event, for the Venue link), volUnit ('contracts'|'usd').
//     Existing last/bid/ask/prev/vol/... stay; `last` is now the real last trade (null when none), not a mid stand-in.
//     December 2026, the one change rule (change()): Kalshi chg is quote vs quote (midpoint now minus the midpoint of Kalshi's book 24 hours ago,
//     prevBid/prevAsk) or trade vs trade (last trade, clamped into today's quote, minus the last trade 24 hours ago, prev); chgKind says which
//     ('quote' | 'trade' | null). A midpoint is never compared with a last trade. chgBase 'prevClose' means Kalshi's previous_* fields, i.e. 24 hours
//     ago (the key is kept; the chip label is "24h", "vs 24 hours ago" in its title). Settled and box-decided rungs have chg null. item.main is a copy of its ladder rung.
//   game.kalshi.away/home: + volContracts (= vol), volUnit 'contracts'.
//   game.kalshi.asOf / game.pm.asOf (December 2026): ms timestamp of the last successful read behind these numbers (the Kalshi game-events read; the
//     Polymarket event read, kept with the old value when a refresh fails). The renderer dims a value older than its threshold and tags it "delayed"
//     (core.js DELAY: Kalshi 30 s live / 2 min before kickoff, Polymarket 2.5 min, ladders 90 s / 8 min, props 2 min / 8 min); it never prints an age.
//   game.kalshi.lines (December 2026): the medians use only tight rungs (two-sided, at most 10c wide) when at least 3 exist, and the ladder is made
//     monotone by pool-adjacent-violators, not a running minimum.
//     away + home always equal total; when the live score raises a side (clamped), margin and total are recomputed from the raised scores.
//   game.kalshi.lines: margin/total/away/home rounded to 0.5, kind 'median', asOf (ms the ladders were read), clamped (final raised to the live score).
//   game.pm: away/home are fair prices or null (never 0); fair {away,home}: {p,src,wide,bid,ask}; closed; ch1h null when closed; chg/chgBase '1h';
//     spread/total rows are null unless open, two-sided (spread <= 10c) and traded; rows add p, bid, ask, vol, line, team.
//   prop items: scoring ('sleeper-ppr' for KXNFLFFPTS); ladder rungs add p, src, wide, venue, chg, chgBase, vol, volUnit, scoring;
//     hit/ladder.hit only for finalized-yes or (game started and box score >= strike); main.p/src/wide.
//     rung.miss is also true (p 0, src 'box') when the game is FINAL and the box score did not reach the strike, before Kalshi settles.
//     rung.asOf / item.asOf: ms timestamp of the last successful read of that prop series (null when unknown); a failed refresh keeps the old rows and their old asOf.
//     item.main prefers a tight 'mid' rung (not wide) closest to 50%; a wide or non-mid rung is only chosen when no tight one exists.
//   player.mkt (mktproj): + p10, p90, quality ('good'|'thin'), coverage [{key,label,src:'market'|'espn',n,nWide,reason}], asOf.
//     coverage n = distinct informative strikes behind the stat (AM-09); a count stat fitted from a single tight "1+" rung has n 1
//     and makes quality 'thin'. A ladder that does not bracket the bulk of the distribution is 'thin' too (tails use the fitted family).
//     December 2026: + tdOnly (only touchdown ladders were fitted) and mktShare (share of the points still to come that the market prices); either
//     tdOnly or mktShare < 0.5 makes quality 'thin'. mean is exact (remainder + each fitted distribution's mean), not a simulation average. p10/p90
//     include the spread of the ESPN-sourced remainder (det.rest.sd, by position, shrinking with the time left); det.rest.act/proj may be negative
//     (interceptions, lost fumbles).
//   player.mktSkip (snapshot player, present even without player.mkt): [{ label, line, p, reason }] one per priced rung set the engine did not use;
//     reason is plain English ('only one price point', 'quote too wide', 'implausible', 'prices only cover the low end').
//   side.mkt (team total): mktN (starters fitted from the market), mktOf (starters still to play or playing), mktAsOf (oldest price time used).
//   mhist candles: [ts, p, bid, ask, vol, lastTrade, src]; candles[0][7] = { kind: 'first', ts, p, window } is the baseline of the chart.

const WIDE = 0.10;
const ok = x => x != null && x !== '' && isFinite(Number(x));
const n = x => (ok(x) ? Number(x) : null);

const WIDE_MAX = 0.30;   // a two-sided book wider than this is not a price
const EMPTY_BID = 0.10, EMPTY_ASK = 0.90;
function fair(m) {
  const bid = m ? n(m.bid) : null, ask = m ? n(m.ask) : null, last = m ? n(m.last) : null;
  let hasBid = bid != null && bid > 0;
  let hasAsk = ask != null && ask > 0 && ask < 0.99;   // an ask of 99c-$1 with nobody bidding is an empty book
  const empty = hasBid && bid <= EMPTY_BID && ask != null && ask >= EMPTY_ASK;   // 1c / 99c is how an empty book is quoted, not a view
  if (empty) { hasBid = false; hasAsk = false; }
  if (hasBid && ask != null && ask > 0 && ask < 1) {
    const lo = Math.min(bid, ask), hi = Math.max(bid, ask), spread = hi - lo;
    if (spread <= WIDE_MAX + 1e-9) return { p: (lo + hi) / 2, src: 'mid', wide: spread > WIDE + 1e-9 };
    hasAsk = true;   // too wide to be a price: fall through to the last trade, clamped into the quote
  }
  if (last != null && last > 0) {
    const lo = hasBid ? bid : 0, hi = hasAsk ? ask : 1, p = Math.min(Math.max(last, lo), Math.max(lo, hi));
    return { p, src: p !== last && hasAsk && last > hi ? 'ask' : p !== last && hasBid && last < lo ? 'bid' : 'last', wide: false };
  }
  return { p: null, src: null, wide: false };
}

// The ONE change rule for Kalshi prices (game sides and prop rungs): like is compared with like.
//   quote vs quote   the price is a midpoint and Kalshi sent the book of 24 hours ago (prevBid/prevAsk, itself a usable two-sided
//                    book): midpoint now minus midpoint then.                                              chgKind 'quote'
//   trade vs trade   otherwise, when there is a last trade and a last trade of 24 hours ago (prev): last minus prev, the last trade
//                    first clamped into today's quote, the way fair() does, so a stale trade can not show a move the book has undone. chgKind 'trade'
//   nothing          no like-for-like baseline: chg null (shown as "–", never a guess).
// A midpoint is never compared with a last trade: a 1c-wide book that had not traded used to "move" half a cent on its own.
// o: { bid, ask, last, prev, prevBid, prevAsk }, f: fair(o) when already known.
function change(o, f) {
  f = f || fair(o);
  if (!o || f.p == null) return { chg: null, chgKind: null };
  const r3 = x => Math.round(x * 1000) / 1000;
  if (f.src === 'mid') {
    const pf = fair({ bid: o.prevBid, ask: o.prevAsk });
    if (pf.src === 'mid') return { chg: r3(f.p - pf.p), chgKind: 'quote' };
  }
  const last = n(o.last), prev = n(o.prev);
  if (last == null || !(last > 0) || prev == null || !(prev > 0)) return { chg: null, chgKind: null };
  const bid = n(o.bid), ask = n(o.ask);
  const cur = f.src === 'mid' ? Math.min(Math.max(last, Math.min(bid, ask)), Math.max(bid, ask)) : f.p;   // not a mid: f.p already is the clamped last trade
  return { chg: r3(cur - prev), chgKind: 'trade' };
}
// fair() and change() merged onto a price object.
function withFair(o) {
  const f = fair(o);
  return { ...o, p: f.p, src: f.src, wide: f.wide, ...change(o, f) };
}

const KAL = { JAX: 'JAC', WSH: 'WAS' };
const kc = ab => KAL[ab] || ab;
const num = v => n(v);
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();   // accents folded first: "José" is "jose", not "jos"
const norm = s => fold(s).replace(/d\/st/g, 'dst').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z]/g, '');
const letters = s => fold(s).replace(/[^a-z]/g, '');   // like norm, but a Jr/III suffix is kept
const half = x => Math.round(x * 2) / 2;
const DAY = 86400000;

// ---------- Kalshi game event for an NFL game ----------
const MONTH = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
// Event tickers look like KXNFLGAME-26NOV30CARTB: YYMMMDD then away+home codes.
function tickerDay(yymmmdd) {
  const m = /^(\d\d)([A-Z]{3})(\d\d)$/.exec(yymmmdd);
  return m && MONTH[m[2]] != null ? Date.UTC(2000 + Number(m[1]), MONTH[m[2]], Number(m[3])) : null;
}
function etDay(iso) {   // the calendar day (US Eastern) of a kickoff, as a UTC-midnight timestamp
  const t = new Date(iso);
  if (isNaN(t)) return null;
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
function kalshiSide(m) {
  const last = num(m.last_price_dollars), prev = num(m.previous_price_dollars), vol = num(m.volume_fp != null ? m.volume_fp : m.volume);
  return withFair({ ticker: m.ticker, last, prev, prevBid: num(m.previous_yes_bid_dollars), prevAsk: num(m.previous_yes_ask_dollars), bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars), noAsk: num(m.no_ask_dollars), vol, volContracts: vol, volUnit: 'contracts', vol24: num(m.volume_24h_fp), oi: num(m.open_interest_fp), chgBase: 'prevClose' });
}
// With two open games between the same teams (a rematch) the one dated closest to the kickoff wins; none within two days: no match.
function kalshiFor(g, events) {
  const pair = kc(g.away.ab) + kc(g.home.ab), want = etDay(g.date);
  let best = null;
  for (const e of events || []) {
    const m = /^KXNFLGAME-(\d\d[A-Z]{3}\d\d)(.*)$/.exec(String(e.event_ticker));
    if (!m || m[2] !== pair) continue;
    const d = tickerDay(m[1]), dist = d == null || want == null ? Infinity : Math.abs(d - want);
    if (dist !== Infinity && dist > 2 * DAY) continue;
    if (!best || dist < best.dist || (dist === best.dist && String(e.event_ticker) < String(best.e.event_ticker))) best = { e, dist };
  }
  if (!best) return null;
  const ev = best.e;
  const side = ab => { const m = (ev.markets || []).find(x => String(x.ticker).split('-').pop() === kc(ab)); return m ? kalshiSide(m) : null; };
  return { ticker: ev.event_ticker, suffix: String(ev.event_ticker).replace(/^KXNFLGAME-/, ''), away: side(g.away.ab), home: side(g.home.ab) };
}

// ---------- Kalshi spread / total ladders -> market line + implied final score ----------
// Each strike is a yes/no market ("CLE wins by over 7.5", "Over 41.5 points"); the 50% crossing of the ladder is the market's median.
const kfair = m => fair({ bid: num(m.yes_bid_dollars), ask: num(m.yes_ask_dollars), last: num(m.last_price_dollars) });
const kmid = m => kfair(m).p;
const isTight = f => f.src === 'mid' && !f.wide;   // a two-sided book at most 10c wide; a wide mid or a last trade can be badly off
// Pool-adjacent-violators: the closest non-increasing sequence to ys (survival can only fall as the strike rises). One rung that is out
// of line is averaged with its neighbours; a running minimum instead dragged every later rung down to it.
function isotone(ys) {
  const blocks = [];
  for (const y of ys) {
    blocks.push({ s: y, n: 1 });
    while (blocks.length > 1 && blocks[blocks.length - 2].s / blocks[blocks.length - 2].n < blocks[blocks.length - 1].s / blocks[blocks.length - 1].n) { const b = blocks.pop(), a = blocks[blocks.length - 1]; a.s += b.s; a.n += b.n; }
  }
  return blocks.flatMap(b => new Array(b.n).fill(b.s / b.n));
}
const MIN_TIGHT = 3;
// pts: [[x, P(value > x), tight?]] -> x where P crosses 50% (null if the ladder never brackets it). Wide and last-trade rungs (tight
// === false) are dropped BEFORE the ladder is made monotone whenever at least MIN_TIGHT tight rungs remain: one stale rung used to move
// the implied total by a touchdown.
function ladderMedian(pts) {
  pts = pts.filter(p => p[0] != null && p[1] != null).sort((a, b) => a[0] - b[0]);
  const tight = pts.filter(p => p[2] !== false);
  if (tight.length >= MIN_TIGHT) pts = tight;
  const iso = isotone(pts.map(p => p[1]));
  pts = pts.map((p, i) => [p[0], iso[i]]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, p0] = pts[i - 1], [x1, p1] = pts[i];
    if (p0 >= 0.5 && p1 < 0.5) return x0 + (x1 - x0) * (p0 - 0.5) / (p0 - p1);
  }
  return null;
}
// Medians rounded to 0.5 (Kalshi strikes are x.5; a finer number would claim precision the ladder does not have).
function linesFromEvents(spreadMs, totalMs, awayK, homeK, asOf) {
  const sp = [];
  for (const m of spreadMs || []) {
    const team = (String(m.ticker).split('-').pop().match(/^[A-Z]+/) || [''])[0], x = num(m.floor_strike), f = kfair(m), p = f.p;
    if (x == null || p == null) continue;
    if (team === homeK) sp.push([x, p, isTight(f)]);            // P(home margin > x)
    else if (team === awayK) sp.push([-x, 1 - p, isTight(f)]);  // P(home margin > -x) ~ 1 - P(away wins by more than x)
  }
  const m0 = ladderMedian(sp);
  const t0 = ladderMedian((totalMs || []).map(m => { const f = kfair(m); return [num(m.floor_strike), f.p, isTight(f)]; }));
  const margin = m0 == null ? null : half(m0), total = t0 == null ? null : half(t0);
  const v = { margin, total, away: null, home: null, kind: 'median', asOf: asOf == null ? null : asOf, clamped: false };
  // one side is rounded and the other is the rest of the total, so the two always add up to it
  if (margin != null && total != null) { v.home = Math.min(total, half(Math.max(0, (total + margin) / 2))); v.away = total - v.home; }
  return margin == null && total == null ? null : v;
}
// The final score implied by the ladders can never be below the live score; applied when read, since the score moves between fetches.
function applyScore(v, g) {
  if (!v || g.state !== 'in' || v.home == null || v.away == null) return v;
  const home = Math.max(v.home, Number(g.home.score) || 0), away = Math.max(v.away, Number(g.away.score) || 0);
  // once a side is raised, the spread and total shown with it follow the raised scores (they used to stay, so a card could read
  // "implied spread -1" above "implied final 31 / 23")
  return home === v.home && away === v.away ? v : { ...v, home, away, margin: half(home - away), total: half(home + away), clamped: true };
}

// ---------- Kalshi player props ----------
const PROP_SERIES = [['KXNFLTD', 'TD'], ['KXNFLRECYDS', 'Rec yds'], ['KXNFLRSHYDS', 'Rush yds'], ['KXNFLPASSYDS', 'Pass yds'], ['KXNFLREC', 'Catches'], ['KXNFLPASSTDS', 'Pass TD'], ['KXNFLPASSINT', 'INT'], ['KXNFLFFPTS', 'Fantasy pts']];
const SLEEPER = 'KXNFLFFPTS';   // settles on Sleeper full-PPR scoring, not this league's: never compared with ESPN points
const BOX_STAT = { KXNFLTD: 'td', KXNFLRECYDS: 'recYds', KXNFLRSHYDS: 'rushYds', KXNFLPASSYDS: 'passYds', KXNFLREC: 'rec', KXNFLPASSTDS: 'passTd' };
// One Kalshi prop market -> the raw row propsForGame caches. `last` is the real last trade (null when there is none).
function propRow(m, ser, label) {
  const sub = String(m.yes_sub_title || ''), i = sub.lastIndexOf(':');
  if (i < 0) return null;
  const name = sub.slice(0, i).trim(), last = num(m.last_price_dollars), prev = num(m.previous_price_dollars);
  return { ser, label, name, key: norm(name), seg: String(m.ticker).split('-').slice(-2, -1)[0] || '', line: sub.slice(i + 1).trim(), strike: num(m.floor_strike),
    last: last > 0 ? last : null, prev: prev > 0 ? prev : null, prevBid: num(m.previous_yes_bid_dollars), prevAsk: num(m.previous_yes_ask_dollars), ask: num(m.yes_ask_dollars), bid: num(m.yes_bid_dollars), status: m.status, result: m.result || '', ticker: m.ticker, vol: num(m.volume_fp) };
}
const isFinal = m => m.status === 'finalized' || m.status === 'determined' || m.status === 'settled';
function strikeOf(m) {   // the stat must reach t
  const mm = String(m.line || '').match(/(\d+(?:\.\d+)?)\s*\+/);
  if (mm) return Number(mm[1]);
  if (m.strike != null && isFinite(m.strike)) return Math.floor(Number(m.strike)) + 1;
  return m.ser === 'KXNFLTD' ? 1 : null;
}
// The markets that belong to this player: same normalised name AND same team (ticker segment starts with the team code).
// Two different players are never merged: when several tickers share the name, only an exact match including Jr/III is kept.
function marketsOf(markets, p) {
  const team = p.g && p.g.ab ? kc(p.g.ab) : '', key = norm(p.full);
  // the defense's own ticker segment is the team code + DST; a player called "D. Stewart" on the same team (KCDSTEWART9) is not the defense
  if (p.pos === 'D/ST') return markets.filter(m => m.seg.startsWith(team) && (/^DST\d*$/.test(m.seg.slice(team.length)) || (key && m.key.endsWith(key))));
  let c = markets.filter(m => m.key === key && m.seg.startsWith(team));
  const segs = [...new Set(c.map(m => m.seg))];
  if (segs.length > 1) {
    const exact = segs.filter(s => c.some(m => m.seg === s && letters(m.name) === letters(p.full)));
    if (exact.length !== 1) return [];
    c = c.filter(m => m.seg === exact[0]);
  }
  return c;
}
// "Hit" means the market settled yes, or the game has started and the box score already meets the strike. A 99c price is not a hit.
// base (optional): the kickoff prices of this game's rungs, { [ticker]: { bid, ask, last } | null } (kickBase()). Once the game has started
// and at least one rung of an item has a kickoff price, the whole item is measured against kickoff (chgBase 'kickoff'; a rung without a
// kickoff price has chg null, never a 24 hour number in the same column). Before kickoff, or without any kickoff price, it stays 24 hours.
function pickProps(markets, p, base) {
  const started = !!p.g && (p.g.state === 'LIVE' || p.g.state === 'FINAL'), box = p.box || null;
  const mine = marketsOf(markets, p);
  const items = [];
  for (const [ser, label] of PROP_SERIES) {
    const ms = mine.filter(m => m.ser === ser).sort((a, b) => (a.strike || 0) - (b.strike || 0));
    if (!ms.length) continue;
    const sleeper = ser === SLEEPER;
    const kb = started && base && ms.some(m => base[m.ticker]) ? base : null, chgBase = kb ? 'kickoff' : 'prevClose';
    const ladder = ms.map(m => {
      const fin = isFinal(m), f = fair(m), t = strikeOf(m), bs = BOX_STAT[ser];
      const boxHit = !sleeper && started && !!box && !!bs && t != null && box[bs] != null && box[bs] >= t;
      // not for the touchdown prop: the box score counts rushing and receiving touchdowns only, and a return touchdown settles Yes
      const boxMiss = !sleeper && ser !== 'KXNFLTD' && !boxHit && p.g && p.g.state === 'FINAL' && !!box && !!bs && t != null && (box[bs] == null ? 0 : box[bs]) < t;   // final game, strike not reached
      const hit = (fin && m.result === 'yes') || boxHit, miss = (fin && m.result === 'no') || (boxMiss && !(fin && m.result === 'yes'));
      const r = fin && (m.result === 'yes' || m.result === 'no') ? { p: m.result === 'yes' ? 1 : 0, src: 'settled', wide: false } : boxHit ? { p: 1, src: 'box', wide: false } : boxMiss ? { p: 0, src: 'box', wide: false } : f;
      const k0 = kb && kb[m.ticker];
      const c = r !== f || (kb && !k0) ? { chg: null, chgKind: null }   // a settled or box-decided rung has no change
        : kb ? change({ ...m, prevBid: k0.bid, prevAsk: k0.ask, prev: k0.last }, f) : change(m, f);
      return { line: m.line, strike: m.strike, last: m.last, prev: m.prev, ask: m.ask, bid: m.bid, status: m.status, hit, miss, ticker: m.ticker,
        venue: 'Kalshi', p: r.p, src: r.src, wide: r.wide, chg: c.chg, chgKind: c.chgKind, chgBase, vol: m.vol == null ? null : m.vol, volUnit: 'contracts', asOf: m.asOf == null ? null : m.asOf, ...(sleeper ? { scoring: 'sleeper-ppr' } : {}) };
    });
    const open = ladder.filter(r => r.status === 'active' && !r.hit && !r.miss && r.p != null);
    const tight = open.filter(r => r.src === 'mid' && !r.wide);
    const main = (tight.length ? tight : open).slice().sort((a, b) => Math.abs(a.p - 0.5) - Math.abs(b.p - 0.5))[0];
    const hits = ladder.filter(r => r.hit);
    items.push({ ser, label, asOf: ladder.reduce((a, r) => (r.asOf != null && (a == null || r.asOf < a) ? r.asOf : a), null), ...(sleeper ? { scoring: 'sleeper-ppr' } : {}),
      main: main ? { ...main } : null,   // the chip is its ladder row: same price, same change, same baseline
      hit: hits.length ? hits[hits.length - 1].line : null, ladder });
  }
  return items;
}

// ---------- Polymarket ----------
const lc = s => String(s == null ? '' : s).trim().toLowerCase();
const arr = s => { try { const a = typeof s === 'string' ? JSON.parse(s) : s; return Array.isArray(a) ? a : []; } catch { return []; } };
// Index of the outcome naming this team (name, location, abbreviation or "location name"), or -1 when none or more than one does.
function outcomeIdx(outs, t) {
  const names = [t.name, t.loc, t.ab, kc(t.ab), t.loc && t.name ? t.loc + ' ' + t.name : ''].map(lc).filter(Boolean);
  const hits = outs.map((o, i) => (names.includes(lc(o)) ? i : -1)).filter(i => i >= 0);
  return hits.length === 1 ? hits[0] : -1;
}
function mapOutcomes(outs, g) {
  let ai = outcomeIdx(outs, g.away), hi = outcomeIdx(outs, g.home);
  if (ai < 0 && hi < 0) return null;
  if (outs.length === 2) { if (ai < 0) ai = 1 - hi; if (hi < 0) hi = 1 - ai; }
  return ai < 0 || hi < 0 || ai === hi ? null : { ai, hi };
}
const pmUsable = m => {
  const bid = num(m.bestBid), ask = num(m.bestAsk), vol = Number(m.volumeNum || m.volume || 0);
  return !m.closed && m.active !== false && m.acceptingOrders !== false && bid > 0 && ask != null && ask < 1 && ask >= bid && ask - bid <= WIDE + 1e-9 && vol > 0;
};
function pmRow(m, g) {
  const bid = num(m.bestBid), ask = num(m.bestAsk), outs = arr(m.outcomes), px = arr(m.outcomePrices).map(num);
  const q = String(m.question || ''), lm = /\(([+-]?\d+(?:\.\d+)?)\)\s*$/.exec(q) || /(\d+(?:\.\d+)?)\s*$/.exec(q);
  const line = num(m.line) != null ? num(m.line) : lm ? Number(lm[1]) : null;
  const map = mapOutcomes(outs, g), team = map ? (map.ai === 0 ? 'away' : map.hi === 0 ? 'home' : null) : null;
  return { q, px, outs, line, team, p: (bid + ask) / 2, bid, ask, vol: Number(m.volumeNum || m.volume || 0), src: 'mid', wide: false };
}
// Spread and total rows: only open, two-sided (<= 10c), traded markets; the one closest to 50% wins. In a live game a line more
// than 6 points away from the Kalshi-implied one (kl) is a dead market and is dropped before choosing.
function pmPick(ev, type, g, kl) {
  const rows = (ev.markets || []).filter(x => x.sportsMarketType === type && pmUsable(x)).map(x => pmRow(x, g));
  const live = g.state === 'in' && kl;
  const okRows = rows.filter(r => {
    if (!live || r.line == null) return true;
    if (type === 'totals') return kl.total == null || Math.abs(r.line - kl.total) <= 6;
    if (!r.team || kl.margin == null) return true;
    return Math.abs((r.team === 'home' ? -r.line : r.line) - kl.margin) <= 6;   // line belongs to outcome 0's team: -2.5 = favoured by 2.5
  });
  return okRows.sort((a, b) => Math.abs(a.p - 0.5) - Math.abs(b.p - 0.5) || b.vol - a.vol)[0] || null;
}
// Polymarket event -> what the app shows for the game; null when the outcomes cannot be matched to the two teams.
function pmGame(ev, g, kl) {
  const mk = ev.markets || [];
  const m = mk.find(x => x.sportsMarketType === 'moneyline') || mk.find(x => !x.sportsMarketType && mapOutcomes(arr(x.outcomes), g));
  if (!m) return null;
  const outs = arr(m.outcomes), map = mapOutcomes(outs, g);
  if (!map) return null;
  const px = arr(m.outcomePrices).map(num), toks = arr(m.clobTokenIds);
  const closed = !!m.closed || (g.state === 'post' && px.some(x => x != null && x >= 0.99));
  const bid = num(m.bestBid), ask = num(m.bestAsk);
  let f0 = fair({ bid, ask, last: num(m.lastTradePrice) });
  if (f0.p == null && px[0] != null) f0 = { p: px[0], src: 'last', wide: false };   // no book (closed market): Polymarket's own price
  const side = i => {
    if (f0.p == null) return { p: px[i] == null ? null : px[i], src: px[i] == null ? null : 'last', wide: false, bid: null, ask: null };
    return i === 0 ? { p: f0.p, src: f0.src, wide: f0.wide, bid, ask } : { p: 1 - f0.p, src: f0.src, wide: f0.wide, bid: ask == null ? null : 1 - ask, ask: bid == null ? null : 1 - bid };
  };
  const fa = side(map.ai), fh = side(map.hi);
  const ch = m.oneHourPriceChange != null ? Number(m.oneHourPriceChange) : null;
  const ch1h = !closed && ch != null && isFinite(ch) ? (map.ai === 1 ? -ch : ch) : null;
  return { away: fa.p, home: fh.p, slug: ev.slug, closed, tokAway: toks[map.ai], tokHome: toks[map.hi], vol: Number(m.volumeNum || m.volume || 0), ch1h, chg: ch1h, chgBase: '1h',
    fair: { away: fa, home: fh }, spread: pmPick(ev, 'spreads', g, kl), total: pmPick(ev, 'totals', g, kl) };
}
// Anytime-TD rows of the <game>-player-props event: name -> { bid, ask, vol }, only open two-sided books (spread <= 10c).
function pmTdFrom(ev) {
  const out = {};
  for (const m of (ev && ev.markets) || []) {
    if (m.sportsMarketType !== 'anytime_touchdowns' || m.closed || m.active === false || m.acceptingOrders === false) continue;
    const q = String(m.question || ''), i = q.indexOf(':');
    if (i < 0) continue;
    const bid = num(m.bestBid), ask = num(m.bestAsk);
    if (!(bid > 0) || ask == null || !(ask > bid) || ask >= 1 || ask - bid > WIDE + 1e-9) continue;
    out[norm(q.slice(0, i))] = { bid, ask, vol: Number(m.volumeNum || m.volume || 0) };
  }
  return out;
}
// The Polymarket anytime-TD quote as one more "1+" rung on a player's TD ladder (no ticker: there is no Kalshi market behind it;
// `slug` is the game's Polymarket event, for the link in the Venue column).
// Polymarket's other player lines: yards, catches and passing touchdowns as "O/U x.5" (several lines per player), and "2+ Touchdowns".
// Same gate as the anytime-TD price: an open market with a two-sided quote at most 10c wide, and the quote must be for Over / Yes
// (the first outcome). -> { [norm(name)]: [{ ser (the Kalshi series of the same stat), strike, line ("90+"), bid, ask, vol }] }
const PM_LINE = { passing_yards: 'KXNFLPASSYDS', rushing_yards: 'KXNFLRSHYDS', receiving_yards: 'KXNFLRECYDS', receptions: 'KXNFLREC', passing_touchdowns: 'KXNFLPASSTDS', two_plus_touchdowns: 'KXNFLTD' };
function pmLinesFrom(ev) {
  const out = {};
  for (const m of (ev && ev.markets) || []) {
    const ser = PM_LINE[m.sportsMarketType];
    if (!ser || m.closed || m.active === false || m.acceptingOrders === false) continue;
    const q = String(m.question || ''), i = q.indexOf(':');
    if (i < 0) continue;
    const strike = m.sportsMarketType === 'two_plus_touchdowns' ? 1.5 : num(m.line);
    if (strike == null || !(strike > 0) || Math.abs(strike * 2 % 2) !== 1) continue;   // half lines only: "O/U 89.5" is "90 or more"
    let o = m.outcomes;
    if (typeof o === 'string') { try { o = JSON.parse(o); } catch { o = null; } }
    if (!Array.isArray(o) || !/^(over|yes)$/i.test(String(o[0]))) continue;
    const bid = num(m.bestBid), ask = num(m.bestAsk);
    if (!(bid > 0) || ask == null || !(ask > bid) || ask >= 1 || ask - bid > WIDE + 1e-9) continue;
    const k = norm(q.slice(0, i));
    (out[k] || (out[k] = [])).push({ ser, strike, line: (Math.floor(strike) + 1) + '+', bid, ask, vol: Number(m.volumeNum || m.volume || 0) });
  }
  return out;
}
// One Polymarket quote as a rung of a prop ladder: q = { bid, ask, vol, line?, strike? } (the anytime-TD price when no line is given).
const pmTdRung = (q, slug) => ({ slug: slug || null, line: q.line || '1+', strike: q.strike == null ? 0.5 : q.strike, bid: q.bid, ask: q.ask, last: null, prev: null, status: 'active', hit: false, miss: false, ticker: null,
  venue: 'Polymarket', ...fair({ bid: q.bid, ask: q.ask }), chg: null, chgKind: null, chgBase: '1h', vol: q.vol == null ? null : q.vol, volUnit: 'usd' });

// ---------- chart candles ----------
// Mid of the bid/ask close when both exist, else the trade close; non-finite points are dropped (null).
function candle(x) {
  const ts = Number(x.end_period_ts) * 1000, pr = x.price || {};
  const last = num(pr.close_dollars != null ? pr.close_dollars : pr.previous_dollars);
  const bid = num(x.yes_bid && x.yes_bid.close_dollars), ask = num(x.yes_ask && x.yes_ask.close_dollars);
  const f = fair({ bid, ask, last });
  return !isFinite(ts) || f.p == null || !isFinite(f.p) ? null : [ts, f.p, bid, ask, num(x.volume_fp), last, f.src];
}

// Kickoff prices from Kalshi's batch candlesticks (GET markets/candlesticks?market_tickers=a,b: { markets: [{ market_ticker, candlesticks }] },
// at most 100 tickers): per ticker the book and last trade of the last candle that ended by kickoff. { [ticker]: { bid, ask, last } }.
function kickBase(d, kickMs) {
  const out = {};
  for (const m of (d && Array.isArray(d.markets) ? d.markets : [])) {
    const cs = (m && Array.isArray(m.candlesticks) ? m.candlesticks : []).filter(x => x && Number(x.end_period_ts) * 1000 <= kickMs + 60000);
    const x = cs.sort((a, b) => Number(a.end_period_ts) - Number(b.end_period_ts))[cs.length - 1];
    if (!x || !m.market_ticker) continue;
    const pr = x.price || {}, b = { bid: num(x.yes_bid && x.yes_bid.close_dollars), ask: num(x.yes_ask && x.yes_ask.close_dollars), last: num(pr.close_dollars != null ? pr.close_dollars : pr.previous_dollars) };
    if (fair(b).p != null) out[m.market_ticker] = b;
  }
  return out;
}

// Polymarket price history (data-api v2): { data: [{ timestamp (s), price, resolution_seconds }] } -> [[ms, p]], oldest first.
function pmHist(d) {
  return ((d && Array.isArray(d.data) ? d.data : [])).map(x => [Number(x && x.timestamp) * 1000, num(x && x.price)])
    .filter(x => isFinite(x[0]) && x[0] > 0 && x[1] != null && isFinite(x[1]) && x[1] >= 0 && x[1] <= 1).sort((a, b) => a[0] - b[0]);
}
// One chart line from two readings of the same market: the long one (hourly, since the market opened) up to where the fine one
// (minute by minute, the last hours) begins, then the fine one. Either may be empty.
function joinHist(long, fine) {
  const f = Array.isArray(fine) ? fine : [], l = Array.isArray(long) ? long : [];
  return f.length ? l.filter(x => x[0] < f[0][0]).concat(f) : l.slice();
}

module.exports = { fair, change, withFair, WIDE, WIDE_MAX, kc, num, norm, tickerDay, etDay, kalshiFor, kalshiSide, kmid, isotone, ladderMedian, linesFromEvents, applyScore,
  PROP_SERIES, propRow, pickProps, marketsOf, outcomeIdx, mapOutcomes, pmGame, pmPick, pmTdFrom, pmTdRung, pmLinesFrom, PM_LINE, candle, kickBase, pmHist, joinHist };
