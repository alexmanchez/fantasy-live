// Weather badges and the Compare tiebreaker on the full fixture (a weather week: heavy rain in the live game, wind and cold in the
// upcoming one), both themes. Run with --show under xvfb (see README).
const path = require('path');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.sleep(500);
  const s = ctx.load(path.resolve('test/fixtures', 'snapshot-full.json')); s.t = Date.now();
  await ctx.send(s); await ctx.sleep(2500);
  for (const th of ['dark', 'light']) {
    await ctx.click('#nMatch'); await ctx.send(s); await ctx.sleep(900);
    await ctx.shot(`wx-matchup-${th}`);
    await ctx.js("document.querySelector('#h2h .lr-wx').click()"); await ctx.sleep(400);
    await ctx.shot(`wx-proj-popover-${th}`);
    await ctx.js("document.body.click()");
    await ctx.click('#tCmp'); await ctx.sleep(700);
    await ctx.shot(`wx-compare-${th}`);
    ctx.log(th, 'compare:', (await ctx.text('#ssBody')).replace(/\s+/g, ' ').slice(-700));
    await ctx.click('#ssClose'); await ctx.sleep(300);
    await ctx.click('#nFA'); await ctx.send(s); await ctx.sleep(900);
    await ctx.shot(`wx-freeagents-${th}`);
    await ctx.click('#thFlip'); await ctx.sleep(500);
  }
  ctx.log('badges:', await ctx.js("[...document.querySelectorAll('.wxl')].map(e => e.textContent).join(' | ')"));
  ctx.log('errors', JSON.stringify(ctx.errors).slice(0, 500));
};
