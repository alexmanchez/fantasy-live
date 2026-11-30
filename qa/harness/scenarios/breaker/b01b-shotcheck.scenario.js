module.exports = async ctx => {
  const base = ctx.base(); base.t = Date.now(); await ctx.send(base); await ctx.sleep(800);
  await ctx.send({ t: Date.now(), errors: ['boom: fetch failed'], games: [] }); await ctx.sleep(900);
  ctx.log('hero', (await ctx.text('#hero')||'').slice(0,60));
  await ctx.shot('01b-tickcatch');
  const e1 = JSON.parse(JSON.stringify(base)); for (const k of ['me','op','league','feed','hist','season','standings','props','propsById','byGame','swings','alerts','extra','wp','focusId','week','myId','leagueName']) delete e1[k];
  e1.games = e1.games.map(g => ({ ...g, mine: false })); e1.errors = ['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 503']; e1.t = Date.now();
  await ctx.send(e1); await ctx.sleep(900);
  ctx.log('hero', (await ctx.text('#hero')||'').slice(0,60));
  await ctx.shot('01d-espnfail');
};
