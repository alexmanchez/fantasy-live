const MP = require('C:/Users/user/FantasyLive/mktproj.js');
const PROJ = (...a) => MP.project(...a) || { mean: null, floor: null, ceil: null, cov: [], det: { stats: [{ label: 'ESPN', exp: 'fallback to ESPN (null)' }] } };
const W = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 1 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 25, points: 6 }] } });
const L = (pairs, extra = {}) => pairs.map(([line, p]) => ({ line, last: p, status: 'active', ...extra }));
const show = (nm, r) => console.log(nm.padEnd(70), r ? `mean ${r.mean} [${r.floor}, ${r.ceil}] E[stat]=${r.det.stats.map(s => s.label + ':' + s.exp).join(',')}` : 'null');
// A. TD rung just hit (price 0.99+), ESPN actual not yet updated (cur=0)  -> lag window
show('A1 TD ladder only [1+ hit @1.0], ESPN TD=0 (lag)', PROJ([{ ser: 'KXNFLTD', ladder: [{ line: '1+', status: 'active', hit: true, last: 1 }] }], { w: W, act: 0, proj: 12, frac: .5, a: { st: {}, ap: {} }, pr: { st: {}, ap: { 43: 3 } } }));
show('A2 TD ladder [1+ hit, 2+ @.15], ESPN TD=0 (lag)', PROJ([{ ser: 'KXNFLTD', ladder: [{ line: '1+', status: 'active', hit: true, last: 1 }, { line: '2+', status: 'active', last: .15 }] }], { w: W, act: 0, proj: 12, frac: .5, a: { st: {}, ap: {} }, pr: { st: {}, ap: { 43: 3 } } }));
show('A3 same but ESPN TD=1 (caught up)', PROJ([{ ser: 'KXNFLTD', ladder: [{ line: '1+', status: 'active', hit: true, last: 1 }, { line: '2+', status: 'active', last: .15 }] }], { w: W, act: 6, proj: 12, frac: .5, a: { st: { 43: 1 }, ap: { 43: 6 } }, pr: { st: {}, ap: { 43: 3 } } }));
// B. rec ladder: yards rungs all passed, only a count ladder left
show('B WR rec-yds ladder all <= cur', PROJ([{ ser: 'KXNFLRECYDS', ladder: L([['60+', .99], ['80+', .98]]) }], { w: W, act: 12, proj: 14, frac: .3, a: { st: { 42: 120 }, ap: { 42: 12 } }, pr: { st: {}, ap: { 42: 7 } } }));
// C. game over-ish: frac .02, cur 70 yds, ladder 80+ at 6%, 100+ at 1%
show('C 2% left, 70 yds, 80+ @6%, 100+ @1%', PROJ([{ ser: 'KXNFLRECYDS', ladder: L([['80+', .06], ['100+', .01]]) }], { w: W, act: 7, proj: 7, frac: .02, a: { st: { 42: 70 }, ap: { 42: 7 } }, pr: { st: {}, ap: { 42: 6 } } }));
// D. empty-book rung: 60+ bid .01 ask .99 
show('D 3 rungs, middle rung is an empty book (.01/.99)', PROJ([{ ser: 'KXNFLRECYDS', ladder: [{ line: '40+', bid: .70, ask: .72, status: 'active' }, { line: '60+', bid: .01, ask: .99, status: 'active' }, { line: '80+', bid: .28, ask: .30, status: 'active' }] }], { w: W, frac: 1 }));
show('D0 same, without the empty rung', PROJ([{ ser: 'KXNFLRECYDS', ladder: [{ line: '40+', bid: .70, ask: .72, status: 'active' }, { line: '80+', bid: .28, ask: .30, status: 'active' }] }], { w: W, frac: 1 }));
// E. only one tail rung priced
show('E only 100+ rec yds @ 12% listed', PROJ([{ ser: 'KXNFLRECYDS', ladder: L([['100+', .12]]) }], { w: W, frac: 1 }));
// F. correlation influence: WR rec/recYds/TD with and without RHO
const wr = [{ ser: 'KXNFLRECYDS', ladder: L([['40+', .7], ['60+', .5], ['80+', .3], ['100+', .15]]) }, { ser: 'KXNFLREC', ladder: L([['3+', .85], ['5+', .55], ['7+', .25]]) }, { ser: 'KXNFLTD', ladder: L([['1+', .4], ['2+', .08]]) }];
show('F WR with RHO (shipped)', PROJ(wr, { w: W, frac: 1 }));
const fs = require('fs'); let src = fs.readFileSync('C:/Users/user/FantasyLive/mktproj.js', 'utf8').replace(/const RHO = \{[^}]*\};/, 'const RHO = {};').replace("require('./mktprice')", "require('C:/Users/user/FantasyLive/mktprice.js')");
const tmp = require('path').join(__dirname, '_mp_indep.js'); fs.writeFileSync(tmp, src);
show('F WR independent (RHO=0)', require(tmp).project(wr, { w: W, frac: 1 })); fs.unlinkSync(tmp);
// G. two-yardage-leg RB: rush ladder + rec ladder + TD, check combining
const rb = [{ ser: 'KXNFLRSHYDS', ladder: L([['50+', .75], ['75+', .45], ['100+', .2]]) }, { ser: 'KXNFLRECYDS', ladder: L([['20+', .6], ['40+', .2]]) }, { ser: 'KXNFLREC', ladder: L([['2+', .7], ['4+', .25]]) }, { ser: 'KXNFLTD', ladder: L([['1+', .55], ['2+', .12]]) }];
show('G RB rush+rec+TD', PROJ(rb, { w: W, frac: 1 }));
// H. sensitivity of mean to a 3c bid/ask error on TD rung
for (const p of [.37, .40, .43]) show('H TD 1+ @' + p + ' (+-3c noise)', PROJ([{ ser: 'KXNFLTD', ladder: L([['1+', p]]) }, { ser: 'KXNFLRECYDS', ladder: L([['60+', .5], ['80+', .3]]) }], { w: W, frac: 1 }));
