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
  assert.deepStrictEqual(B.yardsItem(items), { label: 'Rec yds', line: '60+', rung: { line: '60+', p: 0.5 } });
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
