// Analyst tour: every tab, both themes, newest live snapshot (unmodified)
module.exports = async ctx => {
  const s = ctx.base(); s.t = Date.now();
  await ctx.send(s); await ctx.sleep(3000);
  ctx.log('matchup', await ctx.shot('01-matchup-dark', { full: true }));
  await ctx.click('#nMarket'); await ctx.sleep(800);
  ctx.log('market', await ctx.shot('02-market-dark', { full: true }));
  ctx.log('market text', (await ctx.text('#vMarket')).slice(0, 1500));
  await ctx.click('[data-mmath]'); await ctx.sleep(500);
  ctx.log('market math', await ctx.shot('03-market-math-dark', { full: true }));
  await ctx.click('#nSeason'); await ctx.sleep(500);
  ctx.log('season', await ctx.shot('04-season-dark', { full: true }));
  await ctx.click('#nPlayers'); await ctx.sleep(500);
  ctx.log('players', await ctx.shot('05-players-dark', { full: true }));
  await ctx.click('#thFlip'); await ctx.sleep(500);
  await ctx.click('#nMatch'); await ctx.sleep(800);
  ctx.log('matchup light', await ctx.shot('06-matchup-light', { full: true }));
  await ctx.click('#nMarket'); await ctx.sleep(800);
  ctx.log('market light', await ctx.shot('07-market-light', { full: true }));
  await ctx.click('#nSeason'); await ctx.sleep(500);
  ctx.log('season light', await ctx.shot('08-season-light', { full: true }));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
