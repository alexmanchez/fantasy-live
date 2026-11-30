// Round 2 Breaker: XSS / HTML injection probes through every string field, on every tab and in the new chrome.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, sendP, probe, txt } = L;
  const P = '"><img src=x onerror=window.__x=(window.__x||0)+1><u class=XSSM>\'`${7*7}</u>';
  const STRUCT = new Set(['id', 'gid', 'ab', 'state', 'pos', 'slotName', 'slot', 'ser', 'ticker', 'suffix', 'kind', 'src', 'venue', 'auth', 'who', 'date', 'half', 'stName', 'ls', 'volUnit', 'chgBase', 'scoring', 'phase', 'quality', 'key', 'team', 'status', 'type', 'lvl', 'det', 'streak0']);
  const walk = (o, structural, key) => {
    if (typeof o === 'string') return (!structural && STRUCT.has(key)) || /^https?:|^#[0-9a-f]{3,6}$/i.test(o) && !structural ? o : o + P;
    if (Array.isArray(o)) return o.map(x => walk(x, structural, key));
    if (o && typeof o === 'object') { const r = {}; for (const k of Object.keys(o)) r[k] = walk(o[k], structural, k); return r; }
    return o;
  };
  const scan = () => ctx.js(`JSON.stringify({u:document.querySelectorAll('.XSSM').length,img:document.querySelectorAll('img[onerror]').length,onattr:[...document.querySelectorAll('*')].filter(e=>[...e.attributes].some(a=>/^on/i.test(a.name))).length,x:window.__x||0,badstyle:[...document.querySelectorAll('[style]')].filter(e=>/XSSM|onerror/.test(e.getAttribute('style'))).length,srcx:document.querySelectorAll('img[src="x"]').length})`);
  await L.skipTour();
  const base = live(); const nw = newer();
  for (const [lbl, b] of [['live', base], ['pregame+season', nw]]) {
    for (const structural of [false, true]) {
      const s = walk(clone(b), structural); s.t = Date.now(); s.seq = L.nextSeq(); s.sources = clone(b.sources || { espn: { ok: true, lastOk: Date.now() } }); s.auth = 'ok'; s.needTeam = false; s.bye = false; s.stale = false; s.errors = [];
      if (!s.myId && s.me) s.myId = clone(b).me.id; s.focusId = clone(b).focusId;
      await ctx.send(s); await ctx.sleep(500);
      const out = {};
      for (const [tab, sel] of [['match', '#nMatch'], ['players', '#nPlayers'], ['market', '#nMarket'], ['season', '#nSeason']]) {
        await ctx.click(sel); await ctx.sleep(350);
        if (tab === 'players') { const t = await ctx.js("document.querySelector('.pcard')&&document.querySelector('.pcard').click()"); await ctx.sleep(500); const tk = await ctx.js("(()=>{const e=document.querySelector('[data-tk]');if(e){e.dispatchEvent(new MouseEvent('click',{bubbles:true}));return true}return false})()"); await ctx.sleep(400); out.dialog = await scan(); await ctx.js("document.getElementById('mClose')&&document.getElementById('mClose').click()"); await ctx.click('#pBack'); }
        if (tab === 'match') { await ctx.js("(()=>{const e=document.querySelector('#h2h [data-pid]');})()"); await ctx.click('#srcBtn'); out.pop = await scan(); await ctx.js("document.body.click()"); }
        out[tab] = await scan();
      }
      await ctx.click('#nMatch');
      ctx.log(`XSS ${lbl} structural=${structural}:`, JSON.stringify(out));
      if (!structural) await ctx.shot('xss-' + lbl.replace(/\W+/g, '_'));
    }
  }
  // chrome that depends on specific fields: viewing bar, strip chips, banner, status popover, picker, bye hero, settings team list, crumb, you chip
  const g = live();
  const v = clone(g); v.myId = (g.me.id || 1) + 1000; v.me.name = 'V' + P; v.op.name = 'O' + P; v.teams = [{ id: 1, name: 'T' + P, abbrev: 'A' + P, logo: 'x' + P }, { id: v.myId, name: 'Mine' + P, logo: '' }];
  v.errors = ['E' + P]; v.leagueName = 'LN' + P; v.leagueId = 'LID' + P; v.seasonYear = 'SY' + P; v.week = 'WK' + P;
  v.sources.espn = { ok: false, lastOk: Date.now() - 1000, err: 'S' + P, backoff: false }; v.league.forEach(m => { m.h.name = 'H' + P; m.a.name = 'A' + P; });
  await sendP(v, 500); await ctx.click('#srcBtn'); await ctx.sleep(200);
  ctx.log('chrome (viewing/strip/banner/status/crumb):', await scan(), 'viewing bar text:', JSON.stringify((await txt('#viewing')).slice(0, 80)));
  await ctx.js("document.body.click()");
  const pk = clone(g); delete pk.me; delete pk.op; pk.needTeam = true; pk.myId = null; pk.teams = [{ id: 1, name: 'T' + P, logo: 'x' + P }, { id: 2, name: 'U' + P, logo: '' }]; delete pk.focusId;
  await sendP(pk, 400); ctx.log('picker:', await scan(), 'buttons', await ctx.count('.onb-team'), JSON.stringify((await txt('.onb-teams')).slice(0, 80))); await ctx.shot('xss-picker');
  const by = clone(g); delete by.me; delete by.op; by.bye = true; by.myId = 1; by.teams = [{ id: 1, name: 'B' + P, logo: '' }]; await sendP(by, 400); ctx.log('bye hero:', await scan());
  const so = clone(g); delete so.me; so.auth = 'signedOut'; so.needLogin = true; so.leagueId = 'LID' + P; await sendP(so, 400); ctx.log('welcome with leagueId payload:', await scan());
  await ctx.js("document.querySelector('[data-fl=lgEdit]')&&document.querySelector('[data-fl=lgEdit]').click()"); await ctx.sleep(200); ctx.log('   league editor input value:', JSON.stringify(await ctx.js("document.getElementById('onbLg')&&document.getElementById('onbLg').value")), await scan());
  const nm = clone(g); nm.auth = 'notMember'; nm.leagueId = 'LID' + P; nm.seasonYear = 'SY' + P; nm.errors = ['X' + P]; await sendP(nm, 400); ctx.log('notMember / leagueNotFound banners:', await scan());
  nm.auth = 'leagueNotFound'; await sendP(nm, 300); ctx.log('   leagueNotFound:', await scan());
  await sendP(Object.assign(clone(g), { teams: [{ id: 1, name: 'ST' + P }], myId: 1 }), 300);
  await ctx.click('#bSet'); await ctx.sleep(400); ctx.log('settings team list:', await scan(), 'options', await ctx.count('#sTeam option')); await ctx.js("document.getElementById('sCancel').click()");
  // data-tk label with quotes
  ctx.log('done errors', ctx.errors.length, JSON.stringify([...new Set(ctx.errors.map(e => e.message.slice(0, 100) + ' @' + e.src + ':' + e.line))].slice(0, 8)));
};
