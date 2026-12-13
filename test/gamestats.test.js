const test = require('node:test');
const assert = require('node:assert');
const GST = require('../gamestats');
const { summary, GAME } = require('./fixtures/summary');

test('game stats: leaders are placed by team id, whatever order ESPN lists the teams in', () => {
  const s = GST.parse(summary(), GAME);
  assert.deepStrictEqual(s.leaders.map(l => l.k), ['passingYards', 'rushingYards', 'receivingYards', 'sacks', 'totalTackles']);
  const pass = s.leaders[0];
  assert.strictEqual(pass.label, 'Passing yards');
  assert.deepStrictEqual([pass.a.n, pass.a.pos, pass.a.v, pass.a.sub], ['C. Ward', 'QB', '122', '11/18']);
  assert.deepStrictEqual([pass.h.n, pass.h.v, pass.h.sub], ['J. Gough', '175', '14/19']);
  const sacks = s.leaders[3];
  assert.strictEqual(sacks.a, null, 'a team with no sack has no leader, not an invented one');
  assert.strictEqual(sacks.h.n, 'K. Josephs');
});

test('game stats: team stats keep ESPN\'s text, in a fixed order, with a number for the bar', () => {
  const s = GST.parse(summary(), GAME), by = Object.fromEntries(s.team.map(r => [r.k, r]));
  assert.deepStrictEqual(s.team.filter(r => r.main).map(r => r.label), ['Total yards', 'Turnovers', '1st downs', 'Penalties', '3rd down', '4th down', 'Red zone', 'Possession']);
  assert.deepStrictEqual([by.totalYards.a, by.totalYards.h, by.totalYards.an, by.totalYards.hn], ['148', '236', 148, 236]);
  assert.deepStrictEqual([by.thirdDownEff.a, by.thirdDownEff.h, by.thirdDownEff.an, by.thirdDownEff.hn], ['2/6', '4/7', 2, 4]);
  assert.deepStrictEqual([by.totalPenaltiesYards.a, by.totalPenaltiesYards.an], ['3-25', 3]);
  assert.deepStrictEqual([by.possessionTime.a, by.possessionTime.an, by.possessionTime.hn], ['13:42', 822, 978]);
  assert.strictEqual(s.team.filter(r => r.k === 'interceptions').length, 1, 'a stat ESPN lists twice is one row');
  assert.strictEqual(GST.barNum('1,204'), 1204);
  assert.strictEqual(GST.barNum('', 'time'), null);
});

test('game stats: box score per team with ESPN\'s columns, empty groups left out; scoring plays in order', () => {
  const s = GST.parse(summary(), GAME);
  assert.deepStrictEqual(s.box.a.map(c => c.k), ['passing', 'rushing', 'receiving', 'defensive', 'kicking']);
  const rec = s.box.h.find(c => c.k === 'receiving');
  assert.deepStrictEqual(rec.labels, ['REC', 'YDS', 'AVG', 'TD', 'LONG', 'TGTS']);
  assert.deepStrictEqual(rec.rows[0], { id: '9104', n: 'J. Wills', s: ['4', '88', '22.0', '1', '50', '5'] });
  assert.deepStrictEqual(s.scoring.map(p => [p.q, p.clk, p.away, p.ty, p.as, p.hs]), [[1, '9:14', false, 'TD', 0, 7], [1, '2:05', true, 'FG', 3, 7], [2, '6:31', false, 'TD', 3, 14]]);
});

test('game stats: a summary without these parts is empty, a broken one never throws', () => {
  assert.strictEqual(GST.parse(null, GAME), null);
  const e = GST.parse({}, GAME);
  assert.ok(GST.empty(e));
  assert.deepStrictEqual(e, { leaders: [], team: [], box: { a: [], h: [] }, scoring: [] });
  const odd = GST.parse({ leaders: 'x', boxscore: { teams: [null, { team: null }], players: [{ team: { id: 1 }, statistics: [{ name: 'passing', labels: null, athletes: [{}] }] }] }, scoringPlays: [null, {}] }, GAME);
  assert.ok(GST.empty(odd));
  assert.ok(!GST.empty(GST.parse(summary(), GAME)));
});
