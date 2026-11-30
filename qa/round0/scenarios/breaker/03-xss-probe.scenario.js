module.exports = async ctx => {
  const XSS = '<img src=x id=pwn onerror=alert(1)>';
  for (const [name, fn] of Object.entries({
    'home.name': s => { s.games.find(g => g.state === 'in').home.name = XSS; },
    'away.ab': s => { s.games.find(g => g.state === 'in').away.ab = XSS; },
    'home.loc': s => { s.games.find(g => g.state === 'in').home.loc = XSS; },
    'alerts': s => { s.alerts = [{ lvl: 'red', html: '<b>' + XSS + '</b>' }]; },
    'me.S[0].n': s => { s.me.S[0].n = XSS; },
    'league name': s => { s.league[0].h.name = XSS; },
    'week/leagueName': s => { s.leagueName = XSS; },
    'me.rec': s => { s.me.rec = XSS; s.me.streak = XSS; },
  })) {
    const s = ctx.base(); s.t = Date.now(); fn(s); await ctx.send(s); await ctx.sleep(80);
    const r = await ctx.js(`(()=>{const e=document.getElementById('pwn'); if(!e) return null; let p=e, path=[]; while(p&&p.id!=='vMatch'&&p!==document.body){path.push(p.tagName+(p.id?'#'+p.id:'')+(p.className?'.'+String(p.className).split(' ')[0]:'')); p=p.parentElement;} return path.slice(0,5).join(' < ')})()`);
    ctx.log(name.padEnd(16), r);
  }
};
