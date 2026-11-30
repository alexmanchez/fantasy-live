// Example: baseline render of every tab with the newest real snapshot, then a signed-out snapshot.
module.exports = async ctx => {
  const s = ctx.base();
  s.t = Date.now();
  await ctx.send(s);
  await ctx.sleep(600);
  ctx.log('matchup', await ctx.shot('01-matchup'));
  ctx.log('matchup full', await ctx.shot('01-matchup-full', { full: true }));
  await ctx.click('#nPlayers'); await ctx.sleep(300);
  ctx.log('players', await ctx.shot('02-players'));
  await ctx.click('.pcard'); await ctx.sleep(500);
  ctx.log('player', await ctx.shot('03-player', { full: true }));
  await ctx.click('#nMarket'); await ctx.sleep(500);
  ctx.log('market', await ctx.shot('03b-market', { full: true }));
  await ctx.click('#nSeason'); await ctx.sleep(300);
  ctx.log('season', await ctx.shot('04-season', { full: true }));
  await ctx.click('#nMatch');
  await ctx.send({ t: Date.now(), errors: [], needLogin: true, games: s.games.map(g => ({ ...g, mine: false })) });
  await ctx.sleep(300);
  ctx.log('signed out', await ctx.shot('05-signed-out'));
  ctx.log('hero text:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('ipc calls:', ctx.calls.map(c => c.ch).join(','));
};
