module.exports = async ctx => {
  const L = require('./lib');
  const s = L.liveSnap(ctx);
  await ctx.send(s); await ctx.sleep(1200);
  ctx.log('shot', await ctx.shot('smoke-match', { full: true }));
  ctx.log('cards', await ctx.count('.gwrap'), 'chips', await ctx.count('#props .prop'));
  await ctx.click('#nPlayers'); await ctx.sleep(500);
  ctx.log('shot', await ctx.shot('smoke-players', { full: true }));
  await ctx.click('#nMarket'); await ctx.sleep(500);
  ctx.log('shot', await ctx.shot('smoke-market', { full: true }));
};
