// Item 10 game-log scoring text for K and D/ST rows, then the screenshots to look at (both themes, theme verified through data-theme, 1 s after toggling).
const { L, ok, done, init, stamp, clone } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  const DST = -16029;
  const row = (wk, brk) => ({ wk, opp: 'vs TB', played: true, fpts: 9, proj: 7, brk });
  ctx.mock.gamelog = () => ({ pos: 'D/ST', total: 40, avg: 8, owned: 50, rows: [row(1, { head: 'D/ST', items: [{ text: '3 sacks', pts: 3 }, { text: '1 INT', pts: 2 }] }), row(2, [{ text: '2 sacks', pts: 2 }]), row(3, null)] });
  await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(500);
  await ctx.click('#nPlayers'); await ctx.sleep(400); await ctx.click(`.pcard[data-pid="${DST}"]`); await ctx.sleep(1200);
  const g = await ctx.js(`[...document.querySelectorAll('#glog tbody tr')].map(r=>r.textContent.replace(/\\s+/g,' ').trim())`);
  ok(ctx, 'item 10: D/ST game log shows the scoring text (object and array forms)', /3 sacks \+3 · 1 INT \+2/.test(g[0]) && /2 sacks \+2/.test(g[1]) && (await ctx.js(`/Scoring/.test(document.querySelector('#glog thead').textContent)`)), g);
  ctx.mock.gamelog = () => ({ pos: 'K', total: 30, avg: 8, owned: 50, rows: [row(1, { head: 'K', items: [{ text: '2 FG 40-49', pts: 8 }, { text: '3 XP', pts: 3 }] })] });
  await ctx.click('#pBack'); await ctx.sleep(300);
  done(ctx);

  for (const th of ['dark', 'light']) {
    await L.setTheme(ctx, th);
    const snap = () => stamp(L.live1(ctx));
    const shot = async name => { await ctx.sleep(1300); const t = await L.theme(ctx); ctx.log(`${name} theme=${t}`); await ctx.shot(`08-${name}-${th}`); };
    await ctx.resize(1500, 940); await ctx.js(`localStorage.setItem('fl.multi','1')`); await ctx.reload(); await ctx.sleep(300); await L.setTheme(ctx, th);
    await ctx.send(stamp(L.liveN(ctx, 4))); await ctx.sleep(800); await shot('four-compact-1500');
    await ctx.js(`localStorage.removeItem('fl.multi')`); await ctx.reload(); await ctx.sleep(300); await L.setTheme(ctx, th);
    for (const [w, h] of [[1500, 940], [1280, 720]]) {
      await ctx.resize(w, h); await ctx.send(snap()); await ctx.click('#nSeason'); await ctx.sleep(500); await ctx.js("document.querySelector('#vSeason .tscroll').scrollIntoView({block:'center'})"); await shot(`season-${w}`);
      await ctx.click('#nMatch'); await ctx.sleep(300);
    }
    await ctx.resize(1500, 940); await ctx.send(snap()); await ctx.click('#bSet'); await ctx.sleep(600); await shot('settings'); await ctx.js(`document.getElementById('sCancel').click()`); await ctx.sleep(300);
    const s = snap(); s.league = s.league.slice(0, 4); s.league[1].h.name = 'The Extraordinarily Long Fantasy Team Name Number One'; s.league[1].a.name = 'The Extraordinarily Long Fantasy Team Name Number Two';
    await ctx.send(s); await ctx.click('#nMatch'); await ctx.sleep(400); await shot('strip-long');
    await ctx.send(snap()); await ctx.click('#nMarket'); await ctx.sleep(600); await shot('projections');
    await ctx.click('#nMatch'); await ctx.sleep(300);
  }
  ctx.log('errors', ctx.errors.length);
};
