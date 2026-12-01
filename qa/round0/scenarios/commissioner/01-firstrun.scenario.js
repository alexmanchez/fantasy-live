module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  // A: brand new user, not signed in
  await ctx.send({ t: Date.now(), errors: [], needLogin: true, games: b.games.map(g => ({ ...g, mine: false })) });
  await ctx.sleep(500);
  ctx.log('A banner:', JSON.stringify(await ctx.text('#banner')));
  ctx.log('A hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('A login btn visible:', await ctx.js(`getComputedStyle(document.getElementById('bLogin')).display`));
  await ctx.click('#nPlayers'); ctx.log('A players:', JSON.stringify(await ctx.text('#vPlayers')));
  await ctx.click('#nSeason'); ctx.log('A season:', JSON.stringify(await ctx.text('#vSeason')));
  await ctx.click('#nMatch');
  ctx.log('A shot', await ctx.shot('01a-needlogin'));
  // B: signed in as non-member: main sets needLogin + errors (401/403)
  await ctx.send({ t: Date.now(), errors: ['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 403'], needLogin: true, games: b.games.map(g => ({ ...g, mine: false })) });
  await ctx.sleep(300);
  ctx.log('B banner (403 + needLogin):', JSON.stringify(await ctx.text('#banner')), 'class=', await ctx.js(`document.getElementById('banner').className`));
  ctx.log('B shot', await ctx.shot('01b-403-notmember'));
  // C: signed in, league ok, but myId not in league (teamId typo or 15 teams etc.) -> no me
  const c = JSON.parse(JSON.stringify(b)); delete c.me; delete c.op; delete c.alerts; delete c.swings; delete c.byGame; delete c.props; c.myId = 99; c.focusId = 99;
  await ctx.send(c); await ctx.sleep(400);
  ctx.log('C hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('C strip count:', await ctx.count('.sm3'), 'mine highlighted:', await ctx.count('.sm3.mine'));
  ctx.log('C h2h:', JSON.stringify((await ctx.text('#h2h'))||''));
  ctx.log('C shot', await ctx.shot('01c-no-team'));
  // D: Settings
  await ctx.send(b); await ctx.sleep(300);
  await ctx.click('#bSet'); await ctx.sleep(300);
  ctx.log('D settings labels:', JSON.stringify(await ctx.js(`[...document.querySelectorAll('.dlg label, .dlg input')].map(e=>e.tagName+':'+(e.id||'')+':'+(e.value!==undefined&&e.tagName==='INPUT'?e.value:e.textContent))`)));
  ctx.log('D shot', await ctx.shot('01d-settings'));
  await ctx.click('#sSave'); await ctx.sleep(300);
  ctx.log('D cfg:set args (defaults, untouched):', JSON.stringify(ctx.calls.filter(c => c.ch === 'cfg:set').map(c => c.args)));
  // user types 1 explicitly / 30
  for (const v of ['1', '5', '30', '']) {
    await ctx.click('#bSet'); await ctx.sleep(200);
    await ctx.js(`document.getElementById('sRef').value=${JSON.stringify(v)}`); await ctx.click('#sSave'); await ctx.sleep(200);
  }
  ctx.log('D cfg:set refresh values:', JSON.stringify(ctx.calls.filter(c => c.ch === 'cfg:set').map(c => c.args[0].refresh)));
  // bad league id
  await ctx.click('#bSet'); await ctx.sleep(200);
  await ctx.js(`document.getElementById('sLeague').value='abc';document.getElementById('sTeam').value='13'`); await ctx.click('#sSave'); await ctx.sleep(200);
  ctx.log('D bad league last args:', JSON.stringify(ctx.calls.filter(c => c.ch === 'cfg:set').pop().args));
};
