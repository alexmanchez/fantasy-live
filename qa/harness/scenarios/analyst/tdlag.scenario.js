// Mutated snapshot: mktproj output for a TD ladder with only a "1+" rung that just hit while ESPN's TD stat lags (cur=0)
const MP = require('C:/Users/user/FantasyLive-preview/mktproj.js');
module.exports = async ctx => {
  const s = ctx.base(); s.t = Date.now();
  const p = s.me.S.find(x => x.n === 'K. Concepcion');
  const W = MP.weightsFrom({ scoringSettings: { scoringItems: [{ statId: 43, points: 6 }] } });
  const r = MP.project([{ ser: 'KXNFLTD', ladder: [{ line: '1+', status: 'active', hit: true, last: 1 }] }], { w: W, act: p.act, proj: p.proj, frac: .13, a: { st: {}, ap: {} }, pr: { st: {}, ap: {} } });
  ctx.log('engine', r.mean, r.floor, r.ceil);
  p.mkt = { ...r, asOf: s.t }; s.me.mkt = s.me.S.reduce((a, x) => a + (x.mkt ? x.mkt.mean : x.live), 0);
  await ctx.send(s); await ctx.sleep(1500);
  ctx.log('hero', (await ctx.text('#hero')).replace(/\s+/g, ' ').slice(-200));
  ctx.log('shot', await ctx.shot('09-tdlag-matchup'));
  await ctx.click('#nMarket'); await ctx.sleep(800);
  ctx.log('shot', await ctx.shot('10-tdlag-market'));
};
