// node qa/harness/scenarios/r2-sharp/fair_checks.js
const M = require('../../../../mktprice.js');
const f = (b, a, l) => { const r = M.fair({ bid: b, ask: a, last: l }); return JSON.stringify(r) + ' disp=' + (r.p == null ? '-' : Math.round(r.p * 100) + '%'); };
const cases = [
 ['tight', .48, .50, .49], ['wide .05/.60 last .21', .05, .60, .21], ['bid0 ask.11 last.21', 0, .11, .21], ['bid0 ask.11 last.05', 0, .11, .05],
 ['bid0 ask.11 no last', 0, .11, null], ['bid .30 no ask last .5', .30, null, .5], ['bid .30 no ask no last', .30, null, null],
 ['crossed bid .60 ask .50', .60, .50, .55], ['crossed bid .60 ask .40 last .2', .60, .40, .2], ['placeholder .01/.99 last .40', .01, .99, .40],
 ['placeholder .01/.99 no last', .01, .99, null], ['bid .02 ask .99', .02, .99, .5], ['bid .03 ask .99 (not placeholder)', .03, .99, .5],
 ['bid .05 ask .99', .05, .99, .3], ['bid .99 ask 1', .99, 1, .99], ['bid .98 ask .99', .98, .99, .98], ['bid 0 ask 1 last 0', 0, 1, 0], ['bid 0 ask 1 last .5', 0, 1, .5],
 ['bid .01 ask .02 last .01', .01, .02, .01], ['settled yes bid.99 ask 1.0 last 1', .99, 1, 1], ['settled: bid 1 ask 1', 1, 1, 1], ['settled no: 0/0/0', 0, 0, 0], ['settled no: 0/.01/.0', 0, .01, 0],
 ['bid 0 ask .01 last .01', 0, .01, .01], ['strings', '0.40', '0.45', '0.42'], ['NaN', NaN, .5, .3], ['empty strings', '', '', ''], ['last>ask bid>0 ok', .2, .3, .9],
 ['last below bid one-sided? bid.2 ask null last .1', .2, null, .1], ['ask 0.99 bid 0 last .8', 0, .99, .8], ['ask .995 bid.5', .5, .995, .6],
 ['float .07/.08', .07, .08, null], ['float .55/.56', .55, .56, null], ['float .145/.15', .145, .15, null], ['float .285/.29', .285, .29, null], ['float .575/.58', .575, .58, null],
 ['float .35/.36', .35, .36, null], ['float .14/.15', .14, .15, null], ['float .28/.29', .28, .29, null],
];
for (const [n, b, a, l] of cases) console.log(n.padEnd(46), f(b, a, l));
// rounding sweep: how many (bid,ask) cent pairs give a mid whose x100 is not exactly .0/.5 or rounds oddly
let odd = 0, ex = [];
for (let b = 1; b < 98; b++) for (let a = b + 1; a < 99; a += 1) {
  if ((a - b) % 2 === 0) continue; // odd-cent spread => mid is x.5 cents exactly
  const p = M.fair({ bid: b / 100, ask: a / 100 }).p, exact = (b + a) / 2, disp = Math.round(p * 100), want = Math.round(exact);
  if (disp !== want) { odd++; if (ex.length < 8) ex.push([b, a, p * 100, disp, want]); }
}
console.log('half-cent mids rounding differently from exact round-half-up:', odd, JSON.stringify(ex));
