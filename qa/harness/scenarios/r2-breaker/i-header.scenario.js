module.exports = async ctx => {
  const L = require('./lib')(ctx); const { clone, live, sendP } = L;
  await L.skipTour(); const g = live();
  const welcome = clone(g); delete welcome.me; delete welcome.op; delete welcome.league; delete welcome.standings; delete welcome.season; welcome.auth = 'signedOut'; welcome.needLogin = true;
  const ov = () => ctx.js(`(()=>{const t=document.querySelector('.top');const els=[...t.querySelectorAll('.brand,#crumb,#youChip,nav,.tabs,#nMatch,#nPlayers,#nMarket,#nSeason,#srcStatus,#bLogin,#thFlip,#bFs,#bSet,#upd')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().width>0);const out=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){if(els[i].contains(els[j])||els[j].contains(els[i]))continue;const a=els[i].getBoundingClientRect(),b=els[j].getBoundingClientRect();const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(w>2&&h>2)out.push((els[i].id||els[i].className)+'x'+(els[j].id||els[j].className)+' '+Math.round(w)+'px')}return JSON.stringify({W:innerWidth,topH:t.offsetHeight,overlaps:out})})()`);
  for (const theme of ['dark', 'light']) {
    await ctx.js(`localStorage.setItem('fl.theme','${theme}')`); await ctx.reload(); await ctx.js("localStorage.setItem('fl.tour','1')");
    for (const w of [980, 1100, 1280]) {
      await ctx.resize(w, 700);
      for (const [n, s] of [['welcome', welcome], ['signedin', g]]) { await sendP(s, 700); ctx.log(theme, w, n, await ov()); if (w === 980 && n === 'welcome') { await ctx.sleep(500); await ctx.shot(`hdr-${theme}-${w}-${n}`); } }
    }
  }
  await ctx.js("localStorage.removeItem('fl.theme')");
};
