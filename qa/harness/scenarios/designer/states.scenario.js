module.exports = async ctx => {
  const th = process.env.TH || 'dark'; const p = '1500-' + th + '-';
  const s = ctx.base(); const send = async x => { x.t = Date.now(); await ctx.send(x); };
  const shot = async n => { await ctx.sleep(1800); await ctx.js('document.body.offsetHeight'); await ctx.shot(n); await ctx.sleep(600); return ctx.shot(n); };
  if (th === 'light') await ctx.click('#thFlip');
  await send({ errors: [], needLogin: true, games: s.games.map(g => ({ ...g, mine: false })) });
  ctx.log('SO banner:', await ctx.text('#banner'), '| hero:', await ctx.text('#hero'), '| strip:', await ctx.text('#strip'), '| crumb:', await ctx.text('#crumb'), '| login btn display:', await ctx.js(`getComputedStyle(document.getElementById('bLogin')).display`));
  ctx.log('SO side:', (await ctx.text('#c-side')).slice(0, 200));
  ctx.log(await shot(p + '10-signedout'));
  await send({ ...s, errors: ['ESPN fantasy request failed: HTTP 429', 'Kalshi: timeout'] });
  ctx.log('ERR banner:', await ctx.text('#banner')); ctx.log(await shot(p + '11-error'));
  const f = JSON.parse(JSON.stringify(s)); f.games.forEach(g => { g.state = 'post'; g.detail = 'Final'; });
  [f.me, f.op].forEach(t => { t.liveN = 0; t.leftN = 0; t.doneN = (t.S || []).length; t.S.forEach(x => { if (x.g) { x.g.state = 'FINAL'; x.g.clock = 'Final'; x.rem = 0; } }); });
  await send(f);
  ctx.log('FINAL hero:', (await ctx.text('#hero')).replace(/\n/g, ' | ').slice(0, 300)); ctx.log('FINAL side:', (await ctx.text('#c-side')).replace(/\n/g, ' ').slice(0, 300));
  ctx.log(await shot(p + '12-allfinal'));
};
