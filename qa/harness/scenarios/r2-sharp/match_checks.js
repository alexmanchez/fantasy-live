// node qa/harness/scenarios/r2-sharp/match_checks.js : prop matching by name+team (D/ST, Jr collisions), hit ticks
const M = require('../../../../mktprice.js');
const mk = (ser, name, seg, n, b, a, l, x = {}) => ({ ticker: ser + '-26NOV30CARTB-' + seg + '-' + n, yes_sub_title: name + ': ' + n + '+', floor_strike: n - .5, status: 'active', result: '', yes_bid_dollars: String(b), yes_ask_dollars: String(a), last_price_dollars: String(l), previous_price_dollars: '0.1', volume_fp: '10', ...x });
const rows = [];
const add = (...a) => { const r = M.propRow(mk(...a), a[0], a[0]); if (r) rows.push(r); };
add('KXNFLTD', 'CAR Panthers D/ST', 'CARDST', 1, .1, .12, .11);
add('KXNFLTD', 'TB Buccaneers D/ST', 'TBDST', 1, .1, .12, .11);
add('KXNFLTD', 'Marvin Harrison', 'CARMHARRISON1', 1, .2, .22, .2);
add('KXNFLTD', 'Marvin Harrison Jr.', 'CARMHARRISON2', 1, .3, .32, .3);
add('KXNFLRECYDS', 'Marvin Harrison Jr.', 'CARMHARRISON2', 50, .3, .32, .3);
add('KXNFLRECYDS', 'Marvin Harrison', 'CARMHARRISON1', 50, .1, .12, .1);
const t = (full, pos, ab = 'CAR') => M.marketsOf(rows, { full, pos, g: { ab } }).map(m => m.seg + ':' + m.name + ':' + m.ser).join(' | ') || '(none)';
console.log('D/ST panthers :', t('Panthers D/ST', 'D/ST'));
console.log('MH Jr         :', t('Marvin Harrison Jr.', 'WR'));
console.log('MH no suffix  :', t('Marvin Harrison', 'WR'));
console.log('wrong team TB :', t('Marvin Harrison Jr.', 'WR', 'TB'));
console.log('ESPN name "Marvin Harrison Jr" (no dot)', t('Marvin Harrison Jr', 'WR'));
const p = { full: 'Marvin Harrison Jr.', pos: 'WR', g: { ab: 'CAR', state: 'LIVE' }, box: { recYds: 60, td: 0, rec: 3 } };
console.log('LIVE box 60 >= 50+:', JSON.stringify(M.pickProps(rows, p).map(i => ({ ser: i.ser, hit: i.hit, l: i.ladder.map(r => [r.line, r.p, r.src, r.hit]) }))));
console.log('PRE with box>=strike (stale box from earlier game?):', JSON.stringify(M.pickProps(rows, { ...p, g: { ab: 'CAR', state: 'PRE' } }).map(i => [i.ser, i.hit])));
console.log('FINAL box 49 vs 50+ still active (unsettled):', JSON.stringify(M.pickProps(rows, { ...p, g: { ab: 'CAR', state: 'FINAL' }, box: { recYds: 49 } }).filter(i => i.ser === 'KXNFLRECYDS').map(i => i.ladder.map(r => [r.line, r.p, r.src, r.hit, r.miss, r.status]))));
console.log('FINAL box 60 hit but Kalshi not yet settled:', JSON.stringify(M.pickProps(rows, { ...p, g: { ab: 'CAR', state: 'FINAL' } }).filter(i => i.ser === 'KXNFLRECYDS').map(i => i.ladder.map(r => [r.line, r.p, r.src, r.hit]))));
// settled yes then voided? result 'void'/'scalar'
const rv = M.propRow(mk('KXNFLRECYDS', 'Marvin Harrison Jr.', 'CARMHARRISON2', 70, 0, 0, 0, { status: 'finalized', result: 'scalar' }), 'KXNFLRECYDS', 'x');
console.log('finalized with result "scalar"/void:', JSON.stringify(M.pickProps([...rows, rv], { ...p, g: { ab: 'CAR', state: 'FINAL' } }).find(i => i.ser === 'KXNFLRECYDS').ladder.map(r => [r.line, r.p, r.src, r.hit, r.miss])));
