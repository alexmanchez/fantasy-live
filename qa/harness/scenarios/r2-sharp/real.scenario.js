// Real CAR @ TB (Monday night, pre-game) prices on every surface. Run:
//   node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r2-sharp/real.scenario.js --out=qa/shots/r2-sharp
const L = require('./lib');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const { s, g } = L.base(ctx);
  const rows = L.realRows();
  const items = L.M.pickProps(rows, { full: 'Darren Waller', pos: 'TE', g: { ab: 'CAR', state: 'PRE' }, box: null });
  // add the Polymarket anytime-TD quote as main.js does
  const td = items.find(i => i.ser === 'KXNFLTD'); td.ladder = td.ladder.concat([L.M.pmTdRung({ bid: .17, ask: .21, vol: 1200 })]);
  L.putStarter(s, g, items);
  await ctx.send(s); await ctx.sleep(1500);
  const T = sel => ctx.text(sel).then(t => (t || '').replace(/\s+/g, ' '));
  ctx.log('HERO:', await T('#hero'));
  ctx.log('GAME CARD:', await T('#games [data-gid="401873094"]'));
  ctx.log('PROPS:', await T('#props'));
  ctx.log('shot', await ctx.shot('r1-matchup', { full: true }));
  await ctx.js(`document.querySelector('#games [data-gid="401873094"]').click()`); await ctx.sleep(1200);
  ctx.log('MARKET TABLE:', await ctx.js(`[...document.querySelectorAll('#market table')].pop().innerText.replace(/\s+/g,' ')`));
  ctx.log('LEGEND:', await T('#market .leg'));
  ctx.log('shot', await ctx.shot('r2-market-panel', { full: true }));
  await ctx.click('#nPlayers'); await ctx.sleep(400);
  await ctx.js(`document.querySelector('[data-pid="2576925"]').click()`); await ctx.sleep(1200);
  ctx.log('LADDERS:\n' + await ctx.js('[...document.querySelectorAll(".card.lad")].map(c=>c.innerText.split(String.fromCharCode(10)).join(" | ")).join(String.fromCharCode(10))'));
  ctx.log('shot', await ctx.shot('r3-player', { full: true }));
  await ctx.click('#nMarket'); await ctx.sleep(800);
  ctx.log('PROJECTIONS TEXT:', await T('#vMarket'));
  ctx.log('shot', await ctx.shot('r4-projections', { full: true }));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
