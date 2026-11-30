// Four live games: what fits on one screen, normal vs Compact, at 1500x940 and 1920x1080 (DOM measurements).
const { init, stamp, four } = require('./lib');
module.exports = async ctx => {
  await init(ctx);
  for (const [w, h] of [[1500, 940], [1920, 1080]]) {
    await ctx.resize(w, h); await ctx.sleep(300);
    for (const compact of [false, true]) {
      await ctx.js(`localStorage.setItem('fl.multi','${compact ? 1 : 0}')`); await ctx.reload(); await ctx.sleep(300);
      const s = four(ctx); stamp(s); await ctx.send(s); await ctx.sleep(1500);
      const m = await ctx.js(`(()=>{ const cards=[...document.querySelectorAll('#games .gc.live')];
        const g=document.querySelector('#w-games'); const hero=document.querySelector('#hero, .hero');
        const pageH=document.documentElement.scrollHeight;
        const mine=cards.map(c=>{const b=c.getBoundingClientRect();return {top:Math.round(b.top+scrollY),h:Math.round(b.height),w:Math.round(b.width),left:Math.round(b.left)}});
        const gb=g?g.getBoundingClientRect():null;
        const fin=document.querySelector('.gfin'); 
        return {nLive:cards.length, multiClass:document.body.classList.contains('multi'), cardBoxes:mine, gamesTop:gb&&Math.round(gb.top+scrollY), gamesH:gb&&Math.round(gb.height), pageH, compactBtn:!!document.querySelector('#gMulti'), finalOpen:fin?fin.querySelector('#gFin').getAttribute('aria-expanded'):null, finRows:document.querySelectorAll('.gfr').length, count:document.querySelector('#gcount').textContent.trim()}})()`);
      ctx.log(w + 'x' + h, compact ? 'COMPACT' : 'normal', JSON.stringify(m));
      // scroll so the games widget top is at viewport top, count fully visible live cards, and whether the hero score is still in view
      await ctx.js(`document.querySelector('#w-games').scrollIntoView()`); await ctx.sleep(250);
      const vis = await ctx.js(`(()=>{const cards=[...document.querySelectorAll('#games .gc.live')]; return {full:cards.filter(c=>{const b=c.getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight}).length, partial:cards.filter(c=>{const b=c.getBoundingClientRect();return b.bottom>0&&b.top<innerHeight}).length, vh:innerHeight}})()`);
      ctx.log('   from the Your-games anchor: fully visible live cards', JSON.stringify(vis));
      // from page top: can the hero/score AND live cards be in the first screen?
      await ctx.js(`scrollTo(0,0)`); await ctx.sleep(200);
      const top = await ctx.js(`(()=>{const cards=[...document.querySelectorAll('#games .gc.live')]; return cards.map(c=>{const b=c.getBoundingClientRect();return {t:Math.round(b.top),b:Math.round(b.bottom)}})})()`);
      ctx.log('   at scrollTop 0 live card top/bottom', JSON.stringify(top), 'viewport', h);
      ctx.log('   shot', await ctx.shot(`01-four-${w}-${compact ? 'compact' : 'normal'}-top`));
      await ctx.js(`document.querySelector('#w-games').scrollIntoView()`); await ctx.sleep(250);
      ctx.log('   shot', await ctx.shot(`01-four-${w}-${compact ? 'compact' : 'normal'}-games`));
    }
  }
  ctx.log('errors', JSON.stringify(ctx.errors));
};
