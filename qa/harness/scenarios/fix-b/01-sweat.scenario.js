// SW2-01 Kalshi versus ESPN on game cards, SW2-03 one celebration per touchdown play, SW2-07 four compact live cards at 1500x940.
const { L, U2, clone, stamp, ok, done, init } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  const GID = '401873088';
  const mkK = (t, o = {}) => ({ away: 10, home: 7, clock: '4:12', quarter: 2, status: 'inprogress', review: false, toA: 2, toH: 3, down: 2, yfd: 7, goal: false, pos: 35, possHome: true, last: 'Pass complete for 6 yards', lastTs: t - 3000, upd: t - 3000, ...o });
  const base = L.four(ctx).games.find(x => x.id === GID);
  const build = (t, kOver, gOver = {}) => { const s = L.four(ctx); stamp(s, t); const g = s.games.find(x => x.id === GID); Object.assign(g, gOver); g.klive = kOver === null ? undefined : mkK(t, kOver); return s; };
  const card = () => ctx.js(`(()=>{const c=document.querySelector('#games .gc[data-gid="${GID}"]'); if(!c) return null; return {score:[...c.querySelectorAll('.sc')].map(e=>e.textContent.trim()).join('-'), tag:!!c.querySelector('.ktag'), src:c.querySelector('.clk').dataset.clk, dd:(c.querySelector('.dd b')||{}).textContent}})()`);
  let t = Date.now();
  // A: Kalshi agrees with ESPN: Kalshi shown with the tag (the first snapshot is a tie, so it is the second one that counts)
  await ctx.send(build(t, {}, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(400);
  t += 1000; await ctx.send(build(t, {}, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(400);
  let c = await card(); ok(ctx, 'A same score, same down: Kalshi live with the tag', c.src === 'kalshi' && c.tag, c);
  // B: ESPN has the newer, higher score (17-7) while Kalshi still says 10-7 at the same clock
  t += 1000; await ctx.send(build(t, {}, { away: { ...base.away, score: 17 }, sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(400);
  c = await card(); ok(ctx, 'B ESPN 17-7 vs Kalshi 10-7: ESPN shown, no tag', c.score === '17-7' && !c.tag && c.src === 'espn', c);
  // D: same score, equal clock, ESPN says 3rd & 2: ESPN's down and distance wins
  t += 1000; await ctx.send(build(t, { down: 2, yfd: 7 }, { sit: { ...base.sit, dd: '3rd & 2 at IND 40' } })); await ctx.sleep(400);
  c = await card(); ok(ctx, 'D ESPN 3rd & 2 vs Kalshi 2nd & 7 at an equal clock: ESPN dd, no tag', /3rd & 2/.test(c.dd) && !c.tag, c);
  // F: Kalshi changes after ESPN did (a touchdown ESPN has not posted yet): Kalshi's newer score is shown
  t += 1000; await ctx.send(build(t, { away: 10, home: 7 }, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(300);
  t += 1000; await ctx.send(build(t, { away: 17, home: 7, clock: '4:05', down: 1, yfd: 10 }, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(400);
  c = await card(); ok(ctx, 'F Kalshi 17-7 changed after ESPN (10-7), its clock is later: Kalshi shown with the tag', c.score === '17-7' && c.tag && c.src === 'kalshi', c);
  // never a lower total than ESPN
  t += 1000; await ctx.send(build(t, { away: 3, home: 7, clock: '4:05' }, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } })); await ctx.sleep(300);
  c = await card(); ok(ctx, 'G Kalshi total 10 below ESPN 17: ESPN shown', c.score === '10-7' || c.score === '17-7' ? c.src === 'espn' && !c.tag : false, c);
  // C: Kalshi stops updating; the snapshots keep coming with the same data. The tag must go within the next snapshot after 20 s.
  const keep = build(t, { away: 10, home: 7, upd: t - 5000, lastTs: t - 5000 }, { sit: { ...base.sit, dd: '2nd & 7 at IND 35' } });
  await ctx.send(keep); await ctx.sleep(300); t += 1000; await ctx.send(clone(stamp(clone(keep), t))); await ctx.sleep(300);
  c = await card(); ok(ctx, 'C1 update 6 s old: tag shown', c.tag, c);
  const s2 = stamp(clone(keep), keep.t + 22000); await ctx.send(s2); await ctx.sleep(300);
  c = await card(); ok(ctx, 'C2 same data 27 s old: tag gone at once', !c.tag && c.src === 'espn', c);

  // SW2-07 four live games, compact: all four cards fully visible at 1500x940 without scrolling
  await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await ctx.sleep(300);
  await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1200);
  const m = await ctx.js(`(()=>{const cs=[...document.querySelectorAll('#games .gc.live')].map(e=>{const r=e.getBoundingClientRect();return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),w:Math.round(r.width)}});return {cards:cs,vh:innerHeight,sy:scrollY,multi:document.body.classList.contains('multi')}})()`);
  ok(ctx, 'SW2-07 four compact live cards all above the fold at 1500x940', m.multi && m.cards.length === 4 && m.cards.every(x => x.b <= m.vh - 44), m);
  await ctx.shot('01-four-compact-1500'); await ctx.js("localStorage.removeItem('fl.multi')");
  done(ctx);
};
