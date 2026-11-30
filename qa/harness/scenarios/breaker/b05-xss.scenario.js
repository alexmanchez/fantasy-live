module.exports = async ctx => {
  const { base, clone } = require('./lib')(ctx);
  const SUF = '<u class="XSSM"></u>" data-xss="1\' data-xss="1`${1}';
  const SKIP = new Set(['id','gid','state','stName','date','ab','abbrev','poss','ticker','suffix','slug','tokAway','tokHome','ser','status','venue','team_','kind','k','who','slot','pid','tid','color','alt','head','logo','teamLogo']);
  const walk = (o, key) => {
    if (typeof o === 'string') return SKIP.has(key) || /^https?:|^\d+$/.test(o) ? o : o + SUF;
    if (Array.isArray(o)) return o.map(x => walk(x, key));
    if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = walk(o[k], k); return r; }
    return o;
  };
  const s = walk(clone(base), '');
  s.t = Date.now();
  // keep logic keys intact
  const b = clone(base);
  s.games.forEach((g, i) => { g.state = b.games[i].state; g.stName = b.games[i].stName; g.id = b.games[i].id; g.date = b.games[i].date; g.home.ab = b.games[i].home.ab; g.away.ab = b.games[i].away.ab; });
  await ctx.send(s); await ctx.sleep(700);
  const probe = async tag => {
    const n = await ctx.count('.XSSM'), a = await ctx.count('[data-xss]');
    const where = await ctx.js(`(()=>{const o={};document.querySelectorAll('.XSSM,[data-xss]').forEach(e=>{const p=e.closest('[id]');const k=(p?p.id:'?')+'>'+(e.parentElement?e.parentElement.className:'')+(e.hasAttribute('data-xss')?' [attr-breakout '+e.tagName+'.'+e.className+']':'');o[k]=(o[k]||0)+1});return JSON.stringify(o)})()`);
    ctx.log(`[${tag}] injected elements=${n} attr-breakouts=${a} ${n || a ? where : ''}`);
  };
  await probe('matchup');
  await ctx.click('#nPlayers'); await ctx.sleep(300); await probe('players grid');
  await ctx.click('.pcard'); await ctx.sleep(500); await probe('player page');
  await ctx.click('#nMarket'); await ctx.sleep(500); await probe('market tab');
  await ctx.js("document.getElementById('mMath') && document.getElementById('mMath').click()"); await ctx.sleep(300); await probe('market tab full math');
  await ctx.click('#nSeason'); await ctx.sleep(300); await probe('season');
  await ctx.click('#nMatch'); await ctx.sleep(200);
  await ctx.js("document.querySelector('.sm3:not(.mine)').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(300);
  await ctx.js("document.querySelector('#league tr.clk2:not(.me-row)').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(400); await probe('matchup modal');
  await ctx.js("document.getElementById('mClose') && document.getElementById('mClose').click()");
  await ctx.js("document.querySelector('[data-tk]').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(500); await probe('market chart modal (label from names)');
  await ctx.js("document.getElementById('mClose') && document.getElementById('mClose').click()");
  await ctx.click('#bSet'); await ctx.sleep(300);
  ctx.log('settings dlg exists', await ctx.exists('.dlg'));
  // settings fields are filled from cfg: inject
  ctx.mock.cfg.leagueId = '"><u class="XSSM"></u>'; ctx.mock.cfg.season = '" data-xss="1';
  await ctx.js("document.getElementById('sCancel').click()"); await ctx.click('#bSet'); await ctx.sleep(300); await probe('settings (cfg values)');
  await ctx.shot('b05-xss-matchup');
};
