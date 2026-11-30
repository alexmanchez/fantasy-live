// Round 2 Breaker: five window sizes x two themes x every tab, plus welcome panel and team picker. Horizontal overflow + clipped elements measured through the DOM.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, prep, send, sendP, txt } = L;
  await L.skipTour();
  const g = live(); const nw = newer(); g.season = nw.season; g.playoff = g.playoff || nw.playoff;
  const welcome = clone(g); delete welcome.me; delete welcome.op; delete welcome.league; delete welcome.standings; delete welcome.season; welcome.auth = 'signedOut'; welcome.needLogin = true;
  const picker = clone(g); delete picker.me; delete picker.op; picker.needTeam = true; picker.myId = null; delete picker.focusId;
  const sizes = [[980, 640], [1280, 720], [2560, 1080], [3440, 1440], [980, 1400]];
  const probe = () => ctx.js(`(()=>{const W=innerWidth, sw=document.documentElement.scrollWidth, off=[];
    const clipped=e=>{for(let p=e.parentElement;p&&p!==document.documentElement;p=p.parentElement){const o=getComputedStyle(p);if(o.overflowX!=='visible')return true}return false};
    for(const e of document.body.querySelectorAll('*')){if(e.closest('.dghost,#ticker2,.celeb,svg *'))continue;const r=e.getBoundingClientRect();if(r.width&&r.right>W+1&&!clipped(e)){off.push((e.id?'#'+e.id:'')+'.'+String(e.className).split(' ')[0]+' '+e.tagName+' +'+Math.round(r.right-W));if(off.length>6)break}}
    const tr=[...document.querySelectorAll('.btn,button,.seg,.nav button')].filter(b=>b.scrollWidth>b.clientWidth+2&&getComputedStyle(b).overflow!=='visible').length;
    return JSON.stringify({W,H:innerHeight,sw,hOverflow:sw>W,off,truncBtns:tr,vsb:document.documentElement.scrollHeight>innerHeight})})()`);
  const rows = [];
  for (const theme of ['dark', 'light']) {
    await ctx.js(`localStorage.setItem('fl.theme','${theme}')`); await ctx.reload(); await ctx.js("localStorage.setItem('fl.tour','1')");
    for (const [w, h] of sizes) {
      await ctx.resize(w, h); await ctx.sleep(300);
      const tag = `${theme}-${w}x${h}`;
      const themeAttr = await ctx.js("document.documentElement.getAttribute('data-theme')");
      for (const [name, snap, tab, prelude] of [['welcome', welcome, '#nMatch'], ['picker', picker, '#nMatch'], ['matchup', g, '#nMatch'], ['players', g, '#nPlayers'], ['player', g, '#nPlayers', 'pcard'], ['projections', g, '#nMarket'], ['season', g, '#nSeason']]) {
        await sendP(snap, 350); await ctx.click(tab); await ctx.sleep(250);
        if (prelude === 'pcard') { await ctx.js("(()=>{const c=[...document.querySelectorAll('.pcard')].find(c=>c.querySelector('.prop'))||document.querySelector('.pcard');c&&c.click()})()"); await ctx.sleep(500); }
        const r = JSON.parse(await probe());
        rows.push([tag, name, themeAttr, r]);
        ctx.log(`${tag.padEnd(16)} ${name.padEnd(12)} theme=${themeAttr || 'dark'} hOverflow=${r.hOverflow}(${r.sw}/${r.W}) off=${JSON.stringify(r.off)} truncBtns=${r.truncBtns}`);
        const keep = (name === 'matchup') || (r.hOverflow) || (w === 980 && h === 640 && ['welcome', 'picker', 'season', 'player', 'projections'].includes(name)) || (w === 980 && h === 1400 && name === 'players') || (w === 3440 && ['season', 'players'].includes(name));
        if (keep && !(theme === 'light' && ['players', 'welcome'].includes(name) && w !== 980)) await ctx.shot(`sz-${tag}-${name}`);
        if (prelude === 'pcard') await ctx.click('#pBack');
      }
      // chart modal + settings dialog at this size
      await sendP(g, 200); await ctx.click('#bSet'); await ctx.sleep(300);
      const d = await ctx.js("(()=>{const e=document.querySelector('#modal .dlg').getBoundingClientRect();return JSON.stringify({w:Math.round(e.width),h:Math.round(e.height),fits:e.bottom<=innerHeight+1&&e.top>=-1,right:Math.round(e.right),iw:innerWidth,scroll:document.querySelector('#modal .dlg').scrollHeight>document.querySelector('#modal .dlg').clientHeight})})()");
      ctx.log(`${tag.padEnd(16)} settings dialog ${d}`); if (w === 980 && h === 640) await ctx.shot(`sz-${tag}-settings`);
      await ctx.js("document.getElementById('sCancel').click()");
    }
  }
  await ctx.resize(1500, 940); await ctx.js("localStorage.removeItem('fl.theme')");
  const bad = rows.filter(r => r[3].hOverflow); ctx.log('SUMMARY horizontal overflow cases:', bad.length, JSON.stringify(bad.map(r => r[0] + ':' + r[1] + ' ' + r[3].sw + '/' + r[3].W)));
  ctx.log('errors', ctx.errors.length, JSON.stringify([...new Set(ctx.errors.map(e => e.message.slice(0, 100)))].slice(0, 5)));
};
