// Round 2 Breaker: which individual field names leak unescaped HTML (CSP still blocks execution)?
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer } = L;
  const P = '"><u class=XSSM>';
  await L.skipTour();
  const keys = ['id', 'gid', 'ab', 'state', 'pos', 'slotName', 'slot', 'ser', 'ticker', 'suffix', 'kind', 'src', 'venue', 'who', 'date', 'stName', 'volUnit', 'chgBase', 'scoring', 'phase', 'quality', 'key', 'team', 'status', 'type', 'lvl', 'label', 'line', 'detail', 'clock', 'kick', 'vs', 'sdd', 'dd', 'color', 'alt', 'logo', 'head', 'rec', 'streak', 'abbrev', 'name', 'full', 'n', 'play', 'last', 'result', 'desc', 'seedNote', 'inj', 'tv', 'loc', 'driveStart', 'driveDesc', 'stDesc', 'possText'];
  const mut = (o, k) => { let c = 0; const w = x => { if (Array.isArray(x)) return x.map(w); if (x && typeof x === 'object') { const r = {}; for (const kk of Object.keys(x)) r[kk] = kk === k && (typeof x[kk] === 'string' || typeof x[kk] === 'number') ? (c++, String(x[kk]) + P) : w(x[kk]); return r; } return x; }; const r = w(o); return [r, c]; };
  const scan = () => ctx.js("document.querySelectorAll('.XSSM').length");
  for (const [lbl, b] of [['live', live()], ['pregame+season', newer()]]) {
    for (const k of keys) {
      const [s, c] = mut(b, k); if (!c) continue;
      s.t = Date.now(); s.seq = L.nextSeq(); s.sources = clone(b.sources || live().sources); s.auth = 'ok'; s.errors = []; s.stale = false; s.needTeam = false; s.bye = false; if (b.me) { s.myId = b.me.id; s.focusId = b.me.id; }
      let n = 0; const where = [];
      await ctx.send(s); await ctx.sleep(300);
      for (const [tab, sel] of [['match', '#nMatch'], ['players', '#nPlayers'], ['market', '#nMarket'], ['season', '#nSeason']]) {
        await ctx.click(sel); await ctx.sleep(180);
        if (tab === 'players') { await ctx.js("(()=>{const c=[...document.querySelectorAll('.pcard')].find(c=>c.querySelector('.prop'))||document.querySelector('.pcard');c&&c.click()})()"); await ctx.sleep(300); }
        const m = await scan(); if (m) where.push(tab + ':' + m); n += m;
        if (tab === 'players') await ctx.click('#pBack');
      }
      await ctx.click('#nMatch');
      if (n) ctx.log(`LEAK ${lbl} key=${k} (${c} fields) -> ${where.join(' ')}  e.g. ${await ctx.js("(()=>{const e=document.querySelector('.XSSM');return e?e.parentElement.outerHTML.slice(0,140).replace(/\\s+/g,' '):''})()")}`);
    }
  }
  ctx.log('bisect done; renderer errors (CSP refusals expected)', ctx.errors.filter(e => !/Refused to execute inline/.test(e.message)).length);
};
