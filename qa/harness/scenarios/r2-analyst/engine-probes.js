// R2 analyst probes of mktproj.js (current build). Run: node qa/harness/scenarios/r2-analyst/engine-probes.js
const MP = require('../../../../mktproj.js');
const W = MP.weightsFrom(null);       // ESPN PPR defaults
const show = (nm, r) => console.log(nm.padEnd(78), r ? `mean ${r.mean} [P10 ${r.floor}, P90 ${r.ceil}] q=${r.quality} ` + r.coverage.map(c => `${c.key}:${c.src}${c.n}${c.nWide ? '/w' + c.nWide : ''}${c.reason ? '(' + c.reason + ')' : ''}`).join(' ') + ' E=' + r.det.stats.map(s => s.key + ':' + s.exp).join(',') : 'null (ESPN fallback)');
const Q = (line, bid, ask, last) => ({ line, bid, ask, last, status: 'active' });
const L = pairs => pairs.map(([l, p]) => ({ line: l, last: p, bid: Math.max(0, p - .01), ask: Math.min(1, p + .01), status: 'active' }));
const base = { w: W, frac: 1, act: 0, proj: 12, a: { st: {}, ap: {} }, pr: { st: {}, ap: { 43: 3 } } };
// 1. duplicate-strike: Kalshi 1+ and Polymarket 1+ count as 2 informative rungs
show('1a Kalshi TD 1+@.40 only', MP.project([{ ser: 'KXNFLTD', ladder: [Q('1+', .39, .41, .4)] }], base));
show('1b Kalshi 1+@.40 + Polymarket 1+@.42 (same strike twice)', MP.project([{ ser: 'KXNFLTD', ladder: [Q('1+', .39, .41, .4), { ...Q('1+', .41, .43, null), venue: 'Polymarket' }] }], base));
show('1c Kalshi 1+@.90 + PM 1+@.90 (heavy fave; Poisson from one strike)', MP.project([{ ser: 'KXNFLTD', ladder: [Q('1+', .89, .91, .9), { ...Q('1+', .89, .91, null), venue: 'Polymarket' }] }], base));
show('1d Kalshi 1+@.60 +PM 1+@.60', MP.project([{ ser: 'KXNFLTD', ladder: [Q('1+', .59, .61, .6), { ...Q('1+', .59, .61, null), venue: 'Polymarket' }] }], base));
show('1e 1+@.40 and 2+@.12 (two strikes)', MP.project([{ ser: 'KXNFLTD', ladder: L([['1+', .4], ['2+', .12]]) }], base));
// 2. 2 rungs on yards (identifies shape poorly)
show('2a rec yds only 60+@.5, 80+@.3', MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['60+', .5], ['80+', .3]]) }], base));
show('2b rec yds 60+@.5, 80+@.3, 100+@.15 (3 rungs, true lognormal-ish mean ~65y)', MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['60+', .5], ['80+', .3], ['100+', .15]]) }], base));
show('2c rec yds 100+@.12, 120+@.06 (deep tail only)', MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['100+', .12], ['120+', .06]]) }], base));
show('2d rec yds 100+@.12, 120+@.06 then 40+@.8 (full)', MP.project([{ ser: 'KXNFLRECYDS', ladder: L([['40+', .8], ['100+', .12], ['120+', .06]]) }], base));
// 3. wide-rung weighting: one wide rung vs tight rungs
const tight = [['40+', .75], ['60+', .5], ['80+', .28], ['100+', .12]];
const mk = (wideP, wideBid, wideAsk) => [...L(tight.filter(x => x[0] !== '60+')), Q('60+', wideBid, wideAsk, null)];
show('3a all tight', MP.project([{ ser: 'KXNFLRECYDS', ladder: L(tight) }], base));
show('3b 60+ is 0.10/0.90 wide (mid .50, honest)', MP.project([{ ser: 'KXNFLRECYDS', ladder: mk(.5, .1, .9) }], base));
show('3c 60+ is 0.30/0.95 wide (mid .625, biased)', MP.project([{ ser: 'KXNFLRECYDS', ladder: mk(.625, .3, .95) }], base));
show('3d 60+ wide 0.02/0.30 (mid .16) while tight neighbours .75/.28 (non-monotone)', MP.project([{ ser: 'KXNFLRECYDS', ladder: mk(.16, .02, .3) }], base));
// 4. all wide
show('4 every rung wide (.05/.45 ~ .25 each) -> quality?', MP.project([{ ser: 'KXNFLRECYDS', ladder: [Q('40+', .45, .85, null), Q('60+', .25, .65, null), Q('80+', .1, .5, null)] }], base));
// 5. bounds table: how high can a market mean go before fallback?
for (const [nm, lad, ser] of [['passYds 4 rungs 300/350/400/450', L([['300+', .6], ['350+', .45], ['400+', .3], ['450+', .18]]), 'KXNFLPASSYDS'], ['recYds extreme 150/200/250', L([['150+', .7], ['200+', .5], ['250+', .3]]), 'KXNFLRECYDS'], ['rec 10+@.6,12+@.45,14+@.3', L([['10+', .6], ['12+', .45], ['14+', .3]]), 'KXNFLREC'], ['rushYds 150/200/250', L([['150+', .6], ['200+', .4], ['250+', .2]]), 'KXNFLRSHYDS'], ['TD 1+@.8 2+@.5 3+@.2', L([['1+', .8], ['2+', .5], ['3+', .2]]), 'KXNFLTD']]) show('5 ' + nm, MP.project([{ ser, ladder: lad }], base));
// 6. 2+ rungs but one stat falls back inside a player: what does the mix do
const wr = [{ ser: 'KXNFLRECYDS', ladder: L([['40+', .75], ['60+', .5], ['80+', .28], ['100+', .12]]) }, { ser: 'KXNFLREC', ladder: L([['3+', .85]]) }, { ser: 'KXNFLTD', ladder: L([['1+', .4], ['2+', .08]]) }];
show('6 WR: recYds 4 rungs, rec 1 rung (falls back), TD 2 rungs', MP.project(wr, { ...base, proj: 15, pr: { st: {}, ap: { 42: 6.5, 53: 5, 43: 2.4 } } }));
// 7. P10/P90 honesty: draw from known truth, compare coverage of the quantiles
function truthTest(label, drawFn, ser, thresholds, scale) {
  const n = 40000, xs = []; for (let i = 0; i < n; i++) xs.push(drawFn());
  const surv = t => xs.filter(x => x >= t).length / n;
  const lad = L(thresholds.map(t => [t + '+', +surv(t).toFixed(3)]));
  const r = MP.project([{ ser, ladder: lad }], { w: W, frac: 1 });
  const pts = xs.map(x => x * scale).sort((a, b) => a - b);
  const q = f => pts[Math.floor(f * n)];
  const m = pts.reduce((a, b) => a + b, 0) / n;
  console.log(('7 ' + label).padEnd(40), `truth mean ${m.toFixed(2)} P10 ${q(.1).toFixed(2)} P90 ${q(.9).toFixed(2)} | engine mean ${r.mean} P10 ${r.floor} P90 ${r.ceil}`);
}
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
truthTest('rec yds lognormal(60, .55)', () => Math.exp(Math.log(60) + .55 * gauss()), 'KXNFLRECYDS', [20, 40, 60, 80, 100], .1);
truthTest('rec yds lognormal sparse 4 rungs', () => Math.exp(Math.log(60) + .55 * gauss()), 'KXNFLRECYDS', [30, 60, 90, 120], .1);
truthTest('rush yds mixture (RB1)', () => rnd() < .1 ? 0 : Math.max(0, 75 + 40 * gauss()), 'KXNFLRSHYDS', [25, 50, 75, 100, 125], .1);
truthTest('pass yds N(260,65)', () => Math.max(0, 260 + 65 * gauss()), 'KXNFLPASSYDS', [200, 250, 300, 350], .04);
// catches: negative binomial-ish via gamma-poisson
const pois = mu => { let L0 = Math.exp(-mu), k = 0, p = 1; do { k++; p *= rnd(); } while (p > L0); return k - 1; };
truthTest('catches poisson(5)', () => pois(5), 'KXNFLREC', [3, 5, 7, 9], 1);
truthTest('catches NB (mu5, over-dispersed)', () => pois(5 * (0.5 + rnd())), 'KXNFLREC', [3, 5, 7, 9], 1);
