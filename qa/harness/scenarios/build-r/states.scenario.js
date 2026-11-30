// Pushes snapshots shaped like the new reliability states (needTeam, bye, stale with last good data) through the current renderer.
const src = (o = {}) => ({ ok: true, lastOk: Date.now(), err: null, backoff: false, ...o });
module.exports = async ctx => {
  const base = ctx.base();
  const sources = { espn: src(), nfl: src(), kalshi: src(), pm: src() };
  const common = { seq: 1, auth: 'ok', leagueId: 1330096, seasonYear: 2026, sources, stale: false, needTeam: false, bye: false };

  // 1. needTeam: league loaded, no team of mine
  const nt = { ...base, ...common, seq: 2, t: Date.now(), needTeam: true, myId: null, focusId: null };
  for (const k of ['me', 'op', 'wp', 'alerts', 'swings', 'byGame', 'props', 'propsById', 'hist']) delete nt[k];
  nt.teams = (base.standings || []).map(s => ({ id: s.id, name: s.name, abbrev: '', logo: '' }));
  await ctx.send(nt); await ctx.sleep(500);
  ctx.log('needTeam shot', await ctx.shot('10-needTeam'));
  ctx.log('needTeam hero:', JSON.stringify(await ctx.text('#hero')));
  ctx.log('needTeam strip matchups:', await ctx.count('.sm3'));

  // 2. bye: my team has no opponent
  const bye = { ...nt, seq: 3, t: Date.now(), needTeam: false, bye: true, myId: base.myId, focusId: base.myId };
  await ctx.send(bye); await ctx.sleep(500);
  ctx.log('bye shot', await ctx.shot('11-bye'));
  ctx.log('bye hero:', JSON.stringify(await ctx.text('#hero')));

  // 3. stale: everything from last good data, ESPN failing
  const st = { ...base, ...common, seq: 4, t: Date.now(), stale: true, sources: { ...sources, espn: src({ ok: false, lastOk: Date.now() - 20000, err: 'ESPN is limiting requests (429)', backoff: true }) }, teams: nt.teams };
  await ctx.send(st); await ctx.sleep(500);
  ctx.log('stale shot', await ctx.shot('12-stale'));
  ctx.log('stale hero:', JSON.stringify((await ctx.text('#hero')).slice(0, 120)));

  // 4. auth states with no league
  for (const auth of ['notMember', 'leagueNotFound', 'error']) {
    await ctx.send({ seq: 10, t: Date.now(), errors: [auth + ' message'], auth, needLogin: false, sources, games: base.games.map(g => ({ ...g, mine: false })) });
    await ctx.sleep(300);
    ctx.log(auth, 'hero:', JSON.stringify(await ctx.text('#hero')), 'banner:', JSON.stringify(await ctx.text('#banner')));
  }
};
