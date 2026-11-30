// Screenshots of every screen the design pass touches, in both themes, at 1280x720, 1500x940 and 1920x1080.
// Run: node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/build-d/capture.scenario.js --out=qa/shots/build-d [--only=1280x720]
const L = require('./lib.js');
const SIZES = [[1280, 720], [1500, 940], [1920, 1080]];
module.exports = async ctx => {
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
  await ctx.js("localStorage.setItem('fl.tour','1')");
  await ctx.reload();
  const verify = [];
  for (const [w, h] of SIZES) {
    if (only && only !== `${w}x${h}`) continue;
    await ctx.resize(w, h);
    for (const th of ['dark', 'light']) {
      const tag = `${w}-${th}`;
      const shot = async (name, o) => { await ctx.sleep(1100); const f = await ctx.shot(`${tag}-${name}`, o); const t = await L.theme(ctx); verify.push(`${f} theme=${t} viewport=${await ctx.js('innerWidth+"x"+innerHeight')}`); if (t !== th) throw new Error('theme mismatch ' + f); };
      await L.setTheme(ctx, th);
      await ctx.js("localStorage.removeItem('fl.multi'); window.scrollTo(0,0)");
      // Matchup, one live game
      await ctx.send(L.live1(ctx)); await ctx.sleep(1500); await ctx.js('window.scrollTo(0,0)');
      await shot('01-matchup-live1');
      await shot('02-matchup-live1-full', { full: true });
      // four live games, compact density
      await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await L.setTheme(ctx, th);
      await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1500);
      await shot('03-matchup-live4-compact');
      await ctx.js("localStorage.setItem('fl.multi','0')"); await ctx.reload(); await L.setTheme(ctx, th);
      await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1500);
      await shot('04-matchup-live4-full-cards', { full: true });
      // all final
      await ctx.send(L.allFinal(ctx)); await ctx.sleep(1200);
      await shot('05-matchup-allfinal');
      await shot('06-matchup-allfinal-full', { full: true });
      // other tabs on the live snapshot
      await ctx.send(L.live1(ctx)); await ctx.sleep(1200);
      await ctx.click('#nPlayers'); await ctx.sleep(600); await shot('07-players');
      await ctx.click('.pcard'); await ctx.sleep(1500); await shot('08-player-page');
      await ctx.click('#nMarket'); await ctx.sleep(1000); await shot('09-projections');
      await ctx.click('#nSeason'); await ctx.sleep(1000); await shot('10-season');
      await ctx.click('#nMatch'); await ctx.sleep(500);
      await ctx.click('#bSet'); await ctx.sleep(600); await shot('11-settings'); await ctx.js("document.getElementById('sCancel').click()"); await ctx.sleep(300);
      const tk = await ctx.js("(() => { const e = document.querySelector('.prop[data-tk]'); return e ? e.dataset.tk : null; })()");
      if (tk) { await ctx.click('.prop[data-tk]'); await ctx.sleep(1200); await shot('12-chart-modal'); await ctx.js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"); await ctx.sleep(300); }
      // viewing another matchup
      const s = L.live1(ctx); s.focusId = s.op.id; await ctx.send(s); await ctx.sleep(1200); await shot('15-viewing-other');
      // signed out and team picker
      await ctx.send(L.fixture(ctx, 'snapshot-signedout.json')); await ctx.sleep(1000); await shot('13-signed-out');
      await ctx.send(L.fixture(ctx, 'snapshot-needteam.json')); await ctx.sleep(1000); await shot('14-team-picker');
      // first-run tour
      await ctx.js("localStorage.removeItem('fl.tour')"); await ctx.reload(); await L.setTheme(ctx, th);
      await ctx.send(L.live1(ctx)); await ctx.sleep(1200); await shot('16-tour');
      await ctx.js("localStorage.setItem('fl.tour','1')");
    }
  }
  ctx.log(verify.join('\n'));
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
