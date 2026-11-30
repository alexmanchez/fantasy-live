// Lead review: capture the main screens in both themes from a live-game snapshot upgraded to the current market contract.
const path = require('path');
module.exports = async ctx => {
  let s;
  try { s = require('./build-u1/lib.js'); } catch { s = null; }
  const live = ctx.snaps().map(f => ctx.load(f)).reverse().find(x => x.games.some(g => g.state === 'in') && x.me) || ctx.base();
  live.t = Date.now(); live.seq = 1;
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  await ctx.send(live); await ctx.sleep(3500);
  for (const th of ['dark', 'light']) {
    if (th === 'light') { await ctx.click('#thFlip'); await ctx.sleep(700); }
    ctx.log(th, await ctx.js("document.documentElement.getAttribute('data-theme')"));
    await ctx.click('#nMatch'); await ctx.sleep(500); await ctx.shot(`matchup-${th}`);
    await ctx.click('#nPlayers'); await ctx.sleep(500); await ctx.shot(`players-${th}`);
    await ctx.click('#nMarket'); await ctx.sleep(700); await ctx.shot(`proj-${th}`);
    await ctx.click('#nSeason'); await ctx.sleep(500); await ctx.shot(`season-${th}`);
  }
  await ctx.click('#nMatch'); await ctx.click('#bSet'); await ctx.sleep(500); await ctx.shot('settings-light');
};
