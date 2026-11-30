// R2 analyst probes part 2: QB left tail, hit floor, lag, wide rungs, bounds near-miss, mid-game decay
const MP = require('../../../../mktproj.js');
const W = MP.weightsFrom(null);
const show = (nm, r) => console.log(nm.padEnd(70), r ? `mean ${r.mean} [P10 ${r.floor}, P90 ${r.ceil}] q=${r.quality} ` + r.coverage.map(c => `${c.key}:${c.src}${c.n}${c.reason ? '(' + c.reason + ')' : ''}`).join(' ') + ' E=' + r.det.stats.map(s => s.key + ':' + s.exp).join(',') : 'null (ESPN fallback)');
const L = pairs => pairs.map(([l, p]) => ({ line: l, last: p, bid: Math.max(0, p - .01), ask: Math.min(1, p + .01), status: 'active' }));
const H = (line) => ({ line, last: 1, bid: .99, ask: 1, status: 'active', hit: true });
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
// QB pass yds truth N(260,65), ladders of different depth
const xs = Array.from({ length: 60000 }, () => Math.max(0, 260 + 65 * gauss()));
const surv = t => xs.filter(x => x >= t).length / xs.length;
const pts = xs.map(x => x * .04).sort((a, b) => a - b); const q = f => pts[Math.floor(f * pts.length)];
console.log('QB truth mean', (pts.reduce((a, b) => a + b) / pts.length).toFixed(2), 'P10', q(.1).toFixed(2), 'P90', q(.9).toFixed(2));
for (const th of [[150, 200, 250, 300, 350], [200, 250, 300, 350], [225, 250, 275, 300, 325], [250, 275, 300]]) show('QB ladder ' + th.join('/'), MP.project([{ ser: 'KXNFLPASSYDS', ladder: L(th.map(t => [t + '+', +surv(t).toFixed(3)])) }], { w: W, frac: 1 }));
// hit floor: rec yds with 40+ and 60+ hit, ESPN lag shows 38 yds
const base = (o) => ({ w: W, frac: .5, act: 6, proj: 14, a: { st: { 42: 38 }, ap: { 42: 3.8 } }, pr: { st: {}, ap: { 42: 6 } }, ...o });
show('hit floor: 40+,60+ hit, 80+@.35, 100+@.12; ESPN says 38y', MP.project([{ ser: 'KXNFLRECYDS', ladder: [H('40+'), H('60+'), ...L([['80+', .35], ['100+', .12]])] }], base()));
show('same, ESPN caught up (62y)', MP.project([{ ser: 'KXNFLRECYDS', ladder: [H('40+'), H('60+'), ...L([['80+', .35], ['100+', .12]])] }], base({ a: { st: { 42: 62 }, ap: { 42: 6.2 } }, act: 6.2 })));
show('hit floor but only ONE informative rung left (100+@.12)', MP.project([{ ser: 'KXNFLRECYDS', ladder: [H('40+'), H('60+'), H('80+'), ...L([['100+', .12]])] }], base()));
// end of game: stat "hit" yet price remains .97 (not flagged hit) 
show('late game: 60+@.97 not flagged hit, 80+@.30, 100+@.08', MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['60+', .97], ['80+', .3], ['100+', .08]]) }], base({ frac: .1 })));
// bounds near-miss
show('rec 8+@.7 10+@.55 12+@.38 14+@.22 (elite PPR WR)', MP.project([{ ser: 'KXNFLREC', ladder: L([['8+', .7], ['10+', .55], ['12+', .38], ['14+', .22]]) }], base({ frac: 1, act: 0, a: { st: {}, ap: {} }, pr: null })));
show('same but late 25% left at 7 catches', MP.project([{ ser: 'KXNFLREC', ladder: L([['8+', .7], ['10+', .3], ['12+', .08]]) }], base({ frac: .25, act: 7, a: { st: { 53: 7 }, ap: { 53: 7 } }, pr: null })));
// Mean of market vs ESPN: if market says 2 TDs expected for a goal-line RB
show('RB TD 1+@.75, 2+@.30, 3+@.06 (elite goal-line)', MP.project([{ ser: 'KXNFLTD', ladder: L([['1+', .75], ['2+', .3], ['3+', .06]]) }], base({ frac: 1, act: 0, a: { st: {}, ap: {} }, pr: null })));
