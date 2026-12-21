// Unit tests for the free-agent rows (freeagents.js) and the D/ST model (dstproj.js). Run: node --test test/freeagents.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const FA = require('../freeagents');
const WXM = require('../weather');
const DST = require('../dstproj');
const MP = require('../mktproj');

// ESPN standard D/ST scoring, as league scoringItems
const ITEMS = [[89, 5], [90, 4], [91, 3], [92, 1], [121, 0], [122, 0], [123, -1], [124, -3], [125, -5], [99, 1], [95, 2], [96, 2], [98, 2], [97, 2], [93, 6], [101, 6], [102, 6], [103, 6], [104, 6],
  [128, 5], [129, 3], [130, 2], [131, 0], [132, -1], [133, -3], [134, -5], [135, -6], [136, -7], [53, 1], [42, 0.1], [24, 0.1], [25, 6], [43, 6], [3, 0.04], [4, 4]].map(([statId, points]) => ({ statId, points }));
// one D/ST's projected stats in ESPN's shape (tier ids carry probabilities)
const PR = { 89: 0.013, 90: 0.06, 91: 0.207, 92: 0.184, 121: 0.145, 122: 0.199, 123: 0.132, 124: 0.053, 125: 0.006, 93: 0.007, 94: 0.089, 95: 0.47, 96: 0.42, 97: 0.11, 98: 0.015, 99: 2.98, 100: 5.96,
  101: 0.012, 102: 0.014, 103: 0.059, 104: 0.03, 105: 0.122, 120: 20.5, 127: 329.6, 129: 0.028, 130: 0.24, 131: 0.222, 132: 0.231, 133: 0.159, 134: 0.08, 135: 0.031, 136: 0.0087 };
// a team-total ladder centred near `mu` points: P(score > x) falls with a logistic shape
const ladder = mu => [3.5, 7.5, 10.5, 14.5, 17.5, 20.5, 24.5, 28.5, 31.5, 35.5, 38.5, 42.5].map(x => ({ x, p: 1 / (1 + Math.exp((x - mu) / 5.5)) }));
const W = DST.weights(ITEMS);

test('dst weights: league points per stat, with the D/ST slot override winning', () => {
  assert.strictEqual(W[99], 1); assert.strictEqual(W[123], -1); assert.strictEqual(W[121], undefined);
  const w = DST.weights([{ statId: 99, points: 1, pointsOverrides: { 16: 1.5 } }, { statId: 95, points: 2 }]);
  assert.strictEqual(w[99], 1.5); assert.strictEqual(w[95], 2);
  assert.strictEqual(DST.weights(null), null); assert.strictEqual(DST.weights([]), null);
});

test('dst markets: team-total ladders by team code, settled rungs, and the game D/ST touchdown price', () => {
  const tt = [
    { ticker: 'KXNFLTEAMTOTAL-26DEC10MINNE-NE15', floor_strike: 14.5, yes_bid_dollars: '0.6000', yes_ask_dollars: '0.6100', last_price_dollars: '0.5900', status: 'active' },
    { ticker: 'KXNFLTEAMTOTAL-26DEC10MINNE-NE4', floor_strike: 3.5, status: 'finalized', result: 'yes' },
    { ticker: 'KXNFLTEAMTOTAL-26DEC10MINNE-MIN22', floor_strike: 21.5, yes_bid_dollars: '0.5200', yes_ask_dollars: '0.5500', status: 'active' },
    { ticker: 'KXNFLTEAMTOTAL-26DEC10MINNE-MIN43', floor_strike: 42.5, yes_bid_dollars: '0.0000', yes_ask_dollars: '0.9900', last_price_dollars: '0.0000', status: 'active' },   // empty book: no price
  ];
  const td = [{ ticker: 'KXNFLDSTTD-26DEC10MINNE-Y', floor_strike: 0.5, yes_bid_dollars: '0.1700', yes_ask_dollars: '0.2700', last_price_dollars: '0.2500', status: 'active' }];
  const m = DST.marketsFrom(tt, td);
  assert.deepStrictEqual(m.totals.NE.map(r => r.x), [3.5, 14.5]);
  assert.strictEqual(m.totals.NE[0].p, 1); assert.ok(Math.abs(m.totals.NE[1].p - 0.605) < 1e-9);
  assert.strictEqual(m.totals.MIN.length, 1);
  assert.ok(Math.abs(m.td.p - 0.22) < 1e-9);
  assert.strictEqual(DST.marketsFrom([], []).td, null);
});

test('dst score distribution: follows the ladder exactly at every strike and needs enough strikes', () => {
  const L = ladder(21), pm = DST.pmfFromLadder(L);
  assert.ok(Math.abs(pm.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  for (const r of L) { const s = pm.reduce((a, p, k) => a + (k > r.x ? p : 0), 0); assert.ok(Math.abs(s - r.p) < 1e-6, `P(>${r.x}) ${s} vs ${r.p}`); }
  assert.ok(pm[17] > pm[18] && pm[20] > pm[19], 'mass inside a step goes to the common football scores');
  assert.strictEqual(DST.pmfFromLadder(L.slice(0, 3)), null);
  assert.strictEqual(DST.pmfFromLadder([{ x: 3.5, p: 0.99 }, { x: 7.5, p: 0.99 }, { x: 10.5, p: 0.985 }, { x: 14.5, p: 0.99 }, { x: 40.5, p: 0.01 }]), null);
  const pm2 = DST.pmfFromMean(17.5), mean = pm2.reduce((a, p, k) => a + p * k, 0);
  assert.ok(Math.abs(mean - 17.5) < 0.05, 'the fallback distribution has the implied mean');
  // AN-12: and the spread the constant says (9.5 points; the score prior used to narrow it to about 7), except near zero where scores cannot go below 0
  const sdOf = pm => { const m = pm.reduce((a, p, k) => a + p * k, 0); return Math.sqrt(pm.reduce((a, p, k) => a + p * (k - m) ** 2, 0)); };
  for (const mu of [17.5, 21, 27, 35]) assert.ok(Math.abs(sdOf(DST.pmfFromMean(mu)) - 9.5) < 0.1, `sd at ${mu}: ${sdOf(DST.pmfFromMean(mu))}`);
  for (const mu of [4, 8]) { const pm = DST.pmfFromMean(mu); assert.ok(Math.abs(pm.reduce((a, p, k) => a + p * k, 0) - mu) < 0.06 && sdOf(pm) < 9.5, 'low totals keep their mean'); }
  assert.strictEqual(DST.pmfFromMean(null), null);
});

test('dst model: a weaker opponent means more points; parts add up; range brackets the mean', () => {
  const lo = DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(14) }), hi = DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(28) });
  assert.ok(lo.mean > hi.mean + 2, `${lo.mean} vs ${hi.mean}`);
  for (const m of [lo, hi]) {
    assert.ok(Math.abs(m.parts.reduce((a, p) => a + p.pts, 0) - m.mean) < 0.06);
    assert.ok(m.p10 <= m.mean && m.mean <= m.p90 && m.p90 - m.p10 > 4);
    assert.strictEqual(m.src, 'team total');
    assert.ok(Math.abs(m.tiers.reduce((a, t) => a + t.p, 0) - 1) < 0.01);
  }
  assert.ok(Math.abs(lo.oppPts - 14) < 1.5 && Math.abs(hi.oppPts - 28) < 1.5);
  // with the opponent expected to score what ESPN expects, the model lands near ESPN's own number
  const mid = DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(20.5) });
  assert.ok(Math.abs(mid.mean - mid.espn) < 1.2, `${mid.mean} vs ESPN ${mid.espn}`);
  assert.deepStrictEqual(DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(20.5) }), mid, 'same inputs, same numbers');
});

test('dst model: falls back to the spread/total score, and gives nothing without any market view or league weights', () => {
  const m = DST.project({ name: 'A D/ST', st: PR, w: W, implied: 17 });
  assert.strictEqual(m.src, 'spread/total'); assert.ok(Math.abs(m.oppPts - 17) < 0.2);
  assert.strictEqual(DST.project({ name: 'A D/ST', st: PR, w: W }), null);
  assert.strictEqual(DST.project({ name: 'A D/ST', st: PR, w: null, implied: 17 }), null);
  assert.strictEqual(DST.project({ name: 'A D/ST', st: {}, w: W, implied: 17 }), null);
});

test('dst model: the game D/ST touchdown market scales the touchdown part, split in ESPN proportion and capped', () => {
  const base = DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(20) });
  const td = k => DST.project({ name: 'A D/ST', st: PR, w: W, ladder: ladder(20), td: { p: k }, otherTd: 0.122 }).parts.find(p => p.key === 'td');
  assert.strictEqual(base.parts.find(p => p.key === 'td').src, 'espn');
  const even = td(1 - Math.exp(-0.244));   // the market agrees with ESPN's two defenses
  assert.strictEqual(even.src, 'market'); assert.ok(Math.abs(even.n - 0.122) < 0.006);
  assert.ok(td(0.4).n > even.n * 1.5);
  assert.ok(td(0.999).n <= 0.122 * 2.5 + 0.006, 'capped');
  assert.ok(Math.abs(td(0.2).pts - td(0.2).n * 6) < 0.02);
});

// ---------- free-agent rows ----------
const SEASON = 2026, SP = 14;
const entry = (id, name, pos, pro, o = {}) => ({ status: o.status || 'FREEAGENT', onTeamId: o.onTeamId || 0, waiverProcessDate: o.waiverAt,
  player: { id, fullName: name, defaultPositionId: pos, proTeamId: pro, injuryStatus: o.inj || 'ACTIVE', ownership: { percentOwned: o.own == null ? 12.34 : o.own, percentChange: 1.26 },
    stats: [
      { seasonId: SEASON, scoringPeriodId: SP, statSourceId: 1, statSplitTypeId: 1, appliedTotal: o.proj == null ? 9.5 : o.proj, stats: o.prStats || { 42: 45, 53: 4, 25: 0, 43: 0.3 }, appliedStats: o.prAp },
      { seasonId: SEASON, scoringPeriodId: 0, statSourceId: 0, statSplitTypeId: 0, appliedTotal: 80, appliedAverage: 8.04 },
      { seasonId: SEASON, scoringPeriodId: SP - 1, statSourceId: 0, statSplitTypeId: 1, appliedTotal: 3 },
      ...(o.act != null ? [{ seasonId: SEASON, scoringPeriodId: SP, statSourceId: 0, statSplitTypeId: 1, appliedTotal: o.act, stats: {} }] : []),
    ] } });
const G = { 1: { ab: 'AAA', gid: 'g1', state: 'PRE', frac: 1, vs: 'vs BBB', kick: 'Sun 1:00 PM', kickTs: 1 }, 2: { ab: 'BBB', gid: 'g1', state: 'PRE', frac: 1, vs: '@AAA', kick: 'Sun 1:00 PM', kickTs: 1 },
  3: { ab: 'CCC', gid: 'g2', state: 'FINAL', frac: 0, vs: 'vs DDD', kick: '' }, 4: { ab: 'DDD', gid: null, state: 'BYE', frac: 0, vs: 'bye', kick: '' } };
const prop = (name, team, ser, line, strike, bid, ask) => ({ ser, label: ser, name, key: name.toLowerCase().replace(/[^a-z]/g, ''), seg: team + 'X1', line, strike, last: null, prev: null, bid, ask, status: 'active', result: '', ticker: `${ser}-T-${team}X1-${strike}`, vol: 10, asOf: 1000 });
const PROPS = [
  ...[[30, 0.8], [40, 0.62], [50, 0.45], [60, 0.3], [80, 0.12]].map(([t, p]) => prop('Player A', 'AAA', 'KXNFLRECYDS', t + '+', t - 0.5, p - 0.02, p + 0.02)),
  ...[[3, 0.8], [4, 0.6], [5, 0.4], [6, 0.22]].map(([t, p]) => prop('Player A', 'AAA', 'KXNFLREC', t + '+', t - 0.5, p - 0.02, p + 0.02)),
  prop('Player A', 'AAA', 'KXNFLFFPTS', 'Over 11.5', 11.5, 0.44, 0.5),
  prop('Player B', 'AAA', 'KXNFLRECYDS', '40+', 39.5, 0.3, 0.34),   // one rung only: not enough for a market projection
];
const parse = xs => xs.map(e => FA.parse(e, SP, SEASON));
const ctxOf = (rows, extra = {}) => ({ rows, sp: SP, w: MP.weightsFrom({ scoringSettings: { scoringItems: ITEMS } }), scoringItems: ITEMS, gameOf: id => G[id], propsOf: g => (g.gid === 'g1' ? PROPS : null),
  dstOf: g => (g.gid === 'g1' ? { totals: { AAA: ladder(24), BBB: ladder(16) }, td: { p: 0.22 }, implied: null, asOf: 5 } : null), oppOf: g => (g.ab === 'AAA' ? 'BBB' : g.ab === 'BBB' ? 'AAA' : null),
  kc: ab => ab, teams: { 7: { abbrev: 'TMG', name: 'Team G' } }, myId: 7, starters: [], ...extra });
const viewOf = (rows, extra) => FA.view(ctxOf(rows, extra));

test('filter: asks for available players at the given slots, best projected this week first', () => {
  const f = FA.filter({ season: SEASON, sp: SP, slots: [2], limit: 30, avail: true }).players;
  assert.deepStrictEqual(f.filterStatus.value, ['FREEAGENT', 'WAIVERS']); assert.deepStrictEqual(f.filterSlotIds.value, [2]);
  assert.strictEqual(f.sortAppliedStatTotal.value, '11202614'); assert.strictEqual(f.limit, 30);
  assert.strictEqual(FA.filter({ season: SEASON, sp: SP, slots: [16], limit: 40, avail: false }).players.filterStatus, undefined);
});

test('parse: keeps this week and the season, drops unknown positions', () => {
  const r = FA.parse(entry(11, 'Player A', 3, 1, { status: 'WAIVERS', waiverAt: 123, inj: 'QUESTIONABLE', act: 4.2 }), SP, SEASON);
  assert.strictEqual(r.pos, 'WR'); assert.strictEqual(r.n, 'P. A'); assert.strictEqual(r.status, 'WAIVERS'); assert.strictEqual(r.waiverAt, 123);
  assert.strictEqual(r.pr.appliedTotal, 9.5); assert.strictEqual(r.a.appliedTotal, 4.2); assert.strictEqual(r.avg, 8.04); assert.strictEqual(r.own, 12.34); assert.strictEqual(r.out, false);
  assert.strictEqual(FA.parse(entry(12, 'Player P', 7, 1), SP, SEASON), null);
  assert.strictEqual(FA.parse({}, SP, SEASON), null);
  assert.strictEqual(FA.parse(entry(13, 'Player O', 2, 1, { inj: 'OUT' }), SP, SEASON).out, true);
});

test('view: market projection where Kalshi ladders allow it, ESPN otherwise, each labelled', () => {
  const v = viewOf(parse([entry(11, 'Player A', 3, 1), entry(12, 'Player B', 3, 1, { proj: 6 }), entry(13, 'Player C', 5, 1, { proj: 8 }), entry(14, 'Player D', 2, 3, { act: 14.2 }), entry(15, 'Player E', 2, 4), entry(16, 'Player F', 2, 1, { inj: 'OUT', proj: 7 })]));
  const by = Object.fromEntries(v.rows.map(x => [x.full, x]));
  const a = by['Player A'];
  assert.strictEqual(a.src, 'market'); assert.strictEqual(a.best, a.mkt.mean); assert.ok(a.mkt.p10 < a.mkt.mean && a.mkt.mean < a.mkt.p90);
  assert.deepStrictEqual(a.mkt.cov.sort(), ['Catches', 'Rec yds']); assert.strictEqual(a.mkt.asOf, 1000); assert.strictEqual(a.mkt.det, undefined);
  assert.strictEqual(a.ff, undefined, 'Kalshi\'s Sleeper-scored line is not a row field: it is one of his prop ladders, labelled as Sleeper\'s');
  assert.strictEqual(a.kickTs, 1, 'AM-02: a row carries its kickoff time, so the accuracy log can tell a stale reading');
  assert.strictEqual(by['Player B'].src, 'espn'); assert.strictEqual(by['Player B'].best, 6); assert.strictEqual(by['Player B'].mkt, undefined);
  assert.strictEqual(by['Player C'].src, 'espn');   // kicker
  assert.strictEqual(by['Player D'].src, 'final'); assert.strictEqual(by['Player D'].best, 14.2);
  assert.strictEqual(by['Player E'].src, 'bye'); assert.strictEqual(by['Player E'].best, 0);
  assert.strictEqual(by['Player F'].best, 0, 'a player listed out projects 0');
  assert.strictEqual(a.own, 12.3); assert.strictEqual(a.avg, 8); assert.strictEqual(a.status, 'FA');
  for (let i = 1; i < v.rows.length; i++) assert.ok(v.rows[i - 1].best >= v.rows[i].best, 'sorted by the headline number');
});

test('view: every D/ST gets the model before kickoff, rostered ones are marked and never offered as an add', () => {
  const v = viewOf(parse([entry(-16001, 'Aaa D/ST', 16, 1, { prStats: PR, proj: 6.1 }), entry(-16002, 'Bbb D/ST', 16, 2, { prStats: PR, proj: 6.1, onTeamId: 7, status: 'ONTEAM' }), entry(-16003, 'Ccc D/ST', 16, 3, { prStats: PR, act: 9 }), entry(21, 'Player R', 2, 1, { onTeamId: 3 })]));
  assert.strictEqual(v.rows.length, 0, 'a rostered skill player is not a free agent');
  const a = v.dst.find(x => x.ab === 'AAA'), b = v.dst.find(x => x.ab === 'BBB'), c = v.dst.find(x => x.ab === 'CCC');
  assert.strictEqual(a.src, 'model'); assert.strictEqual(a.model.opp, 'BBB'); assert.strictEqual(a.model.src, 'team total'); assert.strictEqual(a.model.tdP, 0.22); assert.strictEqual(a.model.asOf, 5);
  assert.ok(a.best > b.best, 'the defense facing the lower team total projects higher');
  assert.strictEqual(a.status, 'FA'); assert.strictEqual(b.status, 'T'); assert.strictEqual(b.owner, 'TMG'); assert.strictEqual(b.mine, true);
  assert.strictEqual(c.src, 'final'); assert.strictEqual(c.model, undefined);
  assert.ok(a.head.endsWith('/aaa.png'));
  const noMk = viewOf(parse([entry(-16001, 'Aaa D/ST', 16, 1, { prStats: PR, proj: 6.1 })]), { dstOf: () => null }).dst[0];
  assert.strictEqual(noMk.src, 'espn'); assert.strictEqual(noMk.best, 6.1);
});

test('view: "vs your starter" compares with the weakest eligible starter who has not kicked off', () => {
  const starters = [{ id: 1, n: 'S. One', pid: 3, slot: 4, slotName: 'WR', state: 'PRE', val: 12 }, { id: 2, n: 'S. Two', pid: 2, slot: 23, slotName: 'FLEX', state: 'PRE', val: 7.5 }, { id: 3, n: 'S. Three', pid: 3, slot: 4, slotName: 'WR', state: 'FINAL', val: 1 },
    { id: 4, n: 'S. Qb', pid: 1, slot: 0, slotName: 'QB', state: 'PRE', val: 18 }, { id: -16002, n: 'Bbb D/ST', pid: 16, slot: 16, slotName: 'D/ST', state: 'PRE', val: 5 }];
  const v = viewOf(parse([entry(12, 'Player B', 3, 1, { proj: 9 }), entry(13, 'Player C', 5, 1), entry(14, 'Player D', 3, 3, { act: 14.2 }), entry(-16001, 'Aaa D/ST', 16, 1, { prStats: PR }), entry(-16002, 'Bbb D/ST', 16, 2, { prStats: PR, onTeamId: 7 })]), { starters });
  const by = Object.fromEntries([...v.rows, ...v.dst].map(x => [x.full, x]));
  assert.deepStrictEqual(by['Player B'].up, { d: 1.5, n: 'S. Two', slot: 'FLEX', val: 7.5 });
  assert.strictEqual(by['Player C'].up, undefined, 'no kicker slot in this lineup');
  assert.strictEqual(by['Player D'].up, undefined, 'his game is over');
  const d = by['Aaa D/ST'];
  assert.strictEqual(d.up.n, 'Bbb D/ST'); assert.strictEqual(d.up.val, by['Bbb D/ST'].best, 'my own D/ST is valued by the same model');
  assert.strictEqual(by['Bbb D/ST'].up, undefined);
});

test('view: an empty lineup slot or a starter on bye counts as 0, and the own-position slot wins a tie with a flex', () => {
  const starters = [{ id: 2, n: 'S. Two', pid: 2, slot: 23, slotName: 'FLEX', state: 'PRE', val: 13.4 }, { id: null, n: '', pid: null, slot: 6, slotName: 'TE', state: 'PRE', val: 0, empty: true },
    { id: 5, n: 'S. Bye', pid: 5, slot: 17, slotName: 'K', state: 'BYE', val: 0 }, { id: null, n: '', pid: null, slot: 23, slotName: 'FLEX', state: 'PRE', val: 0, empty: true }];
  const v = viewOf(parse([entry(31, 'Player T', 4, 1, { proj: 8 }), entry(32, 'Player K', 5, 1, { proj: 7 }), entry(33, 'Player W', 3, 1, { proj: 5 })]), { starters });
  const by = Object.fromEntries(v.rows.map(x => [x.full, x]));
  assert.deepStrictEqual(by['Player T'].up, { d: 8, n: '', slot: 'TE', val: 0, empty: true });
  assert.deepStrictEqual(by['Player K'].up, { d: 7, n: 'S. Bye', slot: 'K', val: 0, bye: true });
  assert.deepStrictEqual(by['Player W'].up, { d: 5, n: '', slot: 'FLEX', val: 0, empty: true });
});

test('player: a free agent as a full player object, with the market math next to ESPN stat by stat', () => {
  const rows = parse([entry(11, 'Player A', 3, 1, { prAp: { 42: 4.5, 53: 4, 43: 1.8 }, proj: 10.3 }), entry(12, 'Player B', 3, 1, { proj: 6, status: 'WAIVERS' })]);
  const { p, items } = FA.player(ctxOf(rows), 11);
  assert.strictEqual(p.id, 11); assert.strictEqual(p.pos, 'WR'); assert.strictEqual(p.g.ab, 'AAA'); assert.strictEqual(p.proj, 10.3); assert.strictEqual(p.live, 10.3);
  assert.deepStrictEqual(p.fa, { status: 'FA', owner: '' });
  assert.ok(items.some(i => i.ser === 'KXNFLRECYDS') && items.some(i => i.ser === 'KXNFLFFPTS'), 'his Kalshi props come along for the page');
  const d = p.mkt.det, yds = d.stats.find(s => s.key === 'recYds'), rec = d.stats.find(s => s.key === 'rec');
  assert.strictEqual(yds.espn, 4.5); assert.strictEqual(yds.espnN, 45); assert.strictEqual(rec.espn, 4); assert.strictEqual(rec.espnN, 4);
  const sum = d.stats.reduce((a, s) => a + s.pts, 0) + d.rest.pts;
  assert.ok(Math.abs(sum - p.mkt.mean) < 0.11, 'priced stats plus the rest add up to the headline');
  assert.ok(Math.abs(d.stats.reduce((a, s) => a + s.espn, 0) + d.rest.pts - 10.3) < 0.11, 'the ESPN column adds up to ESPN\u2019s projection');
  const b = FA.player(ctxOf(rows), 12);
  assert.strictEqual(b.p.mkt, undefined); assert.strictEqual(b.p.fa.status, 'W');
  assert.strictEqual(FA.player(ctxOf(rows), 999), null);
});

test('player: a D/ST carries the model with ESPN alongside each part and the team-total prices behind it', () => {
  const rows = parse([entry(-16001, 'Aaa D/ST', 16, 1, { prStats: PR, proj: 6.1 }), entry(-16002, 'Bbb D/ST', 16, 2, { prStats: PR, proj: 6.1, onTeamId: 7, status: 'ONTEAM' })]);
  const { p } = FA.player(ctxOf(rows), -16001), m = p.model;
  assert.strictEqual(p.pos, 'D/ST'); assert.strictEqual(m.opp, 'BBB'); assert.strictEqual(m.tdP, 0.22);
  assert.ok(m.ladder.length >= 6 && m.ladder.every(r => r.p >= 0 && r.p <= 1));
  assert.ok(m.parts.every(x => typeof x.espn === 'number'));
  for (const k of ['sack', 'to', 'other']) { const x = m.parts.find(q => q.key === k); assert.strictEqual(x.pts, x.espn, k + ' is ESPN by construction'); }
  assert.ok(m.tiers.every(t => typeof t.espn === 'number'));
  assert.strictEqual(FA.player(ctxOf(rows), -16002).p.fa.owner, 'Team G');
  assert.strictEqual(FA.player(ctxOf(rows, { dstOf: () => null }), -16001).p.model, undefined);
});

// ---- December 2026 audit: the live D/ST model and the one projection rule ----
const LP = require('../liveproj');
test('AN-02/SW-05: a live D/ST on 20 in a 0-0 game is not "20 + the pre-game projection for the time left"', () => {
  // ESPN standard scoring: shutout tier +5 banked, 15 from sacks and takeaways; second quarter, 0-0
  const o = { name: 'A D/ST', w: W, act: 20, ap: { 89: 5, 128: 5, 99: 4, 95: 4, 96: 2 }, ast: { 120: 0, 127: 60, 99: 4 }, st: PR, frac: 0.6, oppNow: 0 };
  const m = DST.projectLive(o), old = 20 + 6.4 * 0.6;
  assert.strictEqual(m.banked, 10, 'sacks and takeaways already scored are kept');
  assert.ok(m.pa < 5 && m.ya < 5, 'the shutout and yards bonuses are expected to shrink');
  assert.ok(m.mean < 20 && m.mean > 10 && m.mean < old - 4, `mean ${m.mean}`);
  assert.ok(m.p10 <= m.mean && m.mean <= m.p90);
  assert.ok(Math.abs(m.oppPts - 0.6 * 20.5) < 0.2, 'opponent expected to add its projection x time left');
  // the market-implied final score replaces ESPN's when given; a stronger opponent means fewer points
  const hi = DST.projectLive({ ...o, oppFinal: 27 });
  assert.strictEqual(hi.oppSrc, 'market'); assert.strictEqual(hi.oppPts, 27); assert.ok(hi.mean < m.mean);
  assert.strictEqual(DST.projectLive({ ...o, w: null }), null);
});
test('AN-02: the live D/ST model is continuous at kickoff and exact at the whistle', () => {
  const pre = DST.project({ name: 'A D/ST', st: PR, w: W, implied: 20.5 });
  const kick = DST.projectLive({ name: 'A D/ST', w: W, act: 10, ap: { 89: 5, 128: 5 }, ast: { 120: 0, 127: 0 }, st: PR, frac: 1, oppNow: 0 });
  assert.ok(Math.abs(kick.mean - pre.mean) < 1.5, `kickoff ${kick.mean} vs pre-game ${pre.mean}`);
  const end = DST.projectLive({ name: 'A D/ST', w: W, act: 7, ap: { 122: 0, 131: 0, 99: 3, 95: 4 }, ast: { 120: 24, 127: 320 }, st: PR, frac: 0, oppNow: 24 });
  assert.strictEqual(end.mean, 7); assert.strictEqual(end.p10, 7); assert.strictEqual(end.p90, 7);
  // without ESPN's per-stat points the banked tier comes from the score
  const noAp = DST.projectLive({ name: 'A D/ST', w: W, act: 7, ap: null, ast: {}, st: PR, frac: 0, oppNow: 24 });
  assert.ok(Math.abs(noAp.mean - 7) < 0.01, String(noAp.mean));
  const rem = DST.pmfRemaining(12);
  assert.ok(Math.abs(rem.reduce((a, p, k) => a + p * k, 0) - 12) < 0.01); assert.ok(rem[1] === 0 && rem[7] > rem[3]);
});
test('SW-05: one projection rule for players and teams (liveproj)', () => {
  const g = (state, frac) => ({ state, frac });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 4, proj: 10, g: g('LIVE', 0.5) }), { live: 9, src: 'live' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 0, proj: 10, g: g('PRE', 1) }), { live: 10, src: 'espn' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 0, proj: 10, out: true, g: g('PRE', 1) }), { live: 0, src: 'espn' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 12.5, proj: 10, g: g('FINAL', 0) }), { live: 12.5, src: 'final' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'D/ST', act: 0, proj: 6, g: g('BYE', 0) }), { live: 0, src: 'bye' });
  const d = LP.playerLive({ pos: 'D/ST', name: 'A D/ST', act: 20, proj: 6.4, g: { state: 'LIVE', frac: 0.6, oppPts: 0 }, dst: { w: W, ap: { 89: 5, 128: 5 }, ast: { 120: 0 }, st: PR } });
  assert.strictEqual(d.src, 'model'); assert.ok(d.live < 20 && d.model.live);
  // league scoring not loaded: a blend that is right at kickoff and at the whistle, never "so far + all of what is left"
  const nb = LP.playerLive({ pos: 'D/ST', act: 20, proj: 6, g: g('LIVE', 0.5), dst: { w: null } });
  assert.deepStrictEqual(nb, { live: 13, src: 'live' });
  // a team is the sum of its starters, plus points ESPN's team total has that the rows do not yet
  assert.strictEqual(LP.teamLive([{ live: 9, act: 4 }, { live: 10, act: 0 }], 4), 19);
  assert.strictEqual(LP.teamLive([{ live: 9, act: 4 }, { live: 10, act: 0 }], 6), 21);
  assert.strictEqual(LP.teamLive([{ live: 9, act: 4 }], null), 9);
});
// ---- Round 3 wave 1: projections ----
test('AS-01 / MC-03 / LD-01: a starter ruled out, or done by the market\'s reading, counts only his points so far once his game is on', () => {
  const g = (state, frac) => ({ state, frac });
  // ESPN's OUT: 0 before kickoff (as before), his points so far and nothing more once the game is under way (was 0 -> 12.8 at kickoff)
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', out: true, act: 0, proj: 14.2, g: g('PRE', 1) }), { live: 0, src: 'espn' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', out: true, act: 0, proj: 14.2, g: g('LIVE', 0.9) }), { live: 0, src: 'live' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', out: true, act: 5.1, proj: 16.85, g: g('LIVE', 0.36) }), { live: 5.1, src: 'live' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', out: true, act: 5.1, proj: 16.85, g: g('FINAL', 0) }), { live: 5.1, src: 'final' });
  // the market prices nothing more (mktproj.marketDone): the same number, flagged as the market's reading; ESPN's OUT wins the label
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', done: true, act: 5.1, proj: 16.85, g: g('LIVE', 0.36) }), { live: 5.1, src: 'live', done: 'market' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', done: true, out: true, act: 5.1, proj: 16.85, g: g('LIVE', 0.36) }), { live: 5.1, src: 'live' });
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', done: false, act: 5.1, proj: 10, g: g('LIVE', 0.5) }), { live: 10.1, src: 'live' });
  // a D/ST is never "out": its live model keeps running
  const d = LP.playerLive({ pos: 'D/ST', out: true, name: 'A D/ST', act: 20, proj: 6.4, g: { state: 'LIVE', frac: 0.6, oppPts: 0 }, dst: { w: W, ap: { 89: 5, 128: 5 }, ast: { 120: 0 }, st: PR } });
  assert.strictEqual(d.src, 'model');
  // and the team total loses the phantom remainder
  const rows = [{ live: 5.1, act: 5.1 }, { live: 20, act: 10 }];
  assert.strictEqual(LP.teamLive(rows, 15.1), 25.1);
});
test('test-quality L1 / L2: an unknown share of the game left counts the whole projection; a lagging team total never drops below its rows', () => {
  assert.deepStrictEqual(LP.playerLive({ pos: 'WR', act: 2, proj: 10, g: { state: 'LIVE' } }), { live: 12, src: 'live' });
  assert.strictEqual(LP.teamLive([{ live: 9, act: 4 }, { live: 10, act: 3 }], 5), 19);   // ESPN's 5 lags the rows' 7: the rows count
  assert.strictEqual(LP.teamLive([{ live: 9, act: 4 }, { live: 10, act: 3 }], 7), 19);
});
test('AS-02 / AS-05: a player\'s spread is the calibrated pre-game one at kickoff, shrinks with the square root of the time left, and a live D/ST takes its model range', () => {
  const sd = (rem, state, frac, x = {}) => LP.playerSd({ rem, g: { state, frac }, ...x });
  // before kickoff (and at frac 1) exactly the old rule 0.5 x rem + 2.5: the calibration measured on 204 settled players is kept
  for (const r of [0.5, 6, 14, 25]) { assert.strictEqual(sd(r, 'PRE', 1), 0.5 * r + 2.5); assert.strictEqual(sd(r, 'LIVE', 1), 0.5 * r + 2.5); }
  // in a game: (0.5 x full-game projection + 2.5) x sqrt(frac), the full-game projection being rem / frac
  for (const f of [0.75, 0.5, 0.25, 0.1, 0.01, 0.002]) assert.ok(Math.abs(sd(14 * f, 'LIVE', f) - (0.5 * 14 + 2.5) * Math.sqrt(f)) < 1e-9, 'frac ' + f);
  // shrinking with the clock, never jumping: strictly down as frac falls, and small at the end (30 s left: under 1 point)
  let prev = Infinity; for (let f = 1; f > 0.001; f *= 0.8) { const v = sd(14 * f, 'LIVE', f); assert.ok(v < prev); prev = v; }
  assert.ok(sd(14 * 30 / 3600, 'LIVE', 30 / 3600) < 1);
  // nothing left: done, on bye, out (rem 0), frac 0
  assert.strictEqual(sd(5, 'FINAL', 0), 0); assert.strictEqual(sd(5, 'BYE', 0), 0); assert.strictEqual(sd(0, 'LIVE', 0.5), 0); assert.strictEqual(sd(3, 'LIVE', 0), 0);
  assert.strictEqual(LP.playerSd(null), 0);
  // a live D/ST whose model mean is below its points so far (rem 0) still has its range: (P90 - P10) / 2.563 (AS-05)
  const dst = { rem: 0, liveSrc: 'model', liveModel: { mean: 11, p10: 7.1, p90: 15.1 }, g: { state: 'LIVE', frac: 0.4 } };
  assert.ok(Math.abs(LP.playerSd(dst) - 8 / 2.5632) < 1e-9);
  assert.strictEqual(LP.playerSd({ ...dst, liveModel: { mean: 11, p10: null, p90: null }, rem: 2 }), (0.5 * 2 / 0.4 + 2.5) * Math.sqrt(0.4), 'no range: the rem rule');
});
test('AS-07: a live D/ST before ESPN posts its stat line is not charged the tier it has not scored', () => {
  const pre = DST.project({ name: 'A D/ST', st: PR, w: W, implied: 20.5 });
  for (const frac of [1, 0.98]) {
    const m = DST.projectLive({ name: 'A D/ST', w: W, act: 0, ap: null, ast: {}, st: PR, frac, oppNow: 0 });
    assert.strictEqual(m.banked, 0, 'nothing banked, nothing taken out');
    assert.ok(Math.abs(m.mean - pre.mean) < 1.5, `kickoff without a stat line ${m.mean} vs pre-game ${pre.mean} (was about -10 here, -20 in a 20-point-shutout league)`);
    assert.ok(m.p10 > -5, 'no deep negative floor: ' + m.p10);
  }
  // once ESPN has a line (or points), the tier in it is taken out as before
  const posted = DST.projectLive({ name: 'A D/ST', w: W, act: 10, ap: { 89: 5, 128: 5 }, ast: { 120: 0, 127: 0 }, st: PR, frac: 0.98, oppNow: 0 });
  assert.strictEqual(posted.banked, 0);
  const pts = DST.projectLive({ name: 'A D/ST', w: W, act: 7, ap: null, ast: {}, st: PR, frac: 0, oppNow: 24 });
  assert.ok(Math.abs(pts.mean - 7) < 0.01, 'points without a stat line: the banked tier still comes from the score');
});
test('FT-07: free-agent rows in progress are labelled as the app\'s estimate or the D/ST model, never "ESPN"', () => {
  const live = { 1: { ...G[1], state: 'LIVE', frac: 0.5, oppPts: 3 }, 2: { ...G[2], state: 'LIVE', frac: 0.5, oppPts: 0 } };
  const rows = parse([entry(21, 'Player K', 5, 1, { act: 4 }), entry(-16001, 'AAA D/ST', 16, 1, { act: 12 })]);
  const v = FA.view(ctxOf(rows, { gameOf: id => live[id], propsOf: () => null }));
  const k = v.rows.find(x => x.id === 21), dst = v.dst.find(x => x.id === -16001);
  assert.strictEqual(k.src, 'live'); assert.strictEqual(k.best, Math.round((4 + k.espn * 0.5) * 10) / 10);
  assert.strictEqual(dst.src, 'model'); assert.ok(dst.model.live && dst.model.p10 <= dst.best && dst.best <= dst.model.p90);
  assert.ok(dst.best < 12 + dst.espn * 0.5, 'not points so far + ESPN x time left');
  const pl = FA.player(ctxOf(rows, { gameOf: id => live[id], propsOf: () => null }), -16001).p;
  assert.strictEqual(pl.liveSrc, 'model'); assert.strictEqual(pl.live, pl.liveModel.mean);
});
test('AN-11: a free agent priced on touchdowns only is not tagged "market"', () => {
  const tdProps = [[1, 0.3], [2, 0.05]].map(([t, p]) => prop('Player T', 'AAA', 'KXNFLTD', t + '+', t - 0.5, p - 0.01, p + 0.01));
  const rows = parse([entry(31, 'Player T', 3, 1, { proj: 10.8, prStats: { 42: 48, 53: 4.2, 43: 0.3 }, prAp: { 42: 4.8, 53: 4.2, 43: 1.8 } }), entry(11, 'Player A', 3, 1)]);
  const v = FA.view(ctxOf(rows, { propsOf: g => (g.gid === 'g1' ? [...PROPS, ...tdProps] : null) }));
  const t = v.rows.find(x => x.id === 31), a = v.rows.find(x => x.id === 11);
  assert.strictEqual(t.src, 'partial'); assert.strictEqual(t.mkt.tdOnly, true); assert.strictEqual(t.mkt.quality, 'thin');
  assert.ok(t.mkt.p90 - t.mkt.p10 > 8, 'the range is not touchdown variance alone');
  assert.strictEqual(a.src, 'market');
});

// ---------- December 2026 audit, package D ----------
test('RL-07 / NF-02: the D/ST simulation runs once per change of its inputs, not on every build of the view', () => {
  const o = () => ({ name: 'Memo D/ST', st: { ...PR }, espn: 6.4, w: { ...W }, ladder: ladder(21).map(r => ({ ...r })), td: { p: 0.2 }, otherTd: 0.1 });
  const a = DST.project(o()), b = DST.project(o());
  assert.strictEqual(a, b, 'equal inputs (fresh objects) give the very same result object');
  const moved = o(); moved.ladder[5].p += 0.03;
  const c = DST.project(moved);
  assert.notStrictEqual(c, a); assert.notStrictEqual(c.mean, undefined);
  assert.notStrictEqual(DST.project({ ...o(), td: { p: 0.3 } }), a, 'the touchdown price is an input');
  assert.notStrictEqual(DST.project({ ...o(), st: { ...PR, 99: 4 } }), a, 'ESPN\'s projected stats are an input');
  // a full slate: the second build of the same view must be far cheaper than the first
  const rows = parse(Array.from({ length: 32 }, (_, i) => entry(-17000 - i, `Slate${i} D/ST`, 16, 1 + (i % 2), { prStats: { ...PR, 99: 2 + i / 10 }, proj: 6 })));
  const t0 = process.hrtime.bigint(); const v1 = viewOf(rows);
  const t1 = process.hrtime.bigint(); const v2 = viewOf(rows);
  const t2 = process.hrtime.bigint();
  assert.deepStrictEqual(v2, v1);
  assert.ok(Number(t2 - t1) < Number(t1 - t0) / 4, `second build ${Number(t2 - t1) / 1e6} ms vs first ${Number(t1 - t0) / 1e6} ms`);
});

test('FT-12: list rows carry the short D/ST model; the parts, tiers and ladder travel only with the open page', () => {
  const rows = parse([entry(-16001, 'Aaa D/ST', 16, 1, { prStats: PR, proj: 6.1 })]);
  const m = viewOf(rows).dst[0].model;
  assert.deepStrictEqual(Object.keys(m).sort(), ['asOf', 'mean', 'opp', 'oppPts', 'p10', 'p90', 'src', 'tdP', 'tdSrc']);
  const full = FA.player(ctxOf(rows), -16001).p.model;
  assert.strictEqual(full.mean, m.mean); assert.ok(full.parts.length && full.tiers.length && full.ladder.length);
});

test('SH-10: team-total prices keep their source and wide flag, and an out-of-order price shows the value the model used', () => {
  const mk = (n, bid, ask, last) => ({ ticker: `KXNFLTEAMTOTAL-26DEC13AAABBB-BBB${n}`, floor_strike: n - 0.5, yes_bid_dollars: bid, yes_ask_dollars: ask, last_price_dollars: last, status: 'active' });
  const { totals } = DST.marketsFrom([mk(4, '0.90', '0.92'), mk(8, '0.80', '0.82'), mk(11, '0.60', '0.90'), mk(15, '', '', '0.55'), mk(18, '0.40', '0.42'), mk(21, '0.30', '0.32'), mk(25, '0.01', '0.03'), mk(29, '0.08', '0.10')], []);
  const by = Object.fromEntries(totals.BBB.map(r => [r.x, r]));
  assert.strictEqual(by[3.5].src, 'mid'); assert.strictEqual(by[3.5].wide, false);
  assert.strictEqual(by[10.5].wide, true, 'a 30-cent book is flagged');
  assert.strictEqual(by[14.5].src, 'last', 'no quote: the last trade, said so');
  const m = DST.project({ name: 'Aaa D/ST', st: PR, espn: 6, w: W, ladder: totals.BBB });
  const lad = Object.fromEntries(m.ladder.map(r => [r.x, r]));
  assert.strictEqual(lad[14.5].src, 'last'); assert.strictEqual(lad[10.5].wide, true);
  assert.strictEqual(lad[3.5].fit, undefined, 'a price in order has no second value');
  assert.ok(lad[24.5].p < lad[28.5].p, 'the raw prices are out of order here');
  assert.ok(lad[24.5].fit != null && Math.abs(lad[24.5].fit - lad[28.5].fit) < 1e-9, 'and both show the pooled value the model used');
});

test('CO-13: positions and player-pool requests follow the league\'s lineup slots', () => {
  assert.strictEqual(FA.positions(null), null);
  assert.deepStrictEqual(FA.positions({ 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 7, 21: 1 }), ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST']);
  assert.deepStrictEqual(FA.positions({ 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 0, 17: 0, 20: 7 }), ['QB', 'RB', 'WR', 'TE']);
  assert.deepStrictEqual(FA.positions({ 7: 1, 20: 7 }), ['QB', 'RB', 'WR', 'TE'], 'an OP slot holds all four');
  assert.deepStrictEqual(FA.positions({ 3: 2, 17: 1 }), ['RB', 'WR', 'K']);
  assert.strictEqual(FA.positions({ 20: 7, 21: 1 }), null, 'bench and IR say nothing');
  assert.strictEqual(FA.requests(null).length, 6);
  assert.deepStrictEqual(FA.requests({ 0: 1, 2: 2, 4: 2, 6: 1, 16: 0, 17: 0 }).map(q => q.slots[0]), [0, 2, 4, 6]);
  const dst = FA.requests({ 16: 1 }); assert.deepStrictEqual(dst, [{ slots: [16], limit: 40, avail: false }]);
});

test('TB-01: "vs your starter" is measured against my best lineup, bench included, and names who would be pushed out', () => {
  // my RB starter is on bye; my bench RB (14.8) takes his slot before any free agent, and my bench WR (18.5) beats my WR starter (13.5)
  const starters = [{ id: 1, n: 'S. Bye', pid: 2, slot: 2, slotName: 'RB', state: 'BYE', val: 0 }, { id: 2, n: 'S. Wr', pid: 3, slot: 4, slotName: 'WR', state: 'PRE', val: 13.5 },
    { id: 3, n: 'S. Flex', pid: 2, slot: 23, slotName: 'FLEX', state: 'PRE', val: 11 }];
  const bench = [{ id: 4, n: 'B. Rb', pid: 2, state: 'PRE', val: 14.8, el: [2, 23] }, { id: 5, n: 'B. Wr', pid: 3, state: 'PRE', val: 18.5, el: [4, 23] }, { id: 6, n: 'B. Out', pid: 3, state: 'PRE', val: 30, out: true, el: [4, 23] },
    { id: 7, n: 'B. Live', pid: 3, state: 'LIVE', val: 25, el: [4, 23] }];
  const fa = parse([entry(51, 'Player R', 2, 1, { proj: 13 }), entry(52, 'Player W', 3, 1, { proj: 12 }), entry(53, 'Player X', 3, 1, { proj: 16 })]);
  const by = Object.fromEntries(viewOf(fa, { starters, bench }).rows.map(x => [x.full, x]));
  // best lineup: B. Wr 18.5, B. Rb 14.8, S. Wr 13.5 (S. Flex 11 and the bye starter sit); the weakest of it is S. Wr at 13.5
  assert.deepStrictEqual(by['Player R'].up, { d: -0.5, n: 'S. Wr', slot: 'WR', val: 13.5 }, 'a 13-point RB would not start: my bench RB fills the bye slot first');
  assert.deepStrictEqual(by['Player W'].up, { d: -1.5, n: 'S. Wr', slot: 'WR', val: 13.5 });
  assert.deepStrictEqual(by['Player X'].up, { d: 2.5, n: 'S. Wr', slot: 'WR', val: 13.5 });
  // without the bench (the old rule) the RB would have been "+13.0 over S. Bye (bye)"
  assert.deepStrictEqual(viewOf(fa, { starters }).rows.find(x => x.full === 'Player R').up, { d: 13, n: 'S. Bye', slot: 'RB', val: 0, bye: true });
  // the one pushed out can be a bench player who belongs in the best lineup: named by the slot he would fill
  const st2 = [{ id: 1, n: 'S. Bye', pid: 2, slot: 2, slotName: 'RB', state: 'BYE', val: 0 }];
  const up2 = viewOf(parse([entry(51, 'Player R', 2, 1, { proj: 15 })]), { starters: st2, bench: [bench[0]] }).rows[0].up;
  assert.deepStrictEqual(up2, { d: 0.2, n: 'B. Rb', slot: 'RB', val: 14.8, bench: true });
});

test('TQ-03: bye starter with nobody to fill in counts 0; a live starter is never the comparison; weather on both ESPN sides; rostered rows get none', () => {
  const starters = [{ id: 1, n: 'S. Bye', pid: 3, slot: 4, slotName: 'WR', state: 'BYE', val: 0 }, { id: 2, n: 'S. Live', pid: 3, slot: 4, slotName: 'WR', state: 'LIVE', val: 1 }];
  const v = viewOf(parse([entry(52, 'Player W', 3, 1, { proj: 12 }), entry(55, 'Player T', 3, 1, { proj: 20, onTeamId: 3, status: 'ONTEAM' })]), { starters });
  const w = v.rows.find(x => x.full === 'Player W');
  assert.deepStrictEqual(w.up, { d: 12, n: 'S. Bye', slot: 'WR', val: 0, bye: true }, 'V2: the bye starter counts 0, and V5: the live starter (worth 1) is never chosen');
  // only a live starter in the slot: nothing to compare with
  assert.strictEqual(viewOf(parse([entry(52, 'Player W', 3, 1, { proj: 12 })]), { starters: [starters[1]] }).rows[0].up, undefined);
  // V6: a player already on a roster (status T) is never offered
  const t = FA.view(ctxOf(parse([entry(-16002, 'Bbb D/ST', 16, 2, { prStats: PR, onTeamId: 3 })]), { starters: [{ id: 9, n: 'My D/ST', pid: 16, slot: 16, slotName: 'D/ST', state: 'PRE', val: 1 }] })).dst[0];
  assert.strictEqual(t.status, 'T'); assert.strictEqual(t.up, undefined);
  // V4: with material weather, an ESPN-only comparison uses the weather-adjusted ESPN number on both sides
  const pr = { stats: { 42: 45, 53: 4, 25: 0, 43: 0.3 } };
  const wxOf = g => (g.gid === 'g1' ? { roof: 'open', k: ['wind'], wind: 25 } : null);
  const mineSt = [{ id: 11, n: 'P. A', pid: 3, slot: 4, slotName: 'WR', state: 'PRE', calc: { full: 'Player A', pos: 'WR', out: false, act: 0, proj: 10, slot: 4, a: null, pr: MP.pickStats(pr), g: G[1] } }];
  const z = viewOf(parse([entry(41, 'Player Z', 3, 1, { proj: 8 })]), { starters: mineSt, wxOf }).rows[0];
  const m = WXM.mult('WR', wxOf(G[1])).m;
  assert.ok(m < 1 && z.wx, 'the wind factor applies to the ESPN-only free agent');
  assert.deepStrictEqual(z.up, { d: Math.round((8 * m - 10 * m) * 10) / 10, n: 'P. A', slot: 'WR', val: Math.round(10 * m * 10) / 10, espn: true });
});

test('FT-02: my starters are valued inside the view, by the engine and ladders the free agents get', () => {
  const pr = { stats: { 42: 45, 53: 4, 25: 0, 43: 0.3 } };
  const calc = (full, o = {}) => ({ full, pos: 'WR', out: false, act: 0, proj: 9.5, slot: 4, a: null, pr: MP.pickStats(pr), g: G[1], ...o });
  const starters = [{ id: 11, n: 'P. A', pid: 3, slot: 4, slotName: 'WR', state: 'PRE', calc: calc('Player A') }];
  const v = viewOf(parse([entry(11, 'Player A', 3, 1), entry(41, 'Player Z', 3, 1, { proj: 7 })]), { starters });
  const a = v.rows.find(x => x.full === 'Player A'), z = v.rows.find(x => x.full === 'Player Z');
  assert.strictEqual(a.src, 'market');
  // Player Z has no market number, my starter has: both sides on ESPN's projection, and the row says so
  assert.deepStrictEqual(z.up, { d: -2.5, n: 'P. A', slot: 'WR', val: 9.5, espn: true });
  // a second free agent with the same ladders as my starter: market against market, no flag
  const twin = { ...parse([entry(42, 'Player A', 3, 1)])[0] };
  const v2 = viewOf([twin], { starters });
  assert.deepStrictEqual(v2.rows[0].up, { d: 0, n: 'P. A', slot: 'WR', val: a.best });
  // a starter who is listed out is worth 0 on either yardstick
  const v3 = viewOf(parse([entry(41, 'Player Z', 3, 1, { proj: 7 })]), { starters: [{ ...starters[0], calc: calc('Player A', { out: true }) }] });
  assert.deepStrictEqual(v3.rows[0].up, { d: 7, n: 'P. A', slot: 'WR', val: 0 });
  // the market row against a starter with only ESPN's number: ESPN against ESPN as well
  const v4 = viewOf(parse([entry(11, 'Player A', 3, 1)]), { starters: [{ id: 9, n: 'S. Nine', pid: 3, slot: 4, slotName: 'WR', state: 'PRE', calc: calc('Nobody Priced', { proj: 8 }) }] });
  assert.deepStrictEqual(v4.rows[0].up, { d: 1.5, n: 'S. Nine', slot: 'WR', val: 8, espn: true });
});

test('CO-01: every ESPN lineup slot has a label; an unknown one is "Slot N", never empty', () => {
  for (const [id, l] of [[0, 'QB'], [1, 'TQB'], [3, 'RB/WR'], [5, 'WR/TE'], [7, 'OP'], [8, 'DT'], [9, 'DE'], [10, 'LB'], [11, 'DL'], [12, 'CB'], [13, 'S'], [14, 'DB'], [15, 'DP'], [16, 'D/ST'], [17, 'K'], [18, 'P'], [19, 'HC'], [20, 'BN'], [21, 'IR'], [23, 'FLEX']]) assert.strictEqual(FA.slotName(id), l);
  assert.strictEqual(FA.slotName(24), 'Slot 24');
  assert.strictEqual(FA.slotName(null), '');
});

test('CO-05: canPlay uses the player\'s ESPN eligibleSlots when present (IDP), else the one ELIG table (superflex, RB/WR, WR/TE)', () => {
  assert.ok(FA.canPlay(7, 1) && FA.canPlay(7, 2) && !FA.canPlay(7, 16), 'OP takes QB/RB/WR/TE');
  assert.ok(FA.canPlay(3, 2) && FA.canPlay(3, 3) && !FA.canPlay(3, 4), 'RB/WR');
  assert.ok(FA.canPlay(5, 4) && !FA.canPlay(5, 2), 'WR/TE');
  assert.ok(!FA.canPlay(10, 11), 'an IDP slot is never matched by a guessed position id');
  assert.ok(FA.canPlay(10, 11, [10, 15, 20, 21]) && FA.canPlay(15, 99, [10, 15]) && !FA.canPlay(12, 11, [10, 15]));
  assert.strictEqual(FA.posFromSlots([11, 9, 15, 20]), 'DE');
  assert.strictEqual(FA.posFromSlots([]), '');
});
