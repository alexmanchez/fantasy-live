module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const s = clone(base); s.t = Date.now(); await ctx.send(s);
  const sizes = [[980, 640], [1280, 720], [2560, 1080], [3440, 1440], [980, 1400]];
  const probe = async tag => {
    const r = await ctx.js(`(()=>{const W=innerWidth,H=innerHeight;const de=document.documentElement;
      const over=[...document.querySelectorAll('body *')].filter(e=>{if(e.closest('#ticker2,.dghost,.ctip,.ptip'))return false;const cs=getComputedStyle(e);if(cs.position==='fixed'||cs.display==='none')return false;const b=e.getBoundingClientRect();return b.width>0&&b.right>W+2&&!e.closest('svg')&&!(e.closest('[style*="overflow"]')&&false)}).slice(0,6).map(e=>(e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0]+'@'+Math.round(e.getBoundingClientRect().right));
      const cvs=[...document.querySelectorAll('canvas.gcfx')].map(c=>c.width+'x'+c.height+' css '+Math.round(c.clientWidth)+'x'+Math.round(c.clientHeight));
      const modal=document.querySelector('#modal:not(.hid) .dlg');const mb=modal&&modal.getBoundingClientRect();
      return JSON.stringify({vp:W+'x'+H,hScroll:de.scrollWidth-W,bodyHScroll:document.body.scrollWidth-W,docH:de.scrollHeight,over,cvs,modal:mb?{w:Math.round(mb.width),h:Math.round(mb.height),top:Math.round(mb.top),bottom:Math.round(mb.bottom)}:null})})()`);
    ctx.log(tag, r);
  };
  for (const theme of ['dark', 'light']) {
    const cur = await ctx.js("document.documentElement.dataset.theme||'dark'");
    if (cur !== theme) await ctx.click('#thFlip');
    for (const [w, h] of sizes) {
      await ctx.resize(w, h); await ctx.send(Object.assign(clone(base), { t: Date.now() })); await ctx.sleep(1100);
      await probe(`${theme} ${w}x${h} matchup`);
      ctx.log('  ', await ctx.shot(`b06-${theme}-${w}x${h}-matchup`));
      if (w === 980 && h === 640 || w === 3440) {
        await ctx.click('#nPlayers'); await ctx.sleep(300); await ctx.click('.pcard'); await ctx.sleep(900); await probe(`${theme} ${w}x${h} player page`); ctx.log('  ', await ctx.shot(`b06-${theme}-${w}x${h}-player`));
        await ctx.click('#nMarket'); await ctx.sleep(900); await probe(`${theme} ${w}x${h} market`); ctx.log('  ', await ctx.shot(`b06-${theme}-${w}x${h}-market`));
        await ctx.click('#nSeason'); await ctx.sleep(500); await probe(`${theme} ${w}x${h} season`);
        await ctx.click('#nMatch'); await ctx.sleep(300);
      }
      if (w === 980 && h === 640 || w === 980 && h === 1400) {
        await ctx.js("document.querySelector('#props [data-tk]').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(700); await probe(`${theme} ${w}x${h} chart modal`); ctx.log('  ', await ctx.shot(`b06-${theme}-${w}x${h}-chartmodal`));
        await ctx.js("document.getElementById('mClose').click()");
        await ctx.click('#bSet'); await ctx.sleep(300); await probe(`${theme} ${w}x${h} settings`);
        await ctx.js("document.getElementById('sCancel').click()");
      }
    }
  }
};
