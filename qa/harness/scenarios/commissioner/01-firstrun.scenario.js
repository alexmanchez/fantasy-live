module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  const bare = errs => ({ t: Date.now(), errors: errs, needLogin: true, games: b.games.map(g => ({ ...g, mine: false })) });
  await ctx.send(bare([])); await ctx.sleep(500);
  ctx.log('A banner:', JSON.stringify(await ctx.text('#banner')));
  ctx.log('A hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('A bLogin display:', await ctx.js(`getComputedStyle(document.getElementById('bLogin')).display`));
  await ctx.click('#nPlayers'); ctx.log('A players:', JSON.stringify(await ctx.text('#vPlayers')));
  await ctx.click('#nSeason'); ctx.log('A season:', JSON.stringify(await ctx.text('#vSeason')));
  await ctx.click('#nMarket'); await ctx.sleep(300); ctx.log('A market:', JSON.stringify((await ctx.text('#vMarket')).slice(0, 200)));
  await ctx.click('#nMatch'); ctx.log('A shot', await ctx.shot('01a-needlogin'));
  await ctx.send(bare(['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 403'])); await ctx.sleep(300);
  ctx.log('B (403 + needLogin) banner:', JSON.stringify(await ctx.text('#banner')), 'class=', await ctx.js(`document.getElementById('banner').className`));
  ctx.log('B shot', await ctx.shot('01b-403'));
  const e404 = bare(['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 404']); e404.needLogin = false;
  await ctx.send(e404); await ctx.sleep(300);
  ctx.log('C (404 wrong league id) banner:', JSON.stringify(await ctx.text('#banner')), 'login btn:', await ctx.js(`getComputedStyle(document.getElementById('bLogin')).display`), 'hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('C shot', await ctx.shot('01c-404'));
  // signed in, but my team not in schedule this week / no team: snapshot without me
  const c = JSON.parse(JSON.stringify(b)); delete c.me; delete c.op; delete c.alerts; delete c.swings; delete c.byGame; delete c.props; c.myId = 9;
  await ctx.send(c); await ctx.sleep(400);
  ctx.log('D (signed in, no me/op e.g. my team on bye or not paired) hero:', JSON.stringify(await ctx.text('#hero')), 'h2h:', JSON.stringify(await ctx.text('#h2h')));
  ctx.log('D shot', await ctx.shot('01d-no-me'));
  // Settings
  await ctx.send(b); await ctx.sleep(300);
  await ctx.click('#bSet'); await ctx.sleep(300);
  ctx.log('E settings:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('.dlg label, .dlg input, .dlg button')].map(e=>e.tagName+':'+(e.id||'')+':'+(e.tagName==='INPUT'?e.value:e.textContent))`)));
  ctx.log('E shot', await ctx.shot('01e-settings'));
  await ctx.click('#sSave'); await ctx.sleep(300);
  for (const v of ['1', '5', '15', '']) { await ctx.click('#bSet'); await ctx.sleep(200); await ctx.js(`document.getElementById('sRef').value=${JSON.stringify(v)}`); await ctx.click('#sSave'); await ctx.sleep(200); }
  ctx.log('E refresh sent (untouched, then typed 1,5,15,empty):', JSON.stringify(ctx.calls.filter(c => c.ch === 'cfg:set').map(c => c.args[0].refresh)));
  await ctx.click('#bSet'); await ctx.sleep(200);
  await ctx.js(`document.getElementById('sLeague').value='abc';document.getElementById('sSeason').value='2027';document.getElementById('sTeam').value='13'`); await ctx.click('#sSave'); await ctx.sleep(200);
  ctx.log('E bad league last args:', JSON.stringify(ctx.calls.filter(c => c.ch === 'cfg:set').pop().args));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
