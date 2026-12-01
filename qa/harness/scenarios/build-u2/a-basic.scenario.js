const { mk } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, both, done } = mk(ctx);
  const s = snap(); await ctx.send(s); await ctx.sleep(600);
  ctx.log('hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('status:', JSON.stringify(await ctx.text('#srcStatus')));
  ck('hero renders', /vs/.test(await ctx.text('#hero')));
  ck('status dots', (await ctx.count('#srcStatus .sd')) === 4);
  ctx.log('ticker:', JSON.stringify(await ctx.text('#ticker2')));
  await both('a-basic');
  done();
};
