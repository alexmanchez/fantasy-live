// Designer capture: both themes, all tabs/states. Size set via env SZ="1500x940" and tag via --size too.
module.exports = async ctx => {
  const [W, H] = (process.env.SZ || '1500x940').split('x').map(Number); const tag = W + '-';
  const only = process.env.ONLY || 'all';
  ctx.resize(W, H);
  const s = ctx.base(); s.t = Date.now();
  const shot = async (n, o) => ctx.log(n, await ctx.shot(tag + n, o));
  const themes = ['dark', 'light'];
  for (const th of themes) {
    const p = th + '-';
    if (th === 'light') { await ctx.click('#thFlip'); await ctx.sleep(300); }
    await ctx.send(s); await ctx.sleep(3000);
    await shot(p + '01-matchup'); await shot(p + '01b-matchup-full', { full: true });
    if (only === 'main') continue;
    await ctx.click('#nPlayers'); await ctx.sleep(500); await shot(p + '02-players');
    await ctx.click('.pcard'); await ctx.sleep(1500); await shot(p + '03-player', { full: true });
    await ctx.click('#nMarket'); await ctx.sleep(2500); await shot(p + '04-market', { full: true });
    await ctx.click('#nSeason'); await ctx.sleep(1500); await shot(p + '05-season', { full: true });
    await ctx.click('#nMatch'); await ctx.sleep(500);
    await ctx.click('#bSet'); await ctx.sleep(600); await shot(p + '06-settings');
    await ctx.click('#sCancel'); await ctx.sleep(200);
    if (await ctx.exists('[data-tk]')) { await ctx.click('[data-tk]'); await ctx.sleep(1500); await shot(p + '07-marketmodal'); await ctx.js(`document.getElementById('modal').classList.add('hid');document.getElementById('modal').innerHTML=''`); }
    await ctx.js(`openMatchup(S.league.find(m=>m.h.id!==S.myId&&m.a.id!==S.myId).h.id)`); await ctx.sleep(1200); await shot(p + '08-othermatchup-modal');
    await ctx.js(`document.getElementById('modal').classList.add('hid');document.getElementById('modal').innerHTML=''`);
    await ctx.click('#bSet'); await ctx.sleep(400); await ctx.click('#sCel'); await ctx.sleep(1800); await shot(p + '09-td-celebration'); await ctx.sleep(5000);
    // signed out
    await ctx.send({ t: Date.now(), errors: [], needLogin: true, games: s.games.map(g => ({ ...g, mine: false })) }); await ctx.sleep(500); await shot(p + '10-signedout');
    // error
    await ctx.send({ ...s, errors: ['ESPN fantasy request failed: HTTP 429', 'Kalshi: timeout'] }); await ctx.sleep(500); await shot(p + '11-error');
    // all final
    const f = JSON.parse(JSON.stringify(s)); f.games.forEach(g => { g.state = 'post'; g.detail = 'Final'; if (g.sit) { g.sit.dd = ''; g.sit.last = ''; } });
    [f.me, f.op].forEach(t => t.S.forEach(x => { if (x.g) { x.g.state = 'FINAL'; x.g.clock = 'Final'; x.rem = 0; } }));
    await ctx.send(f); await ctx.sleep(1500); await shot(p + '12-allfinal', { full: true });
    // wait: dismiss & stay
  }
  ctx.log('errors', JSON.stringify(ctx.errors.slice(0, 8)));
};
