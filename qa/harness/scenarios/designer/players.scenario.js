module.exports = async ctx => {
  const s = ctx.base(); s.t = Date.now(); await ctx.send(s); await ctx.sleep(1500);
  await ctx.click('#nPlayers'); await ctx.sleep(2500); await ctx.js('document.body.offsetHeight'); await ctx.shot('1500-dark-02-players-list'); await ctx.sleep(800); ctx.log(await ctx.shot('1500-dark-02-players-list', { full: true }));
  ctx.log('pcards', await ctx.count('.pcard'));
};
