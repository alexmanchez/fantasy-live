// CM2-02 extra: Settings opened right after a league change while the last snapshot still belongs to the old league.
const F = require('../fix-b/lib.js');
module.exports = async ctx => {
  await F.init(ctx); await ctx.resize(1500, 940);
  const s = F.clone(F.L.four(ctx)); s.seq = 810001; s.t = Date.now(); await ctx.send(s); await ctx.sleep(450);
  ctx.log('snapshot leagueId=' + s.leagueId + ' teams=' + s.teams.length);
  ctx.mock.cfg.leagueId = 4242; ctx.mock.cfg.teamId = 0;   // user just saved league 4242; no new snapshot yet
  await ctx.click('#bSet'); await ctx.sleep(450);
  const t = await ctx.js(`(()=>{const s=document.getElementById('sTeam'); return {disabled:s.disabled, n:s.options.length, first:[...s.options].slice(0,3).map(o=>o.textContent)}})()`);
  ctx.log((t.n > 1 ? 'FAIL' : 'PASS') + ' stale-league window: team list shown for the new league = ' + JSON.stringify(t));
  ctx.calls.length = 0; await ctx.js(`(()=>{const e=document.getElementById('sTeam'); e.value=e.options[2].value; e.dispatchEvent(new Event('change',{bubbles:true}))})()`); await ctx.click('#sSave'); await ctx.sleep(300);
  ctx.log('payload after picking from the stale list: ' + JSON.stringify((ctx.calls.find(c => c.ch === 'cfg:set') || {}).args));
  ctx.log('errors ' + ctx.errors.length);
};
