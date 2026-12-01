// Offline / error / recovery sequences
module.exports = async ctx => {
  const T = () => Date.now();
  const clone = o => JSON.parse(JSON.stringify(o));
  const info = async tag => ctx.log(tag, JSON.stringify({
    banner: await ctx.text('#banner'), bannerCls: await ctx.js("document.getElementById('banner').className"),
    login: await ctx.js("getComputedStyle(document.getElementById('bLogin')).display"),
    crumb: await ctx.text('#crumb'), hero: (await ctx.text('#hero') || '').slice(0, 70).replace(/\n/g, ' | '),
    h2h: (await ctx.text('#h2h') || '').length, games: await ctx.count('.gwrap'), feed: (await ctx.text('#feed')||'').length, strip: await ctx.count('.sm3'),
    upd: await ctx.text('#upd'), tick2: (await ctx.text('#ticker2')||'').slice(0,40) }));
  const base = ctx.base(); base.t = T();
  await ctx.send(base); await ctx.sleep(500); await info('A healthy');
  await ctx.shot('01a-healthy');
  // tick catch path
  await ctx.send({ t: T(), errors: ['boom: fetch failed'], games: [] }); await ctx.sleep(300); await info('B tick-catch {errors,games:[]}');
  await ctx.shot('01b-tickcatch');
  await ctx.send(clone(base)); await ctx.sleep(300); await info('C healthy again (banner cleared?)');
  await ctx.shot('01c-recovered');
  // ESPN fantasy fails once: no me, errors present, games from NFL still present
  const e1 = clone(base); delete e1.me; delete e1.op; delete e1.league; delete e1.feed; delete e1.hist; delete e1.season; delete e1.standings; delete e1.props; delete e1.propsById; delete e1.byGame; delete e1.swings; delete e1.alerts; delete e1.extra; delete e1.wp; delete e1.focusId; delete e1.week; delete e1.myId; delete e1.leagueName;
  e1.games = e1.games.map(g => ({ ...g, mine: false })); e1.errors = ['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 503']; e1.t = T();
  await ctx.send(e1); await ctx.sleep(300); await info('D ESPN fantasy failed once');
  await ctx.shot('01d-espnfail');
  const c2 = clone(base); c2.t = T(); await ctx.send(c2); await ctx.sleep(300); await info('E healthy again');
  // NFL scoreboard fails: me present, games []
  const n1 = clone(base); n1.games = []; n1.errors = ['NFL scoreboard: site.api.espn.com returned 500']; n1.t = T();
  await ctx.send(n1); await ctx.sleep(300); await info('F NFL scoreboard failed');
  await ctx.shot('01f-nflfail');
  // me with empty games and banner
  await ctx.click('#nPlayers'); await ctx.sleep(200); await ctx.click('.pcard'); await ctx.sleep(300);
  await info('G player page with games []');
  await ctx.shot('01g-playerpage-nogames');
  await ctx.click('#nMatch');
  const c3 = clone(base); c3.t = T(); await ctx.send(c3); await ctx.sleep(300); await info('H healthy again');
  // Kalshi failure: main swallows; simulate kalshi null on games
  const k1 = clone(base); k1.games.forEach(g => { delete g.kalshi; }); k1.t = T();
  await ctx.send(k1); await ctx.sleep(300); await info('I kalshi gone from all games');
  await ctx.shot('01i-nokalshi');
  // everything fails
  await ctx.send({ t: T(), errors: ['NFL scoreboard: x', 'ESPN Fantasy: y'], games: [], needLogin: false }); await ctx.sleep(300); await info('J everything fails');
  await ctx.shot('01j-everything');
  // stale: stop sending, wait 16s
  await ctx.sleep(16500); await info('K 16s stale');
  await ctx.shot('01k-stale');
  const c4 = clone(base); c4.t = T(); await ctx.send(c4); await ctx.sleep(1500); await info('L after recovery');
  // error banner with long text
  const L = clone(base); L.errors = ['ESPN Fantasy: ' + 'x'.repeat(600)]; L.t=T(); await ctx.send(L); await ctx.sleep(300); await ctx.shot('01l-longerr');
  ctx.log('banner height', await ctx.js("document.getElementById('banner').getBoundingClientRect().height"));
  // errors + then needLogin + then errors then healthy
  await ctx.send({ ...clone(base), needLogin: true, errors: ['ESPN Fantasy: 401'], t: T() }); await ctx.sleep(300); await info('M needLogin+errors');
  await ctx.send({ ...clone(base), t: T() }); await ctx.sleep(300); await info('N healthy after needLogin');
};
