// The Sharp: price-history modal (openMarket) and the game chart legend/hover vs table.
module.exports = async ctx => {
  const s = ctx.load('C:/Users/user/FantasyLive/qa/fixtures/live/snap-215950.json'); s.t = Date.now();
  const now = Date.now();
  // 3-day hourly candles on an illiquid prop: price 0.30 three days ago, 0.04 now, last candle has bid but no ask (ask side empty)
  ctx.mock.mhist = () => Array.from({ length: 72 }, (_, i) => [now - (72 - i) * 3600000, i < 71 ? 0.30 : 0.04, 0.03, i < 71 ? 0.35 : null, 1]);
  await ctx.send(s); await ctx.click('#nPlayers'); await ctx.sleep(300);
  await ctx.js(`[...document.querySelectorAll('.pcard')].find(c=>/Irving/.test(c.textContent)).click()`);
  await ctx.sleep(600);
  await ctx.js(`document.querySelector('.lad tr[data-tk]').click()`);
  await ctx.sleep(600);
  ctx.log('modal:', JSON.stringify(await ctx.js(`document.querySelector('#modal').innerText`)));
  await ctx.shot('04-modal-baseline-and-ask0');
  // Game chart hover: compare crosshair % with the table %
  await ctx.js(`document.getElementById('mClose').click()`);
  await ctx.click('#nMatch'); await ctx.sleep(300);
  const lv = s.games.find(g => g.id === '401873086'); lv.mine = true;
  lv.kalshi.home.last = 0.86; lv.kalshi.away.last = 0.15;
  await ctx.send(s); await ctx.sleep(400);
  ctx.log('range buttons:', await ctx.js(`[...document.querySelectorAll('.rg')].map(b=>b.textContent).join(',')`));
  ctx.log('legend vs table:', JSON.stringify(await ctx.text('#market .leg')));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
