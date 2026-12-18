// "Through the game" (projchart.js): the Projections tab and a player page with a projection history that ends on the snapshot's own
// numbers. Run with --size=1920x1080 (or 3440x1440); env TAG = file prefix. Fixture: test/fixtures/snapshot-full.json (invented players).
const path = require('path');
module.exports = async ctx => {
  const tag = process.env.TAG || 'pj';
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.sleep(500);
  const s = ctx.load(path.resolve('test/fixtures/snapshot-full.json')), shift = Date.now() - s.t; s.t = Date.now();
  const all = [...s.me.S, ...s.me.bn, ...s.op.S, ...s.op.bn];
  for (const p of all) if (p.g && p.g.kickTs) p.g.kickTs += shift;
  // a story per player: prices rebuilt for the days before the app was opened, recorded from 50 minutes before kickoff, a hole in the
  // second quarter (the app was closed) filled from price history, and scoring plays that move points from "to come" to "scored"
  ctx.mock.projhist = id => {
    const p = all.find(x => x.id === Number(id));
    if (!p || !p.mkt) return { kick: p && p.g ? p.g.kickTs : null, state: p && p.g ? p.g.state : 'PRE', pts: [] };
    const k = p.mkt, kick = p.g.kickTs, now = s.t, live = p.g.state === 'LIVE', pts = [], r1 = x => Math.round(x * 10) / 10;
    const pre0 = k.mean - k.parts.a * 0.35 - (live ? 2.2 : 0.8), e0 = live ? k.parts.e / Math.max(0.2, p.g.frac) * 1 : k.parts.e, open = Math.min(now, kick) - 50 * 60000;
    for (let t = kick - 4 * 86400000; t < open; t += 3600000) { const u = (t - kick + 4 * 86400000) / (4 * 86400000); pts.push({ t, s: 0, f: 0, mean: r1(pre0 - 1.4 + 1.4 * u + 0.5 * Math.sin(u * 19)), r: 1 }); }
    for (let t = open; t < Math.min(now, kick); t += 5 * 60000) { const mean = r1(pre0 + 0.3 * Math.sin(t / 7e5)); pts.push({ t, s: 0, f: 0, mean, lo: r1(mean - 8.5), hi: r1(mean + 10), a: 0, m: r1(mean - e0), e: r1(e0), x: p.proj }); }
    if (live) {
      const played = 1 - p.g.frac, n = 60, scores = [0.12, 0.3, 0.48, 0.8].map(f => f * n | 0);
      let a = 0;
      for (let i = 1; i < n; i++) {
        const u = i / n, t = kick + u * (now - kick), f = u * played;
        if (scores.includes(i)) a = r1(Math.min(k.parts.a, a + k.parts.a / 4 + (i % 2 ? 0.6 : -0.6)));
        if (i === n - 1) a = k.parts.a;
        const mean = r1(pre0 + (k.mean - pre0) * (a / (k.parts.a || 1)) * 0.9 + (k.mean - pre0) * 0.1 * u + 0.4 * Math.sin(i / 3)), e = r1(e0 * (1 - f));
        if (u > 0.34 && u < 0.46) { if (i % 2) pts.push({ t, s: 1, f: r1(f), mean, r: 1 }); continue; }
        pts.push({ t, s: 1, f: Math.round(f * 100) / 100, mean, lo: r1(Math.max(a, mean - 8.5 * (1 - f))), hi: r1(mean + 10 * (1 - f)), a, m: r1(mean - a - e), e, x: r1(a + p.proj * (1 - f)) });
      }
    }
    return { kick, state: p.g.state, rebuilt: true, pts };
  };
  await ctx.send(s); await ctx.sleep(1500);
  for (const th of ['dark', 'light']) {
    await ctx.click('#nMarket'); await ctx.sleep(600); await ctx.send(s); await ctx.sleep(900);
    await ctx.shot(`${tag}-proj-${th}`, { full: true });
    await ctx.shot(`${tag}-proj-${th}-fold`);
    await ctx.click('[data-mkp="5010"]'); await ctx.sleep(500); await ctx.send(s); await ctx.sleep(900);
    await ctx.shot(`${tag}-proj-pregame-${th}-fold`);
    await ctx.click('[data-mkp="5001"]'); await ctx.sleep(300);
    await ctx.click('#nPlayers'); await ctx.sleep(400); await ctx.click('#vPlayers tr.pb-r'); await ctx.sleep(700); await ctx.send(s); await ctx.sleep(900);
    await ctx.shot(`${tag}-player-${th}`, { full: true });
    await ctx.click('#pBack'); await ctx.sleep(300);
    await ctx.click('#thFlip'); await ctx.sleep(500);
  }
  ctx.log('pj text', JSON.stringify(await ctx.text('#vMarket .pj')).slice(0, 600));
  ctx.log('errors', JSON.stringify(ctx.errors).slice(0, 500));
};
