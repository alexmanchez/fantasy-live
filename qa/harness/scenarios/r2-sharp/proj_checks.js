// node qa/harness/scenarios/r2-sharp/proj_checks.js : adversarial ladders through mktproj.project
const M = require('../../../../mktprice.js'), P = require('../../../../mktproj.js');
const R = (line, bid, ask, last, extra) => ({ line, strike: parseFloat(line) - 0.5, bid, ask, last, status: 'active', venue: 'Kalshi', hit: false, miss: false, ...M.fair({ bid, ask, last }), ...extra });
const run = (name, ser, ladder, opt = {}) => {
  const items = [{ ser, ladder }];
  const r = P.project(items, { act: 0, proj: 0, frac: 1, ...opt });
  console.log(name.padEnd(54), r ? `mean ${r.mean} p10-90 ${r.p10}-${r.p90} q=${r.quality} ` + r.coverage.map(c => `${c.key}:${c.src}:n${c.n}w${c.nWide}${c.reason ? ' (' + c.reason + ')' : ''}`).join(',') + (r.det.stats[0] ? ' exp=' + r.det.stats[0].exp : '') : 'null');
  return r;
};
console.log('--- 1. one distinct strike counted twice (Kalshi + Polymarket 1+)');
run('TD Kalshi 1+ only (.40)', 'KXNFLTD', [R('1+', .39, .41, .40)]);
run('TD Kalshi 1+ .40 + Poly 1+ .53', 'KXNFLTD', [R('1+', .39, .41, .40), R('1+', .50, .56, null, { venue: 'Polymarket', ticker: null })]);
run('TD Kalshi 1+ .40 + Poly 1+ .20 (disagree)', 'KXNFLTD', [R('1+', .39, .41, .40), R('1+', .18, .22, null, { venue: 'Polymarket', ticker: null })]);
run('TD 1+ .40 + 2+ .02 (normal)', 'KXNFLTD', [R('1+', .39, .41, .40), R('2+', .01, .03, .02)]);
run('TD 1+ .60 + 2+ .005 (below INFO_LO)', 'KXNFLTD', [R('1+', .59, .61, .60), R('2+', 0, .01, .005)]);
run('TD 1+ .60 + 2+ .01 (boundary)', 'KXNFLTD', [R('1+', .59, .61, .60), R('2+', 0, .02, .01)]);
console.log('--- 2. liquid single rung, other stats');
run('RecYds one rung 50+ @ .50 tight', 'KXNFLRECYDS', [R('50+', .49, .51, .50)]);
run('RecYds two rungs 50+ .50 / 100+ .10', 'KXNFLRECYDS', [R('50+', .49, .51, .50), R('100+', .09, .11, .10)]);
run('RecYds 3 rungs all wide', 'KXNFLRECYDS', [R('40+', .30, .60), R('60+', .20, .50), R('80+', .05, .40)]);
run('RecYds 2 wide rungs', 'KXNFLRECYDS', [R('40+', .30, .60), R('60+', .20, .50)]);
console.log('--- 3. bounds');
run('RecYds ladder says 250 expected', 'KXNFLRECYDS', [R('100+', .98, .99, .98), R('200+', .95, .96, .95), R('300+', .60, .65, .62)]);
run('RecYds 150+ .95 / 300+ .80', 'KXNFLRECYDS', [R('150+', .94, .96), R('300+', .79, .81)]);
run('Catches 20+ .9 / 25+ .8', 'KXNFLREC', [R('20+', .89, .91), R('25+', .79, .81)]);
run('PassYds 300+ .5 / 400+ .45 / 500+ .4', 'KXNFLPASSYDS', [R('300+', .49, .51), R('400+', .44, .46), R('500+', .39, .41)]);
console.log('--- 4. hit rung floor');
run('RecYds 50+ settled yes, 100+ .3, 150+ .1', 'KXNFLRECYDS', [R('50+', .99, 1, 1, { hit: true, p: 1 }), R('100+', .29, .31, .3), R('150+', .09, .11, .1)], { a: { st: { 42: 55 } }, act: 5.5 });
run('RecYds hit 50+ box, only 100+ left @.3', 'KXNFLRECYDS', [R('50+', .99, 1, 1, { hit: true }), R('100+', .29, .31, .3)], { a: { st: { 42: 55 } }, act: 5.5 });
run('RecYds ESPN cur 80 but 50+ hit, 150+ .2 /200+ .05', 'KXNFLRECYDS', [R('150+', .19, .21), R('200+', .04, .06)], { a: { st: { 42: 80 } }, act: 8 });
run('TD ladder hit 1+ settled, 2+ .1 / 3+ .02', 'KXNFLTD', [R('1+', 1, 1, 1, { hit: true }), R('2+', .09, .11), R('3+', .01, .03)], { a: { st: { 43: 1 } }, act: 6 });
run('TD ladder hit 1+ settled, 2+ only (n=1 informative)', 'KXNFLTD', [R('1+', 1, 1, 1, { hit: true }), R('2+', .09, .11)], { a: { st: { 43: 1 } }, act: 6 });
console.log('--- 5. crossed / empty / weird');
run('crossed book rungs', 'KXNFLRECYDS', [R('50+', .60, .40), R('100+', .30, .20)]);
run('non-monotone 50+ .2, 80+ .6', 'KXNFLRECYDS', [R('50+', .19, .21), R('80+', .59, .61)]);
run('all rungs placeholder 1/99', 'KXNFLRECYDS', [R('50+', .01, .99), R('80+', .01, .99, .3)]);
run('settled-no rung only + one live', 'KXNFLRECYDS', [R('50+', 0, 0, 0, { status: 'finalized', result: 'no', p: 0, src: 'settled' }), R('80+', .2, .22)]);
console.log('--- 6. scoring');
const items = [{ ser: 'KXNFLRECYDS', ladder: [R('50+', .49, .51), R('100+', .09, .11)] }, { ser: 'KXNFLREC', ladder: [R('4+', .49, .51), R('7+', .09, .11)] }];
for (const [n, w] of [['full ppr (default)', null], ['no PPR (rec=0)', P.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 42, points: 0.1 }, { statId: 25, points: 6 }, { statId: 43, points: 6 }] } })], ['half ppr', P.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 42, points: 0.1 }, { statId: 53, points: 0.5 }] } })], ['TE premium 1.5 via override slot 6', P.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 42, points: 0.1 }, { statId: 53, points: 1, pointsOverrides: { 6: 1.5 } }] } })]]) {
  for (const pos of ['WR', 'TE']) { const r = P.project(items, { act: 0, proj: 0, frac: 1, w, pos, slot: pos === 'TE' ? 6 : 4 }); console.log(n.padEnd(40), pos, 'mean', r && r.mean); }
}
