const { app } = require('electron');
module.exports = async ctx => {
  const rend = () => app.getAppMetrics().find(x => x.type === 'Tab').cpu.cumulativeCPUUsage;
  const base = ctx.base();
  for (const H of [1519, 7200]) {
    const mk = i => { const s = JSON.parse(JSON.stringify(base)); s.t = Date.now(); const t0 = s.t - H * 5000; s.hist = Array.from({ length: H }, (_, k) => ({ t: t0 + k * 5000, wp: 0.5 + 0.4 * Math.sin(k / 80), me: 50 + k / 70, op: 50 + k / 80 })); s.feed = Array.from({ length: 500 }, (_, k) => ({ t: s.t - k * 40000, id: 1000 + (k % 40), n: 'P' + k, pos: 'WR', ab: 'CLE', head: '', d: 0.1 * (k % 9), act: 5, tid: 9, team: 'Team A', tot: 100, oppName: 'Team B', oppTot: 90, mine: k % 4 === 0, opp: k % 4 === 1, play: 'Some play text ' + k })); s.me.act += i * 0.01; return s; };
    await ctx.send(mk(0)); await ctx.sleep(800);
    const bytes = JSON.stringify(mk(1)).length; const c0 = rend(); const N = 150;
    for (let i = 1; i <= N; i++) { ctx.win.webContents.send('data', mk(i)); await ctx.js('1'); }
    ctx.log(`hist=${H} pts feed=500: payload KB ${Math.round(bytes / 1024)}, renderer CPU per snapshot ms ${((rend() - c0) * 1000 / N).toFixed(1)} (includes my own clone cost in main)`);
    if (H === 7200) await ctx.shot('b09b-7200pts', { });
  }
};
