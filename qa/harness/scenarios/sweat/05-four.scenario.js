const { clone, live4 } = require('./_lib');
module.exports = async ctx => {
  for (const [w, h] of [[1500, 940], [1920, 1080]]) {
    await ctx.resize(w, h);
    const s = ctx.base(); live4(s, ['401873079', '401873080', '401873081']); s.t = Date.now();   // 4 live games total (real one + 3)
    await ctx.send(s); await ctx.sleep(2500);
    const m = await ctx.js(`(()=>{ const cards=[...document.querySelectorAll('#games .gc')].filter(c=>c.classList.contains('live')); const r=cards.map(c=>{const b=c.getBoundingClientRect(); return {top:Math.round(b.top+scrollY), h:Math.round(b.height), w:Math.round(b.width)}}); const cv=[...document.querySelectorAll('#games canvas.gcfx')].map(c=>{const b=c.getBoundingClientRect(); return Math.round(b.width)+'x'+Math.round(b.height)}); const hero=document.querySelector('#hero').getBoundingClientRect(); return {vh:innerHeight, vw:innerWidth, live:r, canv:cv, heroBottom:Math.round(hero.bottom+scrollY), docH:document.documentElement.scrollHeight, sideW:Math.round(document.querySelector('#c-side').getBoundingClientRect().width)} })()`);
    ctx.log(w + 'x' + h, JSON.stringify(m));
    await ctx.js(`window.scrollTo(0,0)`); ctx.log('shot top', await ctx.shot('05-four-' + w + '-top'));
    await ctx.js(`document.querySelector('#w-games').scrollIntoView()`); await ctx.sleep(300); ctx.log('shot games', await ctx.shot('05-four-' + w + '-games'));
    ctx.log('shot full', await ctx.shot('05-four-' + w + '-full', { full: true }));
    // how many live fields visible at once in the viewport from the games anchor
    const vis = await ctx.js(`(()=>{const cards=[...document.querySelectorAll('#games .gc.live')]; return cards.map(c=>{const b=c.getBoundingClientRect(); return b.top>=0&&b.bottom<=innerHeight})})()`);
    ctx.log('fully visible live cards from #w-games anchor', JSON.stringify(vis));
  }
  // light theme at 1920
  await ctx.click('#thFlip'); await ctx.sleep(400); ctx.log('shot light', await ctx.shot('05-four-1920-light-games'));
};
