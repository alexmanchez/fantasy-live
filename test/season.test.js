'use strict';
const test = require('node:test');
const assert = require('node:assert');
const SIM = require('../seasonsim');

const { proMap, league } = require('./fixtures/s-league');
const sim = (d, o = {}) => SIM.simulate({ d, proMap: proMap(), sims: 2000, ...o });
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

test('bracketOrder is the standard fixed layout', () => {
  assert.deepStrictEqual(SIM.bracketOrder(2), [1, 2]);
  assert.deepStrictEqual(SIM.bracketOrder(4), [1, 4, 2, 3]);
  assert.deepStrictEqual(SIM.bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.strictEqual(SIM.roundName(2), 'Final'); assert.strictEqual(SIM.roundName(4), 'Semifinal'); assert.strictEqual(SIM.roundName(8), 'Quarterfinal'); assert.strictEqual(SIM.roundName(16), 'Round of 16');
});

for (const nPO of [2, 3, 4, 5, 6, 7, 8, 12]) {
  test(`${nPO} playoff teams: probabilities, byes to the top seeds, rounds`, () => {
    const Z = sim(league({ nPO }));
    const B = nPO <= 2 ? 2 : nPO <= 4 ? 4 : nPO <= 8 ? 8 : 16, rounds = Math.log2(B), byes = B - nPO;
    assert.ok(Math.abs(sum(Z.standings, r => r.champ) - 1) < 1e-9, 'champ sums to 1');
    assert.ok(Math.abs(sum(Z.standings, r => r.fin) - 2) < 1e-9, 'two finalists');
    assert.ok(Math.abs(sum(Z.standings, r => r.po) - nPO) < 1e-9);
    assert.ok(Math.abs(sum(Z.standings, r => r.bye) - byes) < 1e-9, 'bye mass');
    assert.strictEqual(Z.bracket.rounds.length, rounds);
    assert.strictEqual(Z.bracket.byes.length, byes);
    assert.deepStrictEqual(Z.bracket.byes.slice().sort(), Z.bracket.seeds.slice(0, byes).sort(), 'byes go to the top seeds');
    assert.ok(/^Final/.test(Z.bracket.rounds[rounds - 1].name));
    if (rounds >= 2) assert.ok(/^Semifinal/.test(Z.bracket.rounds[rounds - 2].name));
    if (rounds >= 3) assert.ok(/^Quarterfinal/.test(Z.bracket.rounds[rounds - 3].name));
    if (rounds >= 4) assert.ok(/^Round of 16/.test(Z.bracket.rounds[rounds - 4].name));
    assert.strictEqual(Z.bracket.rounds[0].games.length, (nPO - byes) / 2 * (nPO > 2 ? 1 : 1) || 1);
    assert.ok(Z.bracket.seeds.includes(Z.bracket.champ));
  });
}

test('6 teams: seeds 1-2 bye, 3v6 and 4v5, then 1 plays the 4/5 winner', () => {
  const Z = sim(league({ nPO: 6 })), S = Z.bracket.seeds, [r1, r2] = Z.bracket.rounds;
  assert.deepStrictEqual(Z.bracket.byes, [S[0], S[1]]);
  assert.deepStrictEqual(r1.games.map(g => [g.a, g.b]), [[S[3], S[4]], [S[2], S[5]]]);
  assert.ok([S[3], S[4]].includes(r2.games[0].b) && r2.games[0].a === S[0]);
});

test('ties are carried and counted as half a win in the seeding', () => {
  const d = league({ n: 4, nPO: 2, regN: 6, cur: 6, ties: { 1: 1 } });
  const Z = sim(d);
  assert.strictEqual(Z.standings.find(r => r.id === 1).t, 1);
  assert.ok(Z.standings.every(r => typeof r.projT === 'number' && r.projL >= r.l && r.projW >= r.w));
  const hi = Z.standings.find(r => r.id === 1); assert.ok(hi.projT >= 1);
  assert.strictEqual(Z.seedNote, null);
  assert.strictEqual(sim(league({ rule: 'H2H_RECORD' })).seedNote, 'h2h record');
  assert.strictEqual(sim(league({ rule: 'TOTAL_POINTS_SCORED' })).seedNote, null);
});

test('a tied live matchup is a tie in "standings if this week plays out", not a home win', () => {
  const T = { 1: { name: 'A', w: 3, l: 1, t: 1, pf: 100, pa: 90 }, 2: { name: 'B', w: 2, l: 2, t: 0, pf: 90, pa: 100 }, 3: { name: 'C', w: 1, l: 3, t: 0, pf: 80, pa: 100 }, 4: { name: 'D', w: 4, l: 1, t: 0, pf: 120, pa: 80 } };
  const ms = [{ h: { id: 1, live: 100 }, a: { id: 2, live: 100 } }];
  const { off, rows } = SIM.liveStandings(T, ms, { regN: 14, cur: 6 });
  assert.strictEqual(off, false);
  const A = rows.find(r => r.id === 1), Bt = rows.find(r => r.id === 2), D = rows.find(r => r.id === 4), C = rows.find(r => r.id === 3);
  assert.deepStrictEqual([A.pw, A.pl, A.pt], [3, 1, 2]); assert.deepStrictEqual([Bt.pw, Bt.pl, Bt.pt], [2, 2, 1]);
  assert.deepStrictEqual([D.pw, D.pl, D.pt], [4, 1, 0], 'a team without a game gets no extra loss'); assert.deepStrictEqual([C.pw, C.pl, C.pt], [1, 3, 0]);
  assert.strictEqual(A.xw, 4);
  assert.deepStrictEqual(SIM.liveStandings(T, ms, { regN: 14, cur: 15 }), { off: true, rows: [] });
});

test('after the regular season: real standings, finished playoff games advance their winners', () => {
  const regN = 10, cur = 11, mk = (a, b, win, extra = {}) => ({ matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: win, home: { teamId: a, totalPoints: 120 }, away: { teamId: b, totalPoints: 100 }, ...extra });
  const d = league({ nPO: 6, regN, cur, playoff: [mk(3, 6, 'HOME'), mk(5, 4, 'HOME')] });
  const Z = sim(d);
  assert.strictEqual(Z.phase, 'playoffs'); assert.deepStrictEqual(Z.weeks, {});
  for (const r of Z.standings) { assert.strictEqual(r.projW, r.w); assert.ok(r.projL >= r.l); assert.ok(r.projL === r.l); }
  const by = id => Z.standings.find(r => r.id === id);
  assert.strictEqual(by(6).champ, 0); assert.strictEqual(by(4).champ, 0); assert.strictEqual(by(6).fin, 0);
  assert.strictEqual(by(1).bye, 1); assert.strictEqual(by(2).bye, 1); assert.strictEqual(by(7).po, 0);
  assert.ok(Math.abs(sum(Z.standings, r => r.champ) - 1) < 1e-9);
  const g = Z.bracket.rounds[0].games;
  assert.ok(g.every(x => x.done)); assert.deepStrictEqual(g.map(x => x.p), [0, 1], '4 v 5 (5 won), 3 v 6 (3 won)');
  assert.strictEqual(Z.bracket.rounds[1].games[0].a, 1); assert.strictEqual(Z.bracket.rounds[1].games[0].b, 5);
  assert.deepStrictEqual(Z.bracket.seeds, [1, 2, 3, 4, 5, 6]);
});

test('playoff round in progress uses live scores; consolation games never count', () => {
  const regN = 10, cur = 11;
  const po = [{ matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'UNDECIDED', home: { teamId: 3 }, away: { teamId: 6 } }, { matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'UNDECIDED', home: { teamId: 5 }, away: { teamId: 4 } },
    { matchupPeriodId: 11, playoffTierType: 'LOSERS_CONSOLATION_LADDER', winner: 'HOME', home: { teamId: 7, totalPoints: 90 }, away: { teamId: 8, totalPoints: 80 } }];
  const liveMs = [{ h: { id: 3, espnProj: 200, varr: 100, act: 100 }, a: { id: 6, espnProj: 80, varr: 100, act: 30 } }, { h: { id: 5, espnProj: 100, varr: 100, act: 50 }, a: { id: 4, espnProj: 100, varr: 100, act: 50 } }];
  const Z = sim(league({ nPO: 6, regN, cur, playoff: po }), { liveMs });
  assert.ok(Z.bracket.rounds[0].games[1].p > 0.99, 'the 3 v 6 game is decided by live scores');
  assert.ok(Z.standings.find(r => r.id === 6).champ < 0.001);
  assert.strictEqual(Z.standings.find(r => r.id === 7).po, 0);
});

test('lineup slots: zero means zero, superflex and flex slots use the right eligibility, unknown ids are logged once', () => {
  const pool = [{ pos: 1, v: 20 }, { pos: 1, v: 18 }, { pos: 2, v: 15 }, { pos: 3, v: 12 }, { pos: 5, v: 9 }, { pos: 16, v: 8 }, { pos: 4, v: 7 }];
  const lines = [];
  const noK = SIM.slotPlan({ 0: 1, 2: 1, 4: 1, 6: 1, 16: 1, 17: 0, 23: 0 }, m => lines.push(m));
  assert.strictEqual(SIM.lineupSum(pool, noK), 20 + 15 + 12 + 7 + 8, 'no phantom K or flex');
  assert.strictEqual(SIM.lineupSum(pool, SIM.slotPlan({ 0: 1, 7: 1 }, null)), 20 + 18, 'superflex takes the second QB');
  assert.strictEqual(SIM.lineupSum(pool, SIM.slotPlan({ 0: 1, 5: 1, 3: 1 }, null)), 20 + 15 + 12, 'RB/WR then WR/TE');
  assert.strictEqual(SIM.lineupSum(pool, SIM.slotPlan({ 23: 3 }, null)), 15 + 12 + 7, 'RB/WR/TE flex excludes QB, K and D/ST');
  SIM.slotPlan({ 0: 1, 12345: 2 }, m => lines.push(m)); SIM.slotPlan({ 12345: 2 }, m => lines.push(m));
  assert.strictEqual(lines.filter(l => /12345/.test(l)).length, 1);
  assert.strictEqual(lines.length, 1);
  const none = SIM.slotPlan({ 99: 0, 20: 6, 21: 1 }, m => lines.push(m)); assert.strictEqual(none.length, 0); assert.strictEqual(lines.length, 1);
});

test('a league with no K slot and a superflex slot simulates with those slots', () => {
  const a = sim(league({ slots: { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1 } })), b = sim(league({ slots: { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1 } })), c = sim(league({ slots: { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 7: 1 } }));
  const wk = Z => Object.values(Z.weeks)[0][0].hm;
  assert.ok(wk(b) > wk(a), 'the K slot adds points'); assert.ok(wk(c) > wk(a), 'the superflex slot adds points');
});

test('no NFL schedule: the simulation is skipped and flagged, not a coin flip', () => {
  const Z = SIM.simulate({ d: league(), proMap: {}, sims: 100 });
  assert.strictEqual(Z.degraded, 'no NFL schedule'); assert.strictEqual(Z.sims, 0); assert.strictEqual(Z.standings.length, 12); assert.strictEqual(Z.bracket, null);
  assert.strictEqual(SIM.simulate({ d: league(), proMap: null, sims: 100 }).degraded, 'no NFL schedule');
});

test('CM2-06/AN2-05: OUT or doubtful leaves the lineup for the current week only; IR and suspension for every remaining week', () => {
  const base = sim(league()), mean = (Z, wk, id) => { const f = Z.weeks[wk].find(x => x.h === id || x.a === id); return f.h === id ? f.hm : f.am; };
  const out = sim(league({ injured: { 101: 'OUT' } })), dbt = sim(league({ injured: { 101: 'DOUBTFUL' } })), ir = sim(league({ injured: { 101: 'INJURY_RESERVE' } })), susp = sim(league({ injured: { 101: 'SUSPENSION' } }));
  for (const Z of [out, dbt]) {
    assert.ok(mean(Z, 6, 1) < mean(base, 6, 1) - 2, 'this week he is out');
    assert.strictEqual(mean(Z, 7, 1), mean(base, 7, 1), 'next week he is back');
  }
  for (const Z of [ir, susp]) { assert.ok(mean(Z, 6, 1) < mean(base, 6, 1) - 2); assert.ok(mean(Z, 7, 1) < mean(base, 7, 1) - 2, 'IR and suspension stay out'); }
  assert.ok(/out or doubtful/.test(base.assumptions));
});

test('CM2-03: after the regular season a missing playoffSeed seeds by record then points, never by team id', () => {
  const d = league({ n: 4, nPO: 4, regN: 6, cur: 7 });
  d.teams[3].record.overall.wins = 5; d.teams[3].record.overall.losses = 0; d.teams[1].playoffSeed = 0;
  const Z = sim(d);
  assert.strictEqual(Z.bracket.seeds[0], 4, 'the best record is seed 1');
  assert.deepStrictEqual(Z.bracket.seeds.slice().sort(), [1, 2, 3, 4]);
  const full = league({ n: 4, nPO: 4, regN: 6, cur: 7 });
  assert.deepStrictEqual(sim(full).bracket.seeds, [1, 2, 3, 4], 'with every playoffSeed present ESPN seeds win');
});

test('CM2-08: playoff rounds take their weeks from matchupPeriods (rounds may differ in length)', () => {
  const d = league({ nPO: 4, regN: 10, cur: 6, statusExtra: { finalScoringPeriod: 13 } });
  d.settings.scheduleSettings.matchupPeriods = { 11: [11], 12: [12, 13] };
  const Z = sim(d), one = sim(league({ nPO: 4, regN: 10, cur: 6, statusExtra: { finalScoringPeriod: 13 } }));
  assert.ok(/Week 11$/.test(Z.bracket.rounds[0].name) && /Weeks 12-13$/.test(Z.bracket.rounds[1].name), Z.bracket.rounds.map(r => r.name).join(' / '));
  assert.strictEqual(Z.lastWk, 13); assert.strictEqual(Z.degraded, undefined);
  const g1 = Z.bracket.rounds[0].games[0], g1b = one.bracket.rounds[0].games[0];
  assert.ok(Math.abs(g1.am - g1b.am) < 1e-6, 'a one-week round is one weekly mean');
});

test('CM2-08: a playoff week past the NFL schedule is flagged degraded, not simulated as zeros', () => {
  const d = league({ nPO: 4, regN: 10, cur: 6 });
  const Z = SIM.simulate({ d, proMap: proMap({ 12: true }), sims: 500 });
  assert.strictEqual(Z.degraded, 'playoff weeks beyond the NFL schedule');
  assert.ok(Z.bracket.rounds[1].games[0].am > 20, 'the means are not zero');
});

test('CM-20: game-log rows of a K or D/ST carry brk (with text items) when the weekly entry has appliedStats', () => {
  const pm = proMap(), items = [{ statId: 99, points: 1 }, { statId: 95, points: 2 }];
  const st = (wk, extra) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 0, statSplitTypeId: 1, appliedTotal: 8, stats: { 120: 10, 127: 300 }, ...extra });
  const rows = SIM.logRows({ stats: [st(1, { appliedStats: { 99: 3, 95: 4 } }), st(2)], season: 2026, proId: 1, proMap: pm, sp: 5, pos: 'D/ST', scoringItems: items });
  assert.ok(rows[0].brk && rows[0].brk.items.some(i => i.text === '3 Sacks') && rows[0].brk.items.every(i => typeof i.text === 'string'));
  assert.ok(!('brk' in rows[1]), 'no appliedStats, no brk');
  assert.ok(!('brk' in SIM.logRows({ stats: [st(1, { appliedStats: { 99: 3 } })], season: 2026, proId: 1, proMap: pm, sp: 5, pos: 'WR', scoringItems: items })[0]));
});

test('per-team SD comes from at least 6 weeks of scores, clamped to 15-35, else 24', () => {
  const early = sim(league({ cur: 4, regN: 10 }));
  assert.strictEqual(early.sd, 24); assert.strictEqual(early.sdTeams, 0);
  const late = sim(league({ cur: 9, regN: 12 }));
  assert.strictEqual(late.sdTeams, 12); assert.ok(late.sdMin >= 15 && late.sdMax <= 35);
});

test('two-week playoff rounds sum the weekly means and scale the SD by sqrt(2)', () => {
  const one = sim(league({ nPO: 4, statusExtra: { finalScoringPeriod: 18 } })), two = sim(league({ nPO: 4, roundLen: 2, statusExtra: { finalScoringPeriod: 18 } }));
  const means = Z => { const o = {}; for (const g of Z.bracket.rounds[0].games) { o[g.a] = g.am; o[g.b] = g.bm; } return o; }, m1 = means(one), m2 = means(two), common = Object.keys(m1).filter(k => k in m2);
  assert.ok(common.length >= 2);
  for (const k of common) assert.ok(Math.abs(m2[k] - 2 * m1[k]) < 1e-6);
  assert.ok(/Weeks \d+-\d+/.test(two.bracket.rounds[0].name) && /Week \d+$/.test(one.bracket.rounds[0].name));
  assert.strictEqual(two.roundLen, 2);
});

test('deterministic for the same data (no jitter between refreshes) and 12 teams x 10,000 sims is fast', () => {
  const d = league(), a = SIM.simulate({ d, proMap: proMap() }), t0 = process.hrtime.bigint(), b = SIM.simulate({ d, proMap: proMap() }), ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.deepStrictEqual(a.standings.map(r => r.champ), b.standings.map(r => r.champ));
  console.log('seasonSim 12 teams x 10000 sims: ' + ms.toFixed(1) + ' ms');
  assert.ok(ms < 400, 'took ' + ms);
});

// ---------- breakdown ----------
const items = [{ statId: 198, points: 5 }, { statId: 201, points: 6 }, { statId: 77, points: 3 }, { statId: 98, points: 2 }, { statId: 99, points: 1 }, { statId: 94, points: 6 }];
test('kicker: one 50-59 and one 60+ kick are one each (CM-21), not the 50+ total twice', () => {
  const b = SIM.breakdown('K', { stats: { 74: 2, 83: 2, 84: 2 }, appliedStats: { 198: 5, 201: 6 }, appliedTotal: 11 }, items);
  assert.deepStrictEqual(b.items.map(i => [i.text, i.n, i.pts]), [['FG 50-59', 1, 5], ['FG 60+', 1, 6]]);
  const c = SIM.breakdown('K', { stats: { 77: 3 }, appliedStats: { 77: 9 }, appliedTotal: 9 }, items);
  assert.deepStrictEqual(c.items.map(i => i.text), ['3 FG 40-49']);
  const d = SIM.breakdown('K', { stats: { 77: 3 }, appliedStats: { 77: 9 }, appliedTotal: 9 }, null);
  assert.deepStrictEqual(d.items.map(i => i.text), ['3 FG 40-49'], 'falls back to the bucket count stat');
});
test('D/ST: plural text, unknown scoring ids go to Other and the parts add up', () => {
  const a = { stats: { 120: 20, 127: 310 }, appliedStats: { 98: 4, 99: 3, 94: 6, 131: 1, 105: 2, 777: 1.5 }, appliedTotal: 17.5 };
  const b = SIM.breakdown('D/ST', a, items);
  const t = b.items.map(i => i.text);
  assert.ok(t.includes('2 Safeties') && t.includes('3 Sacks') && t.includes('Def TD') && t.includes('YA 300-349') && t.includes('Other'));
  assert.ok(Math.abs(b.items.reduce((s, i) => s + i.pts, 0) - 17.5) < 1e-9, 'parts add up to the points');
  assert.strictEqual(b.items.find(i => i.l === 'Other').pts, 3.5);
  assert.ok(b.items.some(i => /^PA/.test(i.l)), 'a PA line is always present');
  assert.strictEqual(SIM.breakdown('QB', a, items), null);
});

// ---------- game log ----------
test('game log: DNP, BYE, future opponents, traded players and an empty schedule map', () => {
  const pm = proMap({ 4: true });   // nobody plays in week 4
  const stat = (wk, extra = {}) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 0, statSplitTypeId: 1, appliedTotal: 10, stats: {}, ...extra });
  const rows = SIM.logRows({ stats: [stat(1), stat(2, { proTeamId: 3 }), stat(6)], season: 2026, proId: 2, proMap: pm, sp: 7 });
  const by = wk => rows.find(r => r.wk === wk);
  assert.strictEqual(by(1).opp, '@T1'); assert.strictEqual(by(2).opp, 'T4', 'team recorded on the stat entry (proTeamId 3 at home vs 4)');
  assert.strictEqual(by(3).opp, 'DNP'); assert.strictEqual(by(4).opp, 'BYE', 'a real bye is BYE'); assert.strictEqual(by(5).opp, 'DNP');
  assert.strictEqual(by(7).opp, '@T1', 'current week with no stats shows the opponent'); assert.strictEqual(by(12).opp, '@T1');
  assert.strictEqual(rows.length, 18); assert.strictEqual(by(1).played, true); assert.strictEqual(by(3).played, false);
  const none = SIM.logRows({ stats: [stat(1)], season: 2026, proId: 2, proMap: {}, sp: 7 });
  assert.ok(none.every(r => r.opp === '–'), 'an empty map is not "BYE" everywhere');
  assert.deepStrictEqual(Object.keys(rows[0]).slice(0, 5), ['wk', 'opp', 'played', 'fpts', 'proj']);
});

test('a current week that has not kicked off (no points, no live variance) is simulated, not treated as decided', () => {
  const regN = 10, cur = 10, d = league({ regN, cur });
  // what the live model hands over when it knows nothing about this week's games: 0 scored, 0 variance, ESPN's projection only
  const liveMs = d.schedule.filter(m => m.matchupPeriodId === cur).map((m, i) => ({ h: { id: m.home.teamId, espnProj: 110 + i, live: 0, act: 0, varr: 0 }, a: { id: m.away.teamId, espnProj: 104, live: 0, act: 0, varr: 0 } }));
  const Z = sim(d, { liveMs });
  for (const f of Z.weeks[cur]) { assert.ok(f.hsd >= 15 && f.asd >= 15, 'team spread, not 1 point'); assert.ok(f.p > 0.5 && f.p < 0.75, `a 6-11 point favourite is not a lock (${f.p})`); assert.ok(f.hm >= 110); }
  // with no ESPN projection either, the roster-based weekly mean is used
  const Z2 = sim(d, { liveMs: liveMs.map(x => ({ h: { ...x.h, espnProj: undefined }, a: { ...x.a, espnProj: undefined } })) });
  for (const f of Z2.weeks[cur]) assert.ok(f.hm > 50 && f.am > 50);
  // a week really in progress still uses the live numbers
  const Z3 = sim(d, { liveMs: liveMs.map(x => ({ h: { ...x.h, act: 60, varr: 4 }, a: { ...x.a, act: 55, varr: 4 } })) });
  for (const f of Z3.weeks[cur]) assert.strictEqual(f.hsd, 2);
});

test('table order, cut line and bracket all use the simulated seeds', () => {
  const Z = sim(league({ regN: 10, cur: 10 }));
  for (let i = 1; i < Z.standings.length; i++) assert.ok(Z.standings[i - 1].seed <= Z.standings[i].seed);
  assert.deepStrictEqual(Z.bracket.seeds, Z.standings.slice(0, Z.nPO).map(r => r.id));
  const inField = Z.standings.slice(0, Z.nPO).map(r => r.po), out = Z.standings.slice(Z.nPO).map(r => r.po);
  assert.ok(Math.min(...inField) >= Math.max(...out) - 0.15, 'no team far likelier to make the playoffs sits below the cut line');
});

test('reseeding leagues re-pair the survivors after each round; others keep the fixed bracket', () => {
  const po = [{ matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'AWAY', home: { teamId: 3, totalPoints: 90 }, away: { teamId: 6, totalPoints: 99 } }, { matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'HOME', home: { teamId: 4, totalPoints: 99 }, away: { teamId: 5, totalPoints: 90 } }];
  const pairs = Z => Z.bracket.rounds[1].games.map(g => [g.a, g.b].sort((x, y) => x - y).join('v')).sort();
  const fixed = sim(league({ regN: 10, cur: 12, playoff: po }));
  assert.deepStrictEqual(pairs(fixed), ['1v4', '2v6']);
  const d = league({ regN: 10, cur: 12, playoff: po }); d.settings.scheduleSettings.playoffReseed = true;
  const re = sim(d);
  assert.deepStrictEqual(pairs(re), ['1v6', '2v4']); assert.strictEqual(re.reseed, true);
  const tot = re.standings.reduce((s, r) => s + r.champ, 0); assert.ok(Math.abs(tot - 1) < 1e-9);
});

test('per-game projection spreads the rest-of-season total over the NFL games left, not only the fantasy weeks', () => {
  // fixture: each player's rest-of-season total is (points per game) x (weeks left through 18); the fantasy season ends earlier
  const Z = sim(league({ n: 12, nPO: 6, regN: 10, cur: 6 }));
  const m = Z.weeks[7].find(g => g.h === 1 || g.a === 1), mean = m.h === 1 ? m.hm : m.am;
  // team 1 best lineup: QB 20, RB 14 + 11, WR 13 + 12, TE 10, FLEX 9, D/ST 9, K 8 = 106, times the fixture's strength factor 1.44
  assert.ok(Math.abs(mean - 106 * 1.44) < 1e-6, 'weekly mean ' + mean);
  // a bye still to come is one game fewer to spread over, not a reason to count the total twice
  const skip = proMap(); delete skip[1].games[12]; delete skip[2].games[12];
  const Y = SIM.simulate({ d: league({ n: 12, nPO: 6, regN: 10, cur: 6 }), proMap: skip, sims: 500 });
  const y = Y.weeks[7].find(g => g.h === 1 || g.a === 1), my = y.h === 1 ? y.hm : y.am;
  assert.ok(my > mean && my < mean * 1.1, 'bye raises the per-game figure a little: ' + my);
});

// ---- December 2026 audit ----
test('AN-05: a week whose games are all final is decided by the scores, even before ESPN rolls the week over', () => {
  const regN = 10, cur = 10, d = league({ regN, cur });
  const ms = d.schedule.filter(m => m.matchupPeriodId === cur);
  // every starter final on both sides; the home team won each game by 0.4
  const over = ms.map(m => ({ h: { id: m.home.teamId, act: 100.4, live: 100.4, espnProj: 100.4, varr: 0, leftN: 0, liveN: 0, doneN: 9 }, a: { id: m.away.teamId, act: 100, live: 100, espnProj: 100, varr: 0, leftN: 0, liveN: 0, doneN: 9 } }));
  const Z = sim(d, { liveMs: over });
  for (const f of Z.weeks[cur]) { assert.strictEqual(f.p, 1, 'a 0.4-point win is a win, not 61%'); assert.strictEqual(f.done, true); assert.strictEqual(f.hsd, 0); }
  for (const m of ms) {
    const h = Z.standings.find(r => r.id === m.home.teamId), a = Z.standings.find(r => r.id === m.away.teamId);
    assert.ok(Math.abs(h.projW - (h.w + 1)) < 1e-9 && Math.abs(a.projL - (a.l + 1)) < 1e-9, 'the result is in every simulated season');
  }
  // a tie on the scoreboard is a tie
  const tie = sim(d, { liveMs: over.map(x => ({ h: { ...x.h, act: 100, live: 100 }, a: x.a })) });
  for (const f of tie.weeks[cur]) assert.strictEqual(f.p, 0.5);
  // one starter still playing: simulated as before
  const live = sim(d, { liveMs: over.map(x => ({ h: { ...x.h, liveN: 1, doneN: 8, varr: 9 }, a: x.a })) });
  for (const f of live.weeks[cur]) { assert.ok(!f.done); assert.ok(f.p < 1 && f.p > 0.5); }
  // sides without the player counts (older callers): no variance left and points on the board is over
  const bare = sim(d, { liveMs: ms.map(m => ({ h: { id: m.home.teamId, act: 90, live: 90, varr: 0 }, a: { id: m.away.teamId, act: 91, live: 91, varr: 0 } })) });
  for (const f of bare.weeks[cur]) assert.strictEqual(f.p, 0);
});
test('FT-08: a playoff round with no points and no projections is not a silent coin flip; a finished round is decided', () => {
  const regN = 10, cur = 11;
  const po = [{ matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'UNDECIDED', home: { teamId: 3 }, away: { teamId: 6 } }, { matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: 'UNDECIDED', home: { teamId: 5 }, away: { teamId: 4 } }];
  const d = () => league({ nPO: 6, regN, cur, playoff: po });
  const none = sim(d(), { liveMs: null });
  // what the live model hands over before the round has started with nothing known: zeros everywhere
  const idle = sim(d(), { liveMs: [{ h: { id: 3, live: 0, act: 0, varr: 0 }, a: { id: 6, live: 0, act: 0, varr: 0 } }, { h: { id: 5, live: 0, act: 0, varr: 0 }, a: { id: 4, live: 0, act: 0, varr: 0 } }] });
  const g = Z => Z.bracket.rounds[0].games.map(x => [x.a, x.b, Math.round(x.p * 1000), Math.round(x.am), Math.round(x.bm)]);
  assert.deepStrictEqual(g(idle), g(none), 'the idle round uses the round\'s own projection, exactly as with no live data');
  for (const x of idle.bracket.rounds[0].games) assert.ok(x.am > 50 && x.bm > 50, 'means are projections, not 0 v 0');
  // every starter final: the round is decided by the score (a 1-point win is a win)
  const over = sim(d(), { liveMs: [{ h: { id: 3, live: 101, act: 101, varr: 0, leftN: 0, liveN: 0, doneN: 9 }, a: { id: 6, live: 100, act: 100, varr: 0, leftN: 0, liveN: 0, doneN: 9 } }, { h: { id: 5, live: 90, act: 90, varr: 0, leftN: 0, liveN: 0, doneN: 9 }, a: { id: 4, live: 120, act: 120, varr: 0, leftN: 0, liveN: 0, doneN: 9 } }] });
  const g36 = over.bracket.rounds[0].games.find(x => [x.a, x.b].includes(3) && [x.a, x.b].includes(6));
  assert.strictEqual(g36.done, true); assert.strictEqual(g36.p, g36.a === 3 ? 1 : 0);
  assert.strictEqual(over.standings.find(r => r.id === 6).champ, 0); assert.strictEqual(over.standings.find(r => r.id === 5).champ, 0);
});
test('AN-09: the odds only move with the inputs: a 0.1-point projection change does not redraw the random numbers', () => {
  const regN = 10, cur = 9, d = league({ regN, cur });
  const ms = d.schedule.filter(m => m.matchupPeriodId === cur);
  const lm = bump => ms.map((m, i) => ({ h: { id: m.home.teamId, act: 40, live: 110 + (i === 0 ? bump : 0), varr: 400 }, a: { id: m.away.teamId, act: 40, live: 108, varr: 400 } }));
  const A = sim(d, { liveMs: lm(0) }), B = sim(d, { liveMs: lm(0.1) });
  const diff = Math.max(...A.standings.map(r => Math.abs(r.po - B.standings.find(x => x.id === r.id).po)));
  assert.ok(diff < 0.006, `playoff odds moved ${diff} on a 0.1-point change`);
});

test('CO-01: IDP, P and HC slots fill from the players\' ESPN eligibleSlots; superflex from the one table', () => {
  const plan = SIM.slotPlan({ 0: 1, 7: 1, 10: 2, 15: 1, 20: 5 });
  // two QBs (one to OP), three linebackers (two LB + one DP); a defender without eligibleSlots cannot fill an IDP slot
  const pool = [{ pos: 1, v: 20 }, { pos: 1, v: 15 }, { pos: 11, v: 9, slots: [10, 15, 20] }, { pos: 11, v: 8, slots: [10, 15, 20] }, { pos: 11, v: 7, slots: [10, 15, 20] }, { pos: 99, v: 50 }];
  assert.strictEqual(SIM.lineupSum(pool, plan), 20 + 15 + 9 + 8 + 7);
  // a slot id that is not in the table is logged once and ignored, never fatal
  const logs = []; SIM.slotPlan({ 0: 1, 24: 1 }, m => logs.push(m)); SIM.slotPlan({ 0: 1, 24: 1 }, m => logs.push(m));
  assert.strictEqual(logs.length, 1);
});

// ---------- any-league readiness (CO-02, CO-03, CO-08, CO-10, CO-15) ----------
const wbGame = (mp, a, b, extra = {}) => ({ matchupPeriodId: mp, playoffTierType: 'WINNERS_BRACKET', winner: 'UNDECIDED', home: { teamId: a }, away: { teamId: b }, ...extra });
const overSide = (id, pts) => ({ id, act: pts, live: pts, varr: 0, leftN: 0, liveN: 0, doneN: 9 });

test('CO-02: a two-week playoff round is not decided after its first week (the second week is still simulated)', () => {
  const d = league({ n: 8, nPO: 4, regN: 10, cur: 11, roundLen: 2, playoff: [wbGame(11, 1, 4), wbGame(11, 2, 3)] });
  d.settings.scheduleSettings.matchupPeriods = { 11: [11, 12], 12: [13, 14] };
  // week 1 of 2 is over: seed 4 leads seed 1 by 3 points
  const Z = sim(d, { liveMs: [{ h: overSide(1, 100), a: overSide(4, 103) }, { h: overSide(2, 110), a: overSide(3, 100) }] });
  const g = Z.bracket.rounds[0].games.find(x => x.a === 1 || x.b === 1);
  assert.ok(!g.done && g.live, 'still in progress');
  const p1 = g.a === 1 ? g.p : 1 - g.p;
  assert.ok(p1 > 0.3 && p1 < 0.95, `a 3-point lead with a week to go is not a lock (${p1})`);
  assert.ok((g.a === 1 ? g.am : g.bm) > 150, 'the projection includes the second week');
  assert.strictEqual(g.a === 1 ? g.as : g.bs, 100, 'the points so far travel beside the projection');
  const fin1 = Z.standings.find(r => r.id === 1).fin;
  assert.ok(fin1 > 0.3, `seed 1 keeps a real chance to reach the final (${fin1})`);
  // in the round's last week the same scores decide it
  d.scoringPeriodId = 12;
  const Z2 = sim(d, { liveMs: [{ h: overSide(1, 200), a: overSide(4, 203) }, { h: overSide(2, 210), a: overSide(3, 200) }] });
  assert.ok(Z2.bracket.rounds[0].games.every(x => x.done));
  // a side that already carries the weeks to come (main.js: restN) is not given them twice
  const d3 = league({ n: 8, nPO: 4, regN: 10, cur: 11, roundLen: 2, playoff: [wbGame(11, 1, 4), wbGame(11, 2, 3)] });
  d3.settings.scheduleSettings.matchupPeriods = { 11: [11, 12], 12: [13, 14] };
  const Z3 = sim(d3, { liveMs: [{ h: { ...overSide(1, 100), live: 230, varr: 576, restN: 1 }, a: { ...overSide(4, 103), live: 233, varr: 576, restN: 1 } }, { h: overSide(2, 110), a: overSide(3, 100) }] });
  const g3 = Z3.bracket.rounds[0].games.find(x => x.a === 1 || x.b === 1);
  assert.strictEqual(g3.a === 1 ? g3.am : g3.bm, 230);
});

test('CO-02: a two-week regular-season matchup sums both weeks and is not decided after week one', () => {
  const d = league({ regN: 10, cur: 6 });
  d.settings.scheduleSettings.matchupPeriods = { 6: [6, 7], 7: [8, 9] };
  const ms = d.schedule.filter(m => m.matchupPeriodId === 6);
  const Z = sim(d, { liveMs: ms.map(m => ({ h: overSide(m.home.teamId, 100), a: overSide(m.away.teamId, 101) })) });
  for (const f of Z.weeks[6]) { assert.ok(!f.done); assert.ok(f.p > 0.05 && f.p < 0.95, `${f.p}`); assert.ok(f.hm > 150); }
  const one = sim(league({ regN: 10, cur: 6 }));
  const f7 = Z.weeks[7][0], o7 = one.weeks[7].find(x => x.h === f7.h && x.a === f7.a) || one.weeks[7][0];
  assert.ok(f7.hm > 1.5 * o7.hm, 'a later two-week matchup is two weeks of points');
  assert.ok(Math.abs(f7.hsd - Math.SQRT2 * o7.hsd) < 1e-6 || f7.hsd > o7.hsd);
});

test('CO-03: with divisions each division winner is seeded ahead of the wild cards', () => {
  const mk = div => { const d = league({ regN: 10, cur: 10, nPO: 4 }); if (div) { d.settings.scheduleSettings.divisions = [{ id: 0, name: 'East' }, { id: 1, name: 'West' }]; for (const t of d.teams) t.divisionId = t.id <= 6 ? 0 : 1; } return d; };
  const plain = sim(mk(false)), div = sim(mk(true));
  const po = (Z, id) => Z.standings.find(r => r.id === id).po;
  assert.ok(po(plain, 7) < 0.2, `without divisions the 7th-best team rarely gets in (${po(plain, 7)})`);
  assert.ok(po(div, 7) + po(div, 8) > 0.95, 'one of the West leaders always gets in');
  assert.ok(Math.abs(div.standings.reduce((s, r) => s + r.po, 0) - 4) < 1e-9);
  assert.deepStrictEqual(div.divs[1], 0); assert.deepStrictEqual(div.divs[12], 1);
  assert.ok(!('divs' in plain));
  assert.ok(div.bracket.seeds.some(id => id >= 7), 'a West team is in the predicted bracket');
  assert.ok(!plain.bracket.seeds.some(id => id >= 7));
  // the "Standings if this week plays out" cut line counts the division winner too
  const T = {}; for (const t of mk(true).teams) T[t.id] = { name: t.name, w: t.record.overall.wins, l: t.record.overall.losses, t: 0, pf: t.record.overall.pointsFor };
  const ls = SIM.liveStandings(T, [], div);
  assert.ok(ls.rows.slice(0, 2).some(r => r.id >= 7 && r.divWin));
  // a single division, or more divisions than playoff spots, changes nothing
  const one = mk(true); one.settings.scheduleSettings.divisions = [{ id: 0 }]; assert.ok(!('divs' in sim(one)));
});

test('CO-08: finished bracket games carry their real scores, not the predicted ones', () => {
  const po = [wbGame(11, 3, 6, { winner: 'AWAY', home: { teamId: 3, totalPoints: 90 }, away: { teamId: 6, totalPoints: 130 } }), wbGame(11, 4, 5, { winner: 'HOME', home: { teamId: 4, totalPoints: 121.5 }, away: { teamId: 5, totalPoints: 99 } })];
  const Z = sim(league({ nPO: 6, regN: 10, cur: 12, playoff: po }));
  const r1 = Z.bracket.rounds[0].games, g = r1.find(x => x.a === 3 || x.b === 3);
  assert.ok(g.done); assert.strictEqual(g.a === 3 ? g.as : g.bs, 90); assert.strictEqual(g.a === 6 ? g.as : g.bs, 130);
  assert.ok(Z.bracket.rounds[1].games.every(x => !x.done && x.as == null), 'a future game has no score');
});

test('CO-10: a finished season is complete: real scores, rounds named by their weeks, no degraded notice', () => {
  const po = [wbGame(11, 1, 4, { winner: 'HOME', home: { teamId: 1, totalPoints: 120 }, away: { teamId: 4, totalPoints: 100 } }), wbGame(11, 2, 3, { winner: 'AWAY', home: { teamId: 2, totalPoints: 95 }, away: { teamId: 3, totalPoints: 105 } }),
    wbGame(12, 1, 3, { winner: 'AWAY', home: { teamId: 1, totalPoints: 111 }, away: { teamId: 3, totalPoints: 112 } })];
  const d = league({ n: 8, nPO: 4, regN: 10, cur: 12, playoff: po });
  d.scoringPeriodId = 18;   // ESPN's scoring period runs on past the last fantasy week
  const Z = SIM.simulate({ d, proMap: proMap(), sims: 500 });
  assert.strictEqual(Z.complete, true); assert.ok(!Z.degraded, Z.degraded);
  assert.strictEqual(Z.bracket.champ, 3);
  assert.deepStrictEqual(Z.bracket.rounds.map(r => r.name), ['Semifinal · Week 11', 'Final · Week 12']);
  assert.ok(Z.bracket.rounds.flatMap(r => r.games).every(g => g.done && g.as > 0 && g.bs > 0));
  assert.strictEqual(Z.standings.find(r => r.id === 3).champ, 1);
  // the final not yet decided: not complete
  const open = league({ n: 8, nPO: 4, regN: 10, cur: 12, playoff: [...po.slice(0, 2), wbGame(12, 1, 3)] });
  assert.ok(!sim(open).complete);
});

test('CO-15: playoffTeamCount 0 is a league without playoffs: no bracket, title to the best record', () => {
  const Z = sim(league({ nPO: 0 }));
  assert.strictEqual(Z.nPO, 0); assert.strictEqual(Z.bracket, null);
  assert.strictEqual(Z.standings.reduce((s, r) => s + r.po, 0), 0);
  assert.ok(Math.abs(Z.standings.reduce((s, r) => s + r.champ, 0) - 1) < 1e-9);
  const missing = league(); delete missing.settings.scheduleSettings.playoffTeamCount;
  assert.strictEqual(sim(missing).nPO, 6, 'only a missing count defaults to 6');
});

// The playoff odds split by this week's matchup (standings row `now`): it is what explains a team below the cut line whose average
// record looks as good as a team's above it.
test('playoff odds split by this week\'s result add up to the playoff odds', () => {
  const Z = sim(league());
  const rows = Z.standings.filter(r => r.now);
  assert.ok(rows.length > 0, 'teams with a matchup this week carry `now`');
  for (const r of rows) {
    const { p, poW, poL } = r.now;
    assert.ok(p >= 0 && p <= 1);
    const total = p * (poW == null ? 0 : poW) + (1 - p) * (poL == null ? 0 : poL);
    assert.ok(Math.abs(total - r.po) < 1e-9, `${r.name}: ${total} vs ${r.po}`);
    if (poW != null && poL != null) assert.ok(poW >= poL - 0.05, 'a win never hurts by more than noise');
  }
});

// Each week still to come is scored from ESPN's projection for that week when there is one (roster stats or `weekly` from main.js).
test('a week with its own projection uses it; a week without one keeps the rest-of-season figure per game', () => {
  const d = league(), base = sim(d);
  const wkOf = (Z, wk, id) => { const f = Z.weeks[wk].find(x => x.h === id || x.a === id); return f.h === id ? f.hm : f.am; };
  const wks = Object.keys(base.weeks).map(Number).sort((a, b) => a - b), w2 = wks[1], w3 = wks[2];
  assert.strictEqual(base.weekly, false);
  // every player of team 1 is projected for 1 point in week w2 only
  const weekly = Object.fromEntries(d.teams[0].roster.entries.map(e => [e.playerPoolEntry.player.id, { [w2]: 1 }]));
  const Z = sim(d, { weekly });
  assert.ok(wkOf(Z, w2, 1) < wkOf(base, w2, 1) / 4, `${wkOf(Z, w2, 1)} vs ${wkOf(base, w2, 1)}`);
  assert.strictEqual(wkOf(Z, w3, 1), wkOf(base, w3, 1));
  assert.strictEqual(wkOf(Z, w2, 2), wkOf(base, w2, 2));
  // the same projection inside the roster entry's own stats
  const d2 = league();
  for (const e of d2.teams[0].roster.entries) e.playerPoolEntry.player.stats.push({ seasonId: 2026, scoringPeriodId: w2, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 1 });
  assert.strictEqual(wkOf(sim(d2), w2, 1), wkOf(Z, w2, 1));
});

// A league answers kona_player_info with this week's stats only unless the weeks are asked for by id. Without them every round of the
// bracket showed the same projected score (the rest-of-season figure per game).
test('weekly projections: the request names each week to come by stat id, and the answer is read per week', () => {
  const f = SIM.weeklyFilter([7, 9], 2026, 14).players;
  assert.deepStrictEqual(f.filterIds.value, [7, 9]);
  assert.deepStrictEqual(f.filterStatsForTopScoringPeriodIds.additionalValue, ['11202614', '11202615', '11202616', '11202617', '11202618']);
  assert.strictEqual(SIM.weeklyFilter([7], 2026, 9).players.filterStatsForTopScoringPeriodIds.additionalValue[0], '1120269', 'the week is not padded');
  const st = (wk, v, o) => ({ seasonId: 2026, scoringPeriodId: wk, statSourceId: 1, statSplitTypeId: 1, appliedTotal: v, ...o });
  const r = { players: [{ id: 7, player: { id: 7, stats: [st(13, 5), st(14, 10), st(15, 12), st(16, 8), st(15, 99, { seasonId: 2025 }), st(15, 99, { statSourceId: 0 }), st(17, undefined)] } }, { id: 9, player: { id: 9, stats: [] } }] };
  assert.deepStrictEqual(SIM.weeklyParse(r, 2026, 14), { 7: { 14: 10, 15: 12, 16: 8 } });
  assert.deepStrictEqual(SIM.weeklyParse(null, 2026, 14), {});
});

test('the bracket scores each round from that week\'s own projections', () => {
  const d = league(), base = sim(d);
  const of = (Z, r, id) => { for (const g of Z.bracket.rounds[r].games) { if (g.a === id) return g.am; if (g.b === id) return g.bm; } return null; };
  const id = base.bracket.champ, R = base.bracket.rounds.length;
  assert.ok(R >= 2);
  // without weekly projections a team has the same score in every round (no byes in the playoff weeks of this fixture would change it)
  const wkOfRound = r => Number(/Weeks? (\d+)/.exec(base.bracket.rounds[r].name)[1]);
  const team = d.teams.find(t => t.id === id);
  const weekly = Object.fromEntries(team.roster.entries.map(e => [e.playerPoolEntry.player.id, { [wkOfRound(R - 1)]: 40 }]));
  const Z = sim(d, { weekly });
  assert.strictEqual(of(Z, R - 2, id), of(base, R - 2, id));
  assert.notStrictEqual(of(Z, R - 1, id), of(Z, R - 2, id));
});

// AS-04 / TB-02: in a real playoff week the bracket showed the pre-game numbers (74%) while the scorebug's model had 90%
const asLive = [{ h: { id: 6, live: 120, varr: 400, act: 60 }, a: { id: 3, live: 160, varr: 500, act: 80 } }, { h: { id: 5, live: 110, varr: 300, act: 55 }, a: { id: 4, live: 150, varr: 300, act: 70 } },
  { h: { id: 7, live: 140, varr: 300, act: 70 }, a: { id: 8, live: 90, varr: 300, act: 40 } }];
const scorebugP = (x, y) => SIM.phi((x.live - y.live) / Math.sqrt(x.varr + y.varr));
test('AS-04: the round in progress finds its live matchup whichever team ESPN lists at home, with the scorebug model\'s chance', () => {
  const po = [wbGame(11, 3, 6, { winner: 'UNDECIDED' }), wbGame(11, 4, 5, { winner: 'UNDECIDED' })];   // the live matchups list 6 v 3 and 5 v 4
  const Z = sim(league({ nPO: 6, regN: 10, cur: 11, playoff: po }), { liveMs: asLive });
  const g36 = Z.bracket.rounds[0].games.find(g => [g.a, g.b].includes(3)), g45 = Z.bracket.rounds[0].games.find(g => [g.a, g.b].includes(4));
  for (const g of [g36, g45]) assert.ok(g.live, 'the game in progress is live');
  const p3 = g36.a === 3 ? g36.p : 1 - g36.p;
  assert.ok(Math.abs(p3 - scorebugP(asLive[0].a, asLive[0].h)) < 1e-9, `bracket ${p3} vs scorebug model ${scorebugP(asLive[0].a, asLive[0].h)}`);
  assert.strictEqual(g36.a === 3 ? g36.as : g36.bs, 80, 'team 3 has its own points so far, not its opponent\'s');
  assert.ok(Math.abs((g36.a === 3 ? g36.am : g36.bm) - 160) < 1e-9);
});

test('AS-04: without ESPN\'s winners-bracket entries the live matchups still drive the round in progress; one count-only log line', () => {
  const lines = [];
  for (const playoff of [[], [{ matchupPeriodId: 11, playoffTierType: 'NONE', home: { teamId: 6 }, away: { teamId: 3 } }]]) {
    const Z = sim(league({ nPO: 6, regN: 10, cur: 11, playoff }), { liveMs: asLive, log: s => lines.push(s) });
    const r0 = Z.bracket.rounds[0].games;
    assert.ok(r0.every(g => g.live), 'both quarterfinals use the live scores');
    const g36 = r0.find(g => [g.a, g.b].includes(3));
    assert.ok(Math.abs((g36.a === 3 ? g36.p : 1 - g36.p) - scorebugP(asLive[0].a, asLive[0].h)) < 1e-9);
    assert.ok(!r0.some(g => [g.a, g.b].includes(7)), 'a consolation game between non-playoff teams is never taken');
    // title odds follow: team 6 trails 160 to 120 with a combined sd of 30, so it rarely survives
    assert.ok(Z.standings.find(r => r.id === 6).fin < 0.15);
  }
  assert.strictEqual(lines.length, 1, 'logged once per season and period');
  assert.match(lines[0], /^season: playoff period 11: 2 bracket games not decided, 0 live through ESPN's winners bracket, 2 through the live matchups, 0 without a live matchup/);
  assert.ok(!/Team/.test(lines[0]), 'no names');
});

test('AL-01: the effective week is capped at the league\'s final scoring period, with the matchup period that holds it', () => {
  const st = (sp, extra = {}, ss = {}) => ({ scoringPeriodId: sp, status: { currentMatchupPeriod: 17, finalScoringPeriod: 17, ...extra }, settings: { scheduleSettings: { matchupPeriodCount: 14, playoffTeamCount: 6, ...ss } } });
  assert.deepStrictEqual(SIM.capPeriod(st(17)), { sp: 17, mp: 17, over: false, raw: 17 });
  assert.deepStrictEqual(SIM.capPeriod(st(18)), { sp: 17, mp: 17, over: true, raw: 18 });
  assert.deepStrictEqual(SIM.capPeriod(st(18, { currentMatchupPeriod: 18 })), { sp: 17, mp: 17, over: true, raw: 18 }, 'regular season + 3 rounds');
  // two-week rounds: matchupPeriods says which matchup period holds week 17
  assert.strictEqual(SIM.capPeriod(st(18, { currentMatchupPeriod: 18 }, { matchupPeriodCount: 13, matchupPeriods: { 13: [13], 14: [14, 15], 15: [16, 17] } })).mp, 15);
  assert.deepStrictEqual(SIM.capPeriod(st(9, { currentMatchupPeriod: 9 })), { sp: 9, mp: 9, over: false, raw: 9 });
  assert.strictEqual(SIM.capPeriod({ scoringPeriodId: 18, status: { currentMatchupPeriod: 17 } }).over, false, 'no final period known: nothing is capped');
});

test('TB-03: roundOf names the playoff round of a matchup from ESPN\'s tier or the bracket, else Consolation', () => {
  const bracket = { rounds: [{ games: [{ a: 4, b: 5 }, { a: 3, b: 6 }] }, { games: [{ a: 1, b: 4 }] }, { games: [] }] };
  const R = o => SIM.roundOf({ regN: 14, nPO: 6, bracket, ...o });
  assert.strictEqual(R({ mp: 14, pair: [4, 5] }), null, 'regular season');
  assert.strictEqual(R({ mp: 15, pair: [5, 4] }), 'Quarterfinal', 'from the bracket, either order');
  assert.strictEqual(R({ mp: 15, pair: [7, 8], tier: 'NONE' }), 'Consolation');
  assert.strictEqual(R({ mp: 15, pair: [7, 8], tier: 'LOSERS_CONSOLATION_LADDER', bracket: null }), 'Consolation');
  assert.strictEqual(R({ mp: 16, pair: [9, 10], tier: 'WINNERS_BRACKET', bracket: null }), 'Semifinal');
  assert.strictEqual(R({ mp: 17, pair: [1, 3], tier: 'WINNERS_BRACKET' }), 'Championship');
  assert.strictEqual(R({ mp: 18, pair: [1, 3], tier: 'WINNERS_BRACKET' }), null, 'past the last round');
  assert.strictEqual(R({ mp: 15, pair: [7, 8], bracket: null }), null, 'nothing says which game it is');
  assert.strictEqual(SIM.roundOf({ mp: 11, regN: 10, nPO: 0, pair: [1, 2] }), null, 'no playoffs');
});

test('AC-04: a row lists the odds that are settled (sure); everything else may only be what the simulations produced', () => {
  const reg = sim(league({ nPO: 6 }));
  assert.ok(reg.standings.every(r => !r.sure.includes('po') && !r.sure.includes('champ')), 'regular season: nothing is settled');
  assert.ok(sim(league({ n: 4, nPO: 4 })).standings.every(r => r.sure.includes('po') && r.sure.includes('bye')), 'every team in, no byes');
  // semifinals played (1 beat 4, 3 beat 2): the finalists are settled at final 1, the losers and the teams outside at 0
  const po = [wbGame(11, 1, 4, { winner: 'HOME', home: { teamId: 1, totalPoints: 120 }, away: { teamId: 4, totalPoints: 100 } }), wbGame(11, 2, 3, { winner: 'AWAY', home: { teamId: 2, totalPoints: 95 }, away: { teamId: 3, totalPoints: 105 } }), wbGame(12, 1, 3)];
  const Z = sim(league({ n: 8, nPO: 4, regN: 10, cur: 12, playoff: po })), by = id => Z.standings.find(r => r.id === id);
  for (const id of [1, 3]) { assert.strictEqual(by(id).fin, 1); assert.ok(by(id).sure.includes('fin')); assert.ok(!by(id).sure.includes('champ'), 'the final is still to play'); }
  for (const id of [2, 4, 7]) { assert.strictEqual(by(id).champ, 0); assert.ok(by(id).sure.includes('champ') && by(id).sure.includes('fin')); }
  assert.ok(Z.standings.every(r => r.sure.includes('po') && r.sure.includes('bye')), 'postseason seeds are real');
});

test('weekly projections: the weeks an answer leaves out are found and folded in one by one', () => {
  const v = { 7: { 15: 10 }, 9: { 15: 4, 16: 6 } };
  assert.deepStrictEqual(SIM.weeklyMissing(v, 15, 17), [17], 'week 16 is there for one player, 17 for none');
  assert.deepStrictEqual(SIM.weeklyMissing({ 7: { 15: 10 } }, 15, 17), [16, 17]);
  assert.deepStrictEqual(SIM.weeklyMissing({ 7: { 15: 10 } }, 15), [16, 17, 18], 'to the end of the NFL season without a last week');
  assert.deepStrictEqual(SIM.weeklyMissing({ 7: { 17: 1 } }, 17, 17), [], 'nothing after the last week');
  assert.deepStrictEqual(SIM.weeklyMissing(null, 17, 30), [18], 'never past week 18');
  // the one-week request names one stat id, and its answer adds only that week, never over a number already there, new players included
  assert.deepStrictEqual(SIM.weeklyFilter([7], 2026, 16, 16).players.filterStatsForTopScoringPeriodIds.additionalValue, ['11202616']);
  const more = SIM.weeklyParse({ players: [{ id: 7, player: { id: 7, stats: [{ seasonId: 2026, statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, appliedTotal: 12 }, { seasonId: 2026, statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 17, appliedTotal: 99 }] } },
    { id: 9, player: { id: 9, stats: [{ seasonId: 2026, statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, appliedTotal: 1 }] } },
    { id: 11, player: { id: 11, stats: [{ seasonId: 2026, statSourceId: 1, statSplitTypeId: 1, scoringPeriodId: 16, appliedTotal: 3 }] } }] }, 2026, 16);
  assert.deepStrictEqual(SIM.weeklyMerge(v, more, 16), { 7: { 15: 10, 16: 12 }, 9: { 15: 4, 16: 6 }, 11: { 16: 3 } });
  assert.deepStrictEqual(SIM.weeklyMerge({}, null, 16), {});
});
