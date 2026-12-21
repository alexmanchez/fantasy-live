// Pure helpers of the Players, Season, Free agents and Projections tabs (src/renderer/boards.js), loaded with import().
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'boards.js')).href);

test('sortRows: high to low by default, nulls last both ways, stable ties, text A to Z', async () => {
  const B = await load();
  const rows = [{ n: 'c', v: 2 }, { n: 'a', v: null }, { n: 'b', v: 5 }, { n: 'd', v: 2 }, { n: 'e', v: NaN }];
  assert.deepStrictEqual(B.sortRows(rows, r => r.v).map(r => r.n), ['b', 'c', 'd', 'a', 'e']);
  assert.deepStrictEqual(B.sortRows(rows, r => r.v, 'asc').map(r => r.n), ['c', 'd', 'b', 'a', 'e']);
  assert.deepStrictEqual(B.sortRows(rows, r => r.n, 'asc').map(r => r.n), ['a', 'b', 'c', 'd', 'e']);
  assert.notStrictEqual(B.sortRows(rows, r => r.v), rows);
});

test('nextSort cycles natural direction, flipped, default; ariaSort names it', async () => {
  const B = await load();
  let s = B.nextSort(null, 'pts');
  assert.deepStrictEqual(s, { key: 'pts', dir: 'desc' });
  assert.strictEqual(B.ariaSort(s, 'pts'), 'descending');
  assert.strictEqual(B.ariaSort(s, 'td'), 'none');
  s = B.nextSort(s, 'pts'); assert.deepStrictEqual(s, { key: 'pts', dir: 'asc' });
  assert.strictEqual(B.ariaSort(s, 'pts'), 'ascending');
  assert.strictEqual(B.nextSort(s, 'pts'), null);
  assert.deepStrictEqual(B.nextSort(s, 'name', ['name']), { key: 'name', dir: 'asc' });
  assert.deepStrictEqual(B.nextSort({ key: 'name', dir: 'asc' }, 'name', ['name']), { key: 'name', dir: 'desc' });
});

test('tdRung reads the Kalshi 1+ rung; yardsItem the first yards prop; Sleeper points never count', async () => {
  const B = await load();
  const items = [
    { ser: 'KXNFLFFPTS', label: 'TD', main: { line: '1+', p: 0.9 } },
    { ser: 'KXNFLTD', label: 'TD', main: { line: '2+', p: 0.08, strike: 1.5 }, ladder: [{ line: '1+', strike: 0.5, p: 0.4, venue: 'Polymarket' }, { line: '1+', strike: 0.5, p: 0.38, venue: 'Kalshi' }, { line: '2+', strike: 1.5, p: 0.08 }] },
    { label: 'Rec yds', main: { line: '60+', p: 0.5 } }
  ];
  assert.strictEqual(B.tdRung(items).p, 0.38);
  assert.strictEqual(B.tdRung([{ label: 'TD', ladder: [{ strike: 0.5, hit: true, p: 0.2 }] }]).p, 1);
  assert.strictEqual(B.tdRung([{ label: 'TD', ladder: [{ strike: 0.5, p: null }] }]), null);
  assert.strictEqual(B.tdRung([]), null);
  assert.deepStrictEqual(B.yardsItem(items), { label: 'Rec yds', line: '60+', rung: { line: '60+', p: 0.5 }, yds: 60 });
  // TB-05: the position's main yardage stat, whatever order the props come in; the column sorts by the yards of the line
  const two = [{ label: 'Rec yds', main: { line: '15+', strike: 14.5, p: 0.5 } }, { label: 'Rush yds', main: { line: '60+', strike: 59.5, p: 0.48 } }, { label: 'Pass yds', main: { line: '250+', strike: 249.5, p: 0.51 } }];
  assert.strictEqual(B.yardsItem(two, 'RB').label, 'Rush yds'); assert.strictEqual(B.yardsItem(two, 'RB').yds, 60);
  assert.strictEqual(B.yardsItem(two, 'QB').label, 'Pass yds'); assert.strictEqual(B.yardsItem(two, 'QB').yds, 250);
  assert.strictEqual(B.yardsItem(two, 'WR').label, 'Rec yds'); assert.strictEqual(B.yardsItem(two.slice(1), 'TE').label, 'Rush yds', 'no receiving line: any other yards prop');
  assert.strictEqual(B.yardsItem([{ label: 'Catches', main: {} }]), null);
});

test('bandOf / barPos: P10 to P90 on a shared scale, clamped', async () => {
  const B = await load();
  const b = B.bandOf({ mean: 27, p10: 18.7, p90: 36.8 });
  assert.deepStrictEqual(b, { lo: 18.7, hi: 36.8, mean: 27 });
  assert.deepStrictEqual(B.bandOf({ mean: 5, floor: 1, ceil: 9 }), { lo: 1, hi: 9, mean: 5 });
  assert.strictEqual(B.bandOf({ mean: 5 }), null);
  assert.deepStrictEqual(B.barPos(b, 40), { l: 46.8, w: 45.3, m: 67.5 });
  assert.deepStrictEqual(B.barPos({ lo: -2, hi: 80, mean: null }, 40), { l: 0, w: 100, m: null });
  assert.strictEqual(B.barPos(b, 0), null);
});

test('gameWord: kickoff is plain dim time, a pill only while the game is on (on field / live / red zone), final and bye dim', async () => {
  const B = await load();
  const x = (state, pos = 'WR', ab = 'BUF', extra = {}) => ({ pos, out: false, g: { state, kick: 'Sun 1:00 PM', ab }, ...extra });
  const g = (poss, red = false) => ({ state: 'in', half: false, home: { ab: 'MIA', id: '15' }, away: { ab: 'BUF', id: '2' }, sit: { poss, red } });
  assert.deepStrictEqual(B.gameWord(x('PRE'), null), { t: 'Sun 1:00 PM', cls: 'dim' });
  assert.strictEqual(B.gameWord(x('PRE', 'WR', 'BUF', { out: true }), null).t, 'Out');
  assert.deepStrictEqual(B.gameWord(x('FINAL'), null), { t: 'Final', cls: 'dim' });
  assert.deepStrictEqual(B.gameWord(x('BYE'), null), { t: 'Bye', cls: 'dim' });
  assert.strictEqual(B.gameWord(x('LIVE'), g('2')).t, 'On field');
  assert.strictEqual(B.gameWord(x('LIVE'), g('2', true)).t, 'Red zone');
  assert.strictEqual(B.gameWord(x('LIVE'), g('15')).t, 'Live');
  assert.strictEqual(B.gameWord(x('LIVE', 'D/ST'), g('15')).t, 'On field');
  assert.strictEqual(B.gameWord(x('LIVE', 'K'), g('2')).t, 'Live');
  assert.strictEqual(B.gameWord(x('LIVE'), null).t, 'Live');
  assert.ok(B.gameWord(x('LIVE'), g('2')).pill && !B.gameWord(x('PRE'), null).pill);
});

test('colsWithData and ownTxt', async () => {
  const B = await load();
  const rows = [{ a: null, b: 1, c: '' }, { a: undefined, b: null, c: '' }];
  assert.deepStrictEqual(B.colsWithData(rows, { a: r => r.a, b: r => r.b, c: r => r.c }), { a: false, b: true, c: false });
  assert.deepStrictEqual(B.colsWithData([], { a: r => r.a }), { a: false });
  assert.strictEqual(B.ownTxt(43.2, -8), '43% (−8)');
  assert.strictEqual(B.ownTxt(43, 2.4), '43% (+2)');
  assert.strictEqual(B.ownTxt(43, 0.2), '43%');
  assert.strictEqual(B.ownTxt(null, 3), '–');
});

test('myPath: my games in week order with my win chance from either side; pfInt; groupSkips', async () => {
  const B = await load();
  const weeks = { 15: [{ h: 3, a: 1, hm: 100, am: 110, p: 0.3 }, { h: 2, a: 4, hm: 1, am: 2, p: 0.5 }], 14: [{ h: 1, a: 2, hm: 120, am: 100, p: 0.8, hact: 12, aact: 3 }] };
  const p = B.myPath(weeks, 1, { 2: 'Team B', 3: 'Team C' });
  assert.deepStrictEqual(p.map(r => [r.wk, r.oppName, r.me, r.them, +r.p.toFixed(2)]), [[14, 'Team B', 120, 100, 0.8], [15, 'Team C', 110, 100, 0.7]]);
  assert.strictEqual(p[0].act, 12);
  assert.deepStrictEqual(B.myPath(weeks, null), []);
  assert.strictEqual(B.pfInt(1480.04), '1,480');
  assert.strictEqual(B.pfInt(null), '–');
  const g = B.groupSkips([{ n: 'A', reason: 'x', labels: ['TD'] }, { n: 'B' }, { n: 'C', reason: 'x', labels: ['TD', 'Rec yds'] }]);
  assert.deepStrictEqual(g.map(x => [x.reason, x.names, x.labels]), [['x', ['A', 'C'], ['TD', 'Rec yds']], ['Too few Kalshi prices to project.', ['B'], []]]);
  assert.strictEqual(g[0].items[1].n, 'C');
});

test('AC-04: simPct is the app\'s percent rule; an unsettled simulated 0 or 1 reads <1% / >99%, a settled one 0% / 100%', async () => {
  const B = await load();
  assert.strictEqual(B.simPct(0.9996), '>99%'); assert.strictEqual(B.simPct(0.0004), '<1%');
  assert.strictEqual(B.simPct(1), '>99%', 'every simulated season, not a certainty'); assert.strictEqual(B.simPct(0), '<1%', 'no simulated season, not elimination');
  assert.strictEqual(B.simPct(1, true), '100%'); assert.strictEqual(B.simPct(0, true), '0%');
  assert.strictEqual(B.simPct(0.995), '>99%', 'the old rule printed 100% from 0.995 up'); assert.strictEqual(B.simPct(0.5), '50%'); assert.strictEqual(B.simPct(0.575), '57.5%');
  assert.strictEqual(B.simPct(null), '–');
  assert.deepStrictEqual(B.titleFav([{ id: 1, champ: 0.2 }, { id: 4, champ: 0.35 }, { id: 9, champ: 0.27 }]), { id: 4, p: 0.35 });
  assert.strictEqual(B.titleFav([]), null);
});

// a six-team bracket: seeds 1 (id 12) and 2 (id 8) bye; quarterfinals 9 v 15 and 3 v 4, in progress in Week 15 (matchup period 15)
const bracket = () => ({ seeds: [12, 8, 3, 9, 15, 4], byes: [12, 8], champ: 9, rounds: [
  { name: 'Quarterfinal · Week 15', games: [{ a: 9, b: 15, am: 158, bm: 133, p: 0.74, live: true, as: 76.9, bs: 76.9 }, { a: 3, b: 4, am: 146, bm: 130, p: 0.68, live: true, as: 78, bs: 84 }] },
  { name: 'Semifinal · Week 16', games: [{ a: 12, b: 9, am: 153, bm: 158, p: 0.45 }, { a: 8, b: 3, am: 132, bm: 146, p: 0.36 }] },
  { name: 'Final · Week 17', games: [{ a: 9, b: 3, am: 158, bm: 146, p: 0.61 }] }] });
const Zpo = (o = {}) => ({ cur: 15, regN: 14, phase: 'playoffs', bracket: bracket(), ...o });
test('TB-03: "Your path" in the playoffs: this round with the live chance, the next round\'s likely opponent, a bye, a loss, a missed field', async () => {
  const B = await load();
  // my quarterfinal in progress: the live chance from the snapshot (the scorebug model) replaces the bracket's pre-game one
  let P = B.playoffPath(Zpo(), 9, { opp: 15, p: 0.9 });
  assert.deepStrictEqual(P.rows.map(r => [r.kind, r.round, r.wk]), [['game', 'Quarterfinal', 'Week 15'], ['next', 'Semifinal', 'Week 16']]);
  assert.strictEqual(P.rows[0].opp, 15); assert.strictEqual(P.rows[0].p, 0.9); assert.strictEqual(P.rows[0].act, 76.9); assert.ok(P.rows[0].now && P.rows[0].live);
  assert.strictEqual(P.rows[1].opp, 12, 'the 1 seed waits in the semifinal'); assert.strictEqual(P.rows[1].alt, null, 'a bye team has no feeding game');
  assert.ok(Math.abs(P.rows[1].p - 0.55) < 1e-9, 'my chance if I advance');
  // the live chance is used only against the right opponent
  assert.strictEqual(B.playoffPath(Zpo(), 9, { opp: 4, p: 0.9 }).rows[0].p, 0.74);
  // from the opponent's side: chances flip; the bracket advanced the favourite, so "if you advance" names its opponent without a chance
  P = B.playoffPath(Zpo(), 15, null);
  assert.ok(Math.abs(P.rows[0].p - 0.26) < 1e-9); assert.strictEqual(P.rows[1].opp, 12); assert.strictEqual(P.rows[1].p, null);
  // a bye seed: the bye this week, then the winner of the quarterfinal that feeds the semifinal
  P = B.playoffPath(Zpo(), 12, null);
  assert.deepStrictEqual(P.rows.map(r => r.kind), ['bye', 'next']);
  assert.ok(P.rows[0].now); assert.strictEqual(P.rows[1].opp, 9); assert.strictEqual(P.rows[1].alt, 15); assert.ok(Math.abs(P.rows[1].altP - 0.74) < 1e-9);
  // a lost quarterfinal ends the path
  const z = Zpo({ cur: 16 }); Object.assign(z.bracket.rounds[0].games[0], { done: true, live: false, p: 0, as: 120, bs: 130 });
  P = B.playoffPath(z, 9, null);
  assert.ok(P.out); assert.deepStrictEqual(P.rows.map(r => [r.kind, r.done, r.won]), [['game', true, false]]);
  // a team outside the field
  P = B.playoffPath(Zpo(), 7, null);
  assert.ok(P.missed); assert.deepStrictEqual(P.rows, []);
  assert.strictEqual(B.playoffPath({ bracket: null }, 9), null);
});

// AM-01 / AC-05: the "who has been closer" card states counts and the sample, and names a side only with acc.call (acclog.js rule)
test('accH: "too early to call" without a call, a percentage only with one, player-games not players', async () => {
  const { accH } = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'renderer', 'dis.js')).href);
  const txt = h => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  const even = txt(accH({ n: 107, mkt: 58, espn: 45, tie: 4, maeMkt: 5.5, maeEspn: 5.7, weeks: 2, call: null, flagged: { n: 14, mkt: 8, espn: 6, tie: 0, call: null } }));
  assert.ok(even.includes("So far it's about even: market closer for 58 player-games, ESPN for 45, 4 tied."), even);
  assert.ok(even.includes('Too early to call (2 weeks)'));
  assert.ok(even.includes('Average miss: market 5.5, ESPN 5.7 pts.'));
  assert.ok(even.includes("Flagged gaps: 8 went the market's way, 6 ESPN's. Too few to judge."));
  assert.ok(!/%/.test(even), 'no percentage without a call');
  const sig = txt(accH({ n: 300, mkt: 180, espn: 110, tie: 10, maeMkt: 5.1, maeEspn: 5.9, weeks: 5, call: 'mkt', flagged: { n: 40, mkt: 30, espn: 10, tie: 0, call: 'mkt' } }));
  assert.ok(sig.includes('Market closer for 180 of 290 player-games (62%), ESPN for 110, 10 tied.'), sig);
  assert.ok(sig.includes("Flagged gaps: 30 of 40 went the market's way."));
  assert.ok(txt(accH({ n: 0 })).includes('Nothing logged yet'));
});
