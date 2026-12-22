'use strict';
// Expected fantasy points (ep.js): reading ffopportunity's weekly file, matching its players to ESPN's, league scoring, the flags.
const test = require('node:test'), assert = require('node:assert');
const EP = require('../ep');

const COLS = ['season', 'posteam', 'week', 'game_id', 'player_id', 'full_name', 'position', ...EP.STATS.flatMap(s => [s[0], s[1]]), ...EP.VOL.map(v => v[0])];
const line = (o, v = {}) => COLS.map(c => (c in o ? o[c] : v[c] || 0)).join(',');
const csv = rows => [COLS.join(','), ...rows].join('\n') + '\n';
// a receiver's week: 8 targets worth 5 catches, 60 yards and 0.5 touchdowns; `got` is what he did with them
const wr = (id, name, tm, wk, got = {}) => line({ season: 2026, posteam: tm, week: wk, game_id: 'g', player_id: id, full_name: name, position: 'WR' },
  { rec_attempt: 8, rec_air_yards: 90, receptions_exp: 5, rec_yards_gained_exp: 60, rec_touchdown_exp: 0.5, receptions: 5, rec_yards_gained: 60, rec_touchdown: 0, ...got });
const PPR = [{ statId: 53, points: 1 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 24, points: 0.1 }, { statId: 25, points: 6 }, { statId: 3, points: 0.04 }, { statId: 4, points: 4 }, { statId: 20, points: -2 }];

test('parse: one player per id, weeks kept, the newest week named, other seasons and nameless rows dropped', () => {
  const s = EP.parse(csv([wr('00-1', 'Avery Ashgrove', 'BUF', 1), wr('00-1', 'Avery Ashgrove', 'MIA', 3), wr('00-2', 'Blake Brightwater', 'KC', 2),
    wr('00-9', 'NA', 'KC', 2), line({ season: 2025, posteam: 'KC', week: 5, player_id: '00-3', full_name: 'Old Season', position: 'WR' })]), 2026);
  assert.strictEqual(s.season, 2026); assert.strictEqual(s.thru, 3); assert.strictEqual(s.players.length, 2);
  const a = s.players.find(p => p.id === '00-1');
  assert.deepStrictEqual(Object.keys(a.w), ['1', '3']); assert.strictEqual(a.tm, 'MIA', 'the team of his newest week'); assert.strictEqual(a.pos, 'WR');
  assert.ok(EP.clean(JSON.parse(JSON.stringify(s))), 'what parse writes, clean reads back');
});
test('parse: a file without the expected columns or without this season is an error, never an empty store', () => {
  assert.throws(() => EP.parse('<html>Not Found</html>', 2026), /column/);
  assert.throws(() => EP.parse(csv([wr('00-1', 'Avery Ashgrove', 'BUF', 1)]), 2031), /no rows/);
  assert.strictEqual(EP.clean({ season: 2026, thru: 3, players: [{ k: 'x', w: { 1: [1, 2] } }] }), null);
  assert.strictEqual(EP.clean(null), null);
});
test('parse: a quoted name with a comma stays one field', () => {
  const row = wr('00-1', '"Ashgrove, Avery"', 'BUF', 1);
  assert.strictEqual(EP.parse(csv([row]), 2026).players[0].n, 'Ashgrove, Avery');
});
test('find: by name whatever the punctuation, accents or suffix; position and team settle namesakes; never a guess', () => {
  const s = EP.parse(csv([wr('00-1', 'Amon-Ra St. Brown', 'DET', 1), wr('00-2', 'Marvin Harrison Jr.', 'ARI', 1), wr('00-3', 'Josh Allen', 'BUF', 1), wr('00-4', 'Josh Allen', 'JAX', 1),
    line({ season: 2026, posteam: 'LA', week: 1, player_id: '00-5', full_name: 'Nameless Position', position: 'NA' }, { rec_attempt: 3 })]), 2026);
  assert.strictEqual(EP.find(s, { full: 'Amon-Ra St Brown', pos: 'WR', ab: 'DET' }).id, '00-1');
  assert.strictEqual(EP.find(s, { full: 'Marvin Harrison', pos: 'WR', ab: 'ARI' }).id, '00-2');
  assert.strictEqual(EP.find(s, { full: 'Josh Allen', pos: 'WR', ab: 'JAC' }).id, '00-4', 'JAC and JAX are one team');
  assert.strictEqual(EP.find(s, { full: 'Josh Allen', pos: 'WR', ab: 'KC' }), null, 'two namesakes and no team to tell them apart');
  assert.strictEqual(EP.find(s, { full: 'Josh Allen', pos: 'QB', ab: 'KC' }), null, 'a namesake at another position on another team is not him');
  assert.strictEqual(EP.find(s, { full: 'Nameless Position', pos: 'TE', ab: 'LAR' }).id, '00-5', 'no position in the file: the team has to match');
  assert.strictEqual(EP.find(s, { full: 'Nameless Position', pos: 'TE', ab: 'SEA' }), null);
  assert.strictEqual(EP.find(s, { full: 'Bills D/ST', pos: 'D/ST', ab: 'BUF' }), null);
  assert.strictEqual(EP.find(null, { full: 'Josh Allen', pos: 'QB', ab: 'BUF' }), null);
});
test('weights: the league\'s own points, the position\'s override, full PPR only when the settings are unknown', () => {
  const half = EP.weights([{ statId: 53, points: 0.5, pointsOverrides: { 6: 1 } }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 99, points: 1 }], 'WR');
  assert.strictEqual(half[53], 0.5); assert.strictEqual(half[99], undefined);
  assert.strictEqual(EP.weights([{ statId: 53, points: 0.5, pointsOverrides: { 6: 1 } }], 'TE')[53], 1, 'TE premium');
  assert.strictEqual(EP.weights(null, 'WR')[53], 1);
  assert.notStrictEqual(half.key, EP.weights(null, 'WR').key);
});
test('weeks and summary: both sides scored from the same stats with the league\'s settings', () => {
  const s = EP.parse(csv([wr('00-1', 'Avery Ashgrove', 'BUF', 1, { receptions: 3, rec_yards_gained: 20 }), wr('00-1', 'Avery Ashgrove', 'BUF', 2, { rec_touchdown: 1 })]), 2026);
  const p = s.players[0], w = EP.weights(PPR, 'WR'), rows = EP.weeks(p, w);
  assert.deepStrictEqual(rows.map(r => [r.wk, r.act, r.exp, r.tgt]), [[1, 5, 14, 8], [2, 17, 14, 8]]);   // expected: 5 + 6 + 3
  const half = EP.weeks(p, EP.weights([{ statId: 53, points: 0.5 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }], 'WR'));
  assert.deepStrictEqual(half.map(r => [r.act, r.exp]), [[3.5, 11.5], [14.5, 11.5]]);
  const m = EP.summary(p, w, s.thru);
  assert.deepStrictEqual([m.g, m.act, m.exp, m.d, m.tdA, m.tdE, m.thru], [2, 11, 14, -3, 1, 1, 2]);
  assert.strictEqual(m.flag, undefined, 'two games are too few for a flag');
});
test('a quarterback: incompletions and interceptions count on both sides, attempts are the same', () => {
  const q = line({ season: 2026, posteam: 'BUF', week: 1, player_id: '00-7', full_name: 'Corin Coldbrook', position: 'QB' },
    { pass_attempt: 30, pass_completions: 20, pass_completions_exp: 18, pass_yards_gained: 250, pass_yards_gained_exp: 200, pass_touchdown: 2, pass_touchdown_exp: 1.5, pass_interception: 1, pass_interception_exp: 0.5 });
  const p = EP.parse(csv([q]), 2026).players[0];
  const r = EP.weeks(p, EP.weights([...PPR, { statId: 2, points: -0.5 }, { statId: 0, points: 0.1 }], 'QB'))[0];
  assert.strictEqual(r.act, 14);    // 10 + 8 - 2 - 5 incompletions + 3 attempts
  assert.strictEqual(r.exp, 10);    // 8 + 6 - 1 - 6 + 3
});
test('flags: buy low needs three recent games, a real workload and a clear gap; old weeks do not count', () => {
  const mk = (got, wks) => { const s = EP.parse(csv(wks.map(wk => wr('00-1', 'Avery Ashgrove', 'BUF', wk, got))), 2026); return EP.summary(s.players[0], EP.weights(PPR, 'WR'), 12); };
  const cold = { receptions: 3, rec_yards_gained: 30 }, hot = { rec_touchdown: 1, rec_yards_gained: 90 };
  assert.strictEqual(mk(cold, [9, 10, 11, 12]).flag, 'buy');
  assert.deepStrictEqual([mk(cold, [9, 10, 11, 12]).l.from, mk(cold, [9, 10, 11, 12]).l.to, mk(cold, [9, 10, 11, 12]).l.g], [9, 12, 4]);
  assert.strictEqual(mk(hot, [10, 11, 12]).flag, 'hot');
  assert.strictEqual(mk(cold, [11, 12]).flag, undefined, 'two games');
  assert.strictEqual(mk({}, [9, 10, 11, 12]).flag, undefined, 'scoring about his workload');
  const stale = mk(cold, [1, 2, 3, 4]);
  assert.strictEqual(stale.flag, undefined); assert.strictEqual(stale.l, undefined, 'September says nothing about now');
  assert.strictEqual(mk(cold, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).l.g, EP.RECENT);
  assert.strictEqual(EP.flagOf({ g: 4, exp: 5, d: -4 }), null, 'a small workload is never a buy');
  assert.strictEqual(EP.flagOf({ g: 4, exp: 20, d: -3 }), null, 'under a quarter of the expected number');
  assert.strictEqual(EP.flagOf({ g: 4, exp: 20, d: -5 }), 'buy');
});
test('url: one file per season on GitHub', () => {
  assert.strictEqual(EP.url(2026), 'https://github.com/ffverse/ffopportunity/releases/download/latest-data/ep_weekly_2026.csv');
});
