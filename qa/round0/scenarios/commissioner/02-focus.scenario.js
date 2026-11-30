module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  // simulate focusing another matchup like main.js does: me/op from snap.league, main keeps alerts of the 'me' side (here: fabricate the strings main produces)
  const f = JSON.parse(JSON.stringify(b));
  const m = f.league.find(x => x.h.id !== f.myId && x.a.id !== f.myId);
  const pack = s => ({ ...s, leftN: s.S.filter(x => x.g.state === 'PRE').length, liveN: s.S.filter(x => x.g.state === 'LIVE').length, doneN: 0, sd: 5, abbrev: '' });
  f.me = pack(m.h); f.op = pack(m.a); f.focusId = m.h.id; f.wp = m.wp;
  f.hist = []; f.byGame = {}; f.swings = [];
  f.alerts = [{ lvl: 'red', html: `<b>${f.me.S[0].n}</b> (${f.me.S[0].slotName}) is OUT and in your lineup. Swap him before kickoff.` }, { lvl: 'warn', html: `Start <b>${f.me.bn[0] ? f.me.bn[0].n : 'X'}</b> (12.0) over <b>${f.me.S[1].n}</b> (8.0) at ${f.me.S[1].slotName}: +4.0. Neither has kicked off.` }];
  f.props = { me: [], op: [] };
  await ctx.send(f); await ctx.sleep(600);
  ctx.log('hero:', JSON.stringify((await ctx.text('#hero')).slice(0, 300)));
  ctx.log('insights:', JSON.stringify(await ctx.text('#insights')));
  ctx.log('props head:', JSON.stringify((await ctx.text('#props')||'').slice(0,200)));
  ctx.log('strip on:', await ctx.count('.sm3.on'), 'mine:', await ctx.count('.sm3.mine'), 'crumb:', await ctx.text('#crumb'));
  ctx.log('strip text:', JSON.stringify((await ctx.text('#strip')).slice(0, 200)));
  ctx.log('shot', await ctx.shot('02a-focused-other', { full: true }));
  ctx.log('banner / any viewing label:', await ctx.js(`/viewing|back to|your matchup/i.test(document.body.innerText)`));
  // league scoreboard click -> modal?
  await ctx.click('#league tr.clk2'); await ctx.sleep(200);
  ctx.log('modal open after scoreboard click:', await ctx.js(`!document.getElementById('modal').classList.contains('hid')`), 'focus calls:', JSON.stringify(ctx.calls.filter(c => c.ch === 'focus').map(c => c.args)));
  // players page when focused elsewhere
  await ctx.click('#nPlayers'); await ctx.sleep(300);
  ctx.log('players headings:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#vPlayers .side-h')].map(e=>e.textContent)`)));
  ctx.log('players count', await ctx.count('#vPlayers .pcard'));
  await ctx.click('#nMatch');
  // history key: nothing in renderer. standings widget
  ctx.log('standings widget:', JSON.stringify(await ctx.text('#standings')));
};
