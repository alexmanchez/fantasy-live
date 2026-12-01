module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  const k = b.league.findIndex(m => m.h.id !== b.myId && m.a.id !== b.myId);
  const m = b.league[k];
  const pack = s => ({ id: s.id, name: s.name, abbrev: '', logo: s.logo, rec: s.rec, streak: s.streak, act: s.act, live: s.live, espn: s.espn, leftN: s.S.filter(x => x.g.state === 'PRE').length, liveN: s.S.filter(x => x.g.state === 'LIVE').length, doneN: 0, sd: 20, S: s.S, bn: s.bn, winProb: s.winProb });
  const f = JSON.parse(JSON.stringify(b));
  f.focusId = m.h.id; f.me = pack(m.h); f.op = pack(m.a); f.wp = m.wp; f.hist = [];
  // alerts exactly as main.js builds them (main.js:730-736): wording says "your lineup"
  f.alerts = [{ lvl: 'red', html: `<b>${m.h.S[0].n}</b> (${m.h.S[0].slotName}) is on bye and in your lineup. Swap him before kickoff.` }, { lvl: 'warn', html: `Start <b>${m.h.bn[0] ? m.h.bn[0].n : 'X'}</b> (12.0) over <b>${m.h.S[1].n}</b> (8.0) at ${m.h.S[1].slotName}: +4.0. Neither has kicked off.` }];
  f.byGame = {}; f.swings = [];
  await ctx.send(b); await ctx.sleep(600);
  ctx.log('own hero:', (await ctx.text('#hero')).slice(0, 160));
  await ctx.send(f); await ctx.sleep(2500);
  ctx.log('focus hero:', JSON.stringify((await ctx.text('#hero')).slice(0, 400)));
  ctx.log('focus insights:', JSON.stringify(await ctx.text('#insights')));
  ctx.log('focus crumb:', JSON.stringify(await ctx.text('#crumb')));
  ctx.log('strip on:', await ctx.js(`[...document.querySelectorAll('#strip .sm3')].map(e=>e.className+'|'+e.dataset.mu)`));
  ctx.log('props label present "Your starters":', await ctx.js(`document.body.innerText.includes('Your starters')`));
  ctx.log('h2h text head:', JSON.stringify((await ctx.text('#h2h')).slice(0, 200)));
  ctx.log('shot focus', await ctx.shot('02a-focus-other', { full: false }));
  await ctx.click('#nPlayers'); await ctx.sleep(300); ctx.log('players headings:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#vPlayers .side-h')].map(e=>e.textContent)`)));
  await ctx.click('#nMatch');
  // click scoreboard row in league widget: modal or focus?
  await ctx.send(b); await ctx.sleep(300);
  const before = ctx.calls.length;
  await ctx.click('#league tr.clk2:not(.me-row)'); await ctx.sleep(300);
  ctx.log('scoreboard row click ->', JSON.stringify(ctx.calls.slice(before).map(c => c.ch + ':' + JSON.stringify(c.args))), 'modal visible:', await ctx.js(`!document.getElementById('modal').classList.contains('hid')`));
  ctx.log('scoreboard header:', JSON.stringify(await ctx.js(`document.querySelector('#league .h').textContent`)));
  ctx.log('openMatchup used anywhere in app.js callers: see grep');
  ctx.log('errors', JSON.stringify(ctx.errors));
};
