// Offline / partial failure / recovery: banner, stale data, sign-in state.
module.exports = async ctx => {
const shot = async n => { await ctx.sleep(600); return ctx.shot(n); };
  const B = () => { const s = ctx.base(); s.t = Date.now(); return s; };
  const st = async tag => ctx.log(tag.padEnd(34), JSON.stringify(await ctx.js(`({ban:document.getElementById('banner').innerText, cls:document.getElementById('banner').className, login:getComputedStyle(document.getElementById('bLogin')).display, hero:document.getElementById('hero').innerText.slice(0,60).split(String.fromCharCode(10)).join(' | '), h2h:document.getElementById('h2h').innerText.length, games:document.querySelectorAll('#games .gc').length, strip:document.querySelectorAll('#strip .sm3').length, league:document.getElementById('league').innerText.length, feed:document.getElementById('feed').innerText.length, upd:document.getElementById('upd').innerText, crumb:document.getElementById('crumb').innerText})`)));
  await ctx.send(B()); await ctx.sleep(500); await st('1 healthy');
  // tick catch path
  await ctx.send({ t: Date.now(), errors: ['boom: tick failed'], games: [] }); await st('2 catch-path {errors,games:[]}');
  await shot('01-catchpath');
  await ctx.send(B()); await ctx.sleep(300); await st('3 healthy again (banner should clear)');
  await shot('02-after-recovery');
  // ESPN Fantasy failed once, NFL ok: errors, no me, games present
  let s = B(); for (const k of ['me','op','wp','extra','hist','alerts','swings','byGame','league','feed','standings','season','props','propsById','focusId']) delete s[k]; s.errors = ['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 500'];
  await ctx.send(s); await ctx.sleep(300); await st('4 fantasy failed, NFL ok'); await shot('03-fantasy-failed');
  await ctx.send(B()); await ctx.sleep(300); await st('5 healthy again');
  // NFL scoreboard failed, fantasy ok: games empty
  s = B(); s.games = []; s.errors = ['NFL scoreboard: site.api.espn.com aborted']; await ctx.send(s); await ctx.sleep(300); await st('6 NFL failed (games [] but me present)'); await shot('04-nfl-failed');
  await ctx.send(B()); await ctx.sleep(300); await st('7 healthy again');
  // Kalshi failed: errors + no kalshi on games
  s = B(); s.games.forEach(g => { delete g.kalshi; delete g.klive; }); s.errors = ['Kalshi: api.elections.kalshi.com returned 429']; await ctx.send(s); await ctx.sleep(300); await st('8 kalshi failed'); await shot('05-kalshi-failed');
  await ctx.send(B()); await ctx.sleep(300); await st('9 healthy again');
  // needLogin after healthy (cookies expired): main sends no me/league
  s = B(); for (const k of ['me','op','wp','extra','hist','alerts','swings','byGame','league','feed','standings','season','props','propsById','focusId','week','leagueName','myId']) delete s[k]; s.needLogin = true; s.games.forEach(g => g.mine = false);
  await ctx.send(s); await ctx.sleep(300); await st('10 needLogin after healthy'); await shot('06-needlogin');
  // 401 => needLogin + errors
  s.errors = ['ESPN Fantasy: lm-api-reads.fantasy.espn.com returned 401']; await ctx.send(s); await ctx.sleep(300); await st('11 needLogin+errors (401)');
  await ctx.send(B()); await ctx.sleep(300); await st('12 healthy after login');
  // _h cache interplay: needLogin -> error -> needLogin
  s = B(); s.needLogin = true; await ctx.send(s); await st('13 needLogin');
  await ctx.send({ t: Date.now(), errors: ['x err'], games: [] }); await st('14 error');
  s = B(); s.needLogin = true; await ctx.send(s); await st('15 needLogin again (banner should be sign-in text)');
  // time since update: when snapshots stop (main hung), upd keeps counting but nothing else warns
  await ctx.send(B()); await ctx.sleep(4200); await st('16 4s after last snapshot');
  ctx.log('errors', JSON.stringify(ctx.errors));
};
