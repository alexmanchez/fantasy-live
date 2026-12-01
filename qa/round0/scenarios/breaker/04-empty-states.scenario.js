// No live games / Tuesday / bye weeks / empty lineup / playoff bye (no opponent) / offseason.
module.exports = async ctx => {
  const shot = async n => { await ctx.sleep(700); return ctx.shot(n); };
  const B = () => { const s = ctx.base(); s.t = Date.now(); return s; };
  const probe = async tag => ctx.log(tag.padEnd(30), JSON.stringify(await ctx.js(`({crumb:crumb.innerText, hero:hero.innerText.split(String.fromCharCode(10)).slice(0,14).join(' | ').slice(0,230), market:market.innerText.slice(0,70).split(String.fromCharCode(10)).join('|'), games:document.querySelectorAll('#games .gc').length, gcount:gcount.innerText, gtxt:games.innerText.slice(0,40), ticker:document.getElementById('ticker').innerText.length, ins:insights.innerText.slice(0,160).split(String.fromCharCode(10)).join('|'), swings:swings.innerText.slice(0,60).split(String.fromCharCode(10)).join('|'), props:props.innerText.slice(0,70).split(String.fromCharCode(10)).join('|')})`)));
  let s = B(); await ctx.send(s); await probe('baseline');
  // all games final (Tuesday)
  s = B(); s.games.forEach(g => { g.state = 'post'; g.detail = 'Final'; delete g.klive; delete g.drive; }); s.me.S.forEach(x => { x.g.state = 'FINAL'; x.g.frac = 0; }); s.op.S.forEach(x => { x.g.state = 'FINAL'; x.g.frac = 0; });
  await ctx.send(s); await ctx.sleep(300); await probe('all FINAL (Tuesday)'); await shot('10-all-final');
  // all pre (Thursday morning)
  s = B(); s.games.forEach(g => { g.state = 'pre'; g.detail = 'Thu 8:15 PM'; delete g.klive; delete g.drive; delete g.drives; g.home.score = 0; g.away.score = 0; }); for (const sd of [s.me, s.op]) { sd.S.forEach(x => { x.g.state = 'PRE'; x.g.frac = 1; x.act = 0; x.box = null; x.brk = null; }); sd.act = 0; }
  await ctx.send(s); await ctx.sleep(300); await probe('all PRE'); await shot('11-all-pre');
  // many bye starters
  s = B(); s.me.S.forEach((x, i) => { if (i < 6) { x.g = { ab: x.g.ab, gid: null, state: 'BYE', frac: 0, vs: 'bye', kick: '' }; x.act = 0; } });
  await ctx.send(s); await ctx.sleep(300); await probe('6 starters on BYE'); 
  // empty S
  s = B(); s.me.S = []; s.me.act = 0; s.me.live = 0; await ctx.send(s); await ctx.sleep(300); await probe('me.S empty'); await shot('12-empty-S');
  // no games at all but fantasy ok
  s = B(); s.games = []; s.byGame = {}; await ctx.send(s); await ctx.sleep(300); await probe('games [] with me');
  // playoff bye / no opponent: main skips me/op/props/byGame/alerts but keeps league
  s = B(); for (const k of ['me','op','wp','extra','hist','alerts','swings','byGame','props','propsById']) delete s[k]; s.games.forEach(g => g.mine = false); s.errors = [];
  await ctx.send(s); await ctx.sleep(500); await probe('no-opponent (playoff bye)'); await shot('13-no-opponent');
  await ctx.click('#nPlayers'); await ctx.sleep(200); ctx.log('players page text:', JSON.stringify(await ctx.text('#vPlayers')));
  await ctx.click('#nSeason'); await ctx.sleep(200); ctx.log('season page text(60):', JSON.stringify((await ctx.text('#vSeason') || '').slice(0,60)));
  await ctx.click('#nMatch');
  // offseason / preseason: no schedule, no league, no week
  s = { t: Date.now(), errors: [], needLogin: false, games: [] }; await ctx.send(s); await ctx.sleep(500); await probe('offseason: nothing at all'); await shot('14-offseason');
  ctx.log('errors', JSON.stringify(ctx.errors.map(e => e.message.slice(0, 120))));
};
