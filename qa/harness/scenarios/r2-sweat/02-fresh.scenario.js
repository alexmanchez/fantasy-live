// Kalshi-vs-ESPN freshness rule (games.js freshK/mg) driven through the real renderer, read from the DOM.
const { init, stamp, four, clone } = require('./lib');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1920, 1080);
  const GID = '401873088';
  const mkK = (o = {}) => ({ away: 10, home: 7, clock: '4:12', quarter: 2, status: 'inprogress', review: false, toA: 2, toH: 3, down: 2, yfd: 7, goal: false, pos: 35, possHome: true, last: 'Pass complete for 6 yards', lastTs: Date.now() - 3000, upd: Date.now() - 3000, ...o });
  const build = (kOver, gOver = {}, tShift = 0) => { const s = four(ctx); stamp(s); s.t = Date.now() + tShift; const g = s.games.find(x => x.id === GID); g.klive = mkK(kOver); Object.assign(g, gOver); return s; };
  const card = () => ctx.js(`(()=>{const c=document.querySelector('#games .gc[data-gid="${GID}"]'); if(!c) return null; return {score:[...c.querySelectorAll('.sc')].map(e=>e.textContent.trim()).join('-'), clk:c.querySelector('.clk .tlive')&&c.querySelector('.clk .tlive').textContent, tag:!!c.querySelector('.ktag'), src:c.querySelector('.clk').dataset.clk, dd:(c.querySelector('.dd b')||{}).textContent}})()`);
  const L = (n, v) => ctx.log(n.padEnd(58), JSON.stringify(v));

  await ctx.send(build({})); await ctx.sleep(500);
  L('A fresh Kalshi, same clock', await card());

  // B: ESPN scored (score 17-7 on ESPN) but clock is the same as Kalshi's (PAT/clock stopped) and Kalshi still says 10-7
  await ctx.send(build({}, { away: { ...four(ctx).games.find(x => x.id === GID).away, score: 17 } })); await ctx.sleep(500);
  L('B ESPN 17-7, Kalshi 10-7, equal clock, Kalshi fresh', await card());

  // C: Kalshi stops updating. Same data, snapshot time moves on 35 s (S.t is ignored by the render key)
  const sC = build({ upd: Date.now() - 5000, lastTs: Date.now() - 5000 }); await ctx.send(sC); await ctx.sleep(500);
  L('C1 upd 5 s old', await card());
  const sC2 = clone(sC); stamp(sC2); sC2.t = sC.t + 35000; await ctx.send(sC2); await ctx.sleep(1500);
  L('C2 same data, 40 s later (Kalshi now stale > 20 s)', await card());
  const sC3 = clone(sC2); stamp(sC3); sC3.t = sC2.t + 1000; sC3.games.find(x => x.id === GID).clockSec = 251; await ctx.send(sC3); await ctx.sleep(500);
  L('C3 ESPN clock ticks 1 s (key changes)', await card());

  // D: ESPN down differs, same clock: which dd is shown?
  const sD = build({ down: 2, yfd: 7 }, { sit: { ...four(ctx).games.find(x => x.id === GID).sit, dd: '3rd & 2 at IND 40' } }); await ctx.send(sD); await ctx.sleep(500);
  L('D ESPN "3rd & 2 at IND 40", Kalshi 2nd & 7 (same clock)', await card());

  // E: Kalshi missing entirely
  const sE = build({}); delete sE.games.find(x => x.id === GID).klive; await ctx.send(sE); await ctx.sleep(500);
  L('E no klive', await card());
  ctx.log('errors', JSON.stringify(ctx.errors));
};
