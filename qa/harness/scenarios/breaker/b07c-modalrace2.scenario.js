module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const s = clone(base); s.t = Date.now(); await ctx.send(s); await ctx.sleep(500);
  const now = Date.now(); const T0 = Date.now();
  ctx.mock.mhist = async t => { ctx.log('  main got mhist', t.slice(-12), Date.now() - T0); if (/-2$/.test(t)) { await ctx.sleep(1500); ctx.log('  main A returns', Date.now() - T0); return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.15 + i / 200]); } return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.85 - i / 200]); };
  await ctx.click('#nPlayers'); await ctx.sleep(300); await ctx.click('.pcard'); await ctx.sleep(500);
  await ctx.js("document.querySelectorAll('[data-tk]')[0].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(100);
  await ctx.js("document.getElementById('mClose').click()"); await ctx.sleep(50);
  await ctx.js("document.querySelectorAll('[data-tk]')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  for (let i = 0; i < 10; i++) { await ctx.sleep(300); ctx.log(' ', Date.now() - T0, JSON.stringify(await ctx.text('#modal h2')), JSON.stringify((await ctx.text('#modal .leg .v')||'').slice(0,12))); }
};
