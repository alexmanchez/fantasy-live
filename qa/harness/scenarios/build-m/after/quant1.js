// node qa/harness/scenarios/analyst/quant1.js  -- sanity-check mktproj.js against hand calcs / synthetic truth
const MP = require('C:/Users/user/FantasyLive/mktproj.js');
const PROJ = (...a) => MP.project(...a) || { mean: null, floor: null, ceil: null, cov: [], det: { stats: [{ label: 'ESPN', exp: 'fallback to ESPN (null)' }] } };
const W = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 53, points: 1 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 25, points: 6 }, { statId: 24, points: 0.1 }, { statId: 3, points: 0.04 }, { statId: 4, points: 4 }] } });
const L = (pairs, extra = {}) => pairs.map(([line, p]) => ({ line, last: p, status: 'active', ...extra }));
const pois = (mu, k) => { let s = 0, t = Math.exp(-mu); for (let i = 0; i < k; i++) { s += t; t *= mu / (i + 1); } return 1 - s; }; // P(X>=k)

// 1. Poisson(5) catches -> ladder 3+,5+,7+ ; hand mean 5 pts (1 pt/rec)
const lad = [3, 5, 7].map(k => [k + '+', +pois(5, k).toFixed(3)]);
console.log('Poisson5 ladder', JSON.stringify(lad));
let r = PROJ([{ ser: 'KXNFLREC', ladder: L(lad) }], { w: W, frac: 1 });
console.log('catches only: mean', r.mean, 'floor', r.floor, 'ceil', r.ceil, 'exp', r.det.stats[0].exp, ' hand: mean 5; P10=2 -> 2, P90=8 (Poisson5: P(X<=2)=.125,P(X<=3)=.265, so P10 = 2; P90: P(X<=7)=.867,P(X<=8)=.932 -> 8)');

// 2. continuous truth: lognormal rec yds (mean ~60). Kalshi style rungs 20,40,60,80,100
function lnCDF(x, m, s) { const z = (Math.log(x) - m) / s; const e = t => { const sg = Math.sign(t); t = Math.abs(t); const u = 1 / (1 + .3275911 * t); return sg * (1 - (((((1.061405429 * u - 1.453152027) * u) + 1.421413741) * u - .284496736) * u + .254829592) * u * Math.exp(-t * t)); }; return .5 * (1 + e(z / Math.SQRT2)); }
for (const [m, s] of [[Math.log(50), 0.7], [Math.log(60), 0.55], [Math.log(25), 0.9]]) {
  const trueMean = Math.exp(m + s * s / 2);
  const rungs = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150].map(t => [t + '+', +(1 - lnCDF(t - 0.5, m, s)).toFixed(3)]);
  // sparse ladder like Kalshi lists (4-5 rungs)
  const sparse = [25, 50, 75, 100].map(t => [t + '+', +(1 - lnCDF(t - 0.5, m, s)).toFixed(3)]);
  // numeric true quantiles
  const q = pr => { let lo = 0.5, hi = 600; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (lnCDF(mid, m, s) < pr) lo = mid; else hi = mid; } return lo; };
  for (const [nm, ld] of [['dense', rungs], ['sparse', sparse]]) {
    const rr = PROJ([{ ser: 'KXNFLRECYDS', ladder: L(ld) }], { w: W, frac: 1 });
    console.log(`lognormal mean ${trueMean.toFixed(1)}y (${(trueMean * .1).toFixed(2)} pts) P10 ${(q(.1) * .1).toFixed(2)} P90 ${(q(.9) * .1).toFixed(2)} | ${nm}: engine mean ${rr.mean} floor ${rr.floor} ceil ${rr.ceil}`);
  }
}
// 3. TD-only: anytime 40% -> Poisson mu .51; points = 6*E[TD]; count dist
r = PROJ([{ ser: 'KXNFLTD', ladder: L([['1+', .4]]) }], { w: W, frac: 1 });
console.log('TD 40% single rung: mean', r.mean, 'floor', r.floor, 'ceil', r.ceil, 'E[TD]', r.det.stats[0].exp, ' hand Poisson: mu=-ln(.6)=.511 -> 3.07 pts; P(X=0)=.6 so floor 0 and P(>=1)=.4 -> ceil: P90 = 6 (P(X<=0)=.6,P(X<=1)=.91) -> 6 (since .91>.9) ');
r = PROJ([{ ser: 'KXNFLTD', ladder: L([['1+', .4], ['2+', .12]]) }], { w: W, frac: 1 });
console.log('TD 40%/12% (NB fit): mean', r.mean, 'ceil', r.ceil, 'E[TD]', r.det.stats[0].exp);
r = PROJ([{ ser: 'KXNFLTD', ladder: L([['1+', .4], ['2+', .08]]) }], { w: W, frac: 1 });
console.log('TD 40%/8%: mean', r.mean, 'E[TD]', r.det.stats[0].exp);
// 4. Rung probability source tests
const rung = MP._t.rung;
console.log('only ask .08 ->', JSON.stringify(rung({ line: '100+', ask: .08, bid: null, status: 'active' }, 'cont', 'KXNFLRECYDS')));
console.log('bid 0 ask .30 last .25 ->', JSON.stringify(rung({ line: '100+', ask: .3, bid: 0, last: .25, status: 'active' }, 'cont', 'KXNFLRECYDS')));
console.log('bid .02 ask .60 (58c wide) ->', JSON.stringify(rung({ line: '100+', ask: .6, bid: .02, last: .1, status: 'active' }, 'cont', 'KXNFLRECYDS')));
console.log('bid .01 ask .99 (empty book) ->', JSON.stringify(rung({ line: '60+', ask: .99, bid: .01, last: .4, status: 'active' }, 'cont', 'KXNFLRECYDS')));
// 5. Liquidity weighting: PAV equal weights. One illiquid wide rung drags a liquid one
const mono = MP._t.ladderFor(L([['40+', .60], ['60+', .62], ['80+', .20]]), 'cont', 'KXNFLRECYDS', 0);
console.log('PAV: liquid 40+@60, junk 60+@62 -> ', JSON.stringify(mono));
