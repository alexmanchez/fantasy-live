// T-29: a widget throwing does not stop the others; corrupt localStorage is ignored and removed.
const { mk } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, both, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const s = snap(); const g0 = s.games[0];
  const broken = (n, extra) => { const x = snap(extra); x.byGame = { a: { gid: g0.id, net: 5, me: null, op: [] } }; x.games = x.games.map((g, i) => i === 0 ? { ...g, state: 'pre' } : g); x.me.act = n; return x; };
  const e0 = ctx.errors.length;
  await ctx.send(broken(10)); await ctx.sleep(300);
  ck('hero still rendered', /vs/.test(await ctx.text('#hero')));
  ck('lineups still rendered', (await ctx.count('#h2h table.h2h tbody tr')) > 3);
  ck('league still rendered', (await ctx.count('#league tr')) > 3);
  ck('standings still rendered', (await ctx.count('#standings tbody tr')) > 3);
  ck('games still rendered', (await ctx.count('#games .gc')) > 0);
  await ctx.send(broken(11)); await ctx.sleep(200); await ctx.send(broken(12)); await ctx.sleep(1200);
  const errs = ctx.errors.slice(e0).filter(e => /insights/.test(e.message));
  ck('exactly one console.error for the broken widget over 3 different snapshots + timer', errs.length === 1, JSON.stringify(ctx.errors.slice(e0).map(e => e.message)));
  ck('hero shows newest data', /12\.0/.test(await ctx.text('#hero')));
  await ctx.shot('b-robust-broken');
  // recovery
  await ctx.send(snap()); await ctx.sleep(300);
  ck('insights recovered', /Insights/i.test(await ctx.text('#insights')));
  // corrupt storage
  const bad = { 'fl.layout': '{"c-left":["nope","w-feed",5,null],"zzz":["w-h2h"],"c-right":"x"}', 'fl.gameOrder': '{"a":1}', 'fl.celeb': 'bogus', 'fl.gc': '[1,2]', 'showWP': 'q' };
  for (const [k, v] of Object.entries(bad)) await ctx.js(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})`);
  const e1 = ctx.errors.length;
  await ctx.reload(); await ctx.send(snap()); await ctx.sleep(500);
  ck('no console errors after corrupt storage', ctx.errors.length === e1, JSON.stringify(ctx.errors.slice(e1)));
  ck('hero renders', /vs/.test(await ctx.text('#hero')));
  const ls = k => ctx.js(`localStorage.getItem(${JSON.stringify(k)})`);
  ck('fl.layout cleaned to known ids', (await ls('fl.layout')) === '{"c-left":["w-feed"]}', await ls('fl.layout'));
  ck('w-feed moved into left column', await ctx.js("document.getElementById('w-feed').parentElement.id") === 'c-left');
  ck('fl.gameOrder removed', (await ls('fl.gameOrder')) === null, await ls('fl.gameOrder'));
  ck('fl.gc removed', (await ls('fl.gc')) === null);
  ck('fl.celeb removed on read', await ctx.js("import('./src/renderer/celebrations.js').then(m=>m.getCelebMode())") === 'all' && (await ls('fl.celeb')) === null);
  await ctx.js("localStorage.setItem('fl.layout','5'); localStorage.setItem('fl.gameOrder','not json')");
  await ctx.reload(); await ctx.send(snap()); await ctx.sleep(400);
  ck('non-object layout removed', (await ls('fl.layout')) === null);
  ck('unparseable gameOrder removed', (await ls('fl.gameOrder')) === null);
  ck('still no errors', ctx.errors.length === e1, JSON.stringify(ctx.errors.slice(e1)));
  await ctx.js("localStorage.clear()");
  done();
};
