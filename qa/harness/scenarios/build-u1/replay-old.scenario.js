// Old-format compatibility: replay 30 older snapshots (no p/src/chg fields) plus the new-contract pregame snapshot across all tabs.
module.exports = async ctx => {
  const files = ctx.snaps().filter((_, i) => i % 5 === 0).slice(0, 30);
  const n0 = ctx.errors.length; let i = 0;
  for (const f of files) {
    const s = ctx.load(f); s.t = Date.now(); await ctx.send(s); await ctx.sleep(120);
    if (i % 6 === 0) for (const v of ['#nPlayers', '#nMarket', '#nMatch']) { await ctx.click(v); await ctx.sleep(150); }
    if (i === 3) { await ctx.click('#nPlayers'); await ctx.click('.pcard'); await ctx.sleep(300); await ctx.js("document.querySelector('[data-tk]')&&document.querySelector('[data-tk]').click()"); await ctx.sleep(300); await ctx.js("document.getElementById('mClose')&&document.getElementById('mClose').click()"); await ctx.click('#nMatch'); }
    i++;
  }
  const np = ctx.load('qa/fixtures/new/snap-pregame-new-contract.json'); np.t = Date.now(); await ctx.send(np); await ctx.sleep(300);
  for (const v of ['#nPlayers', '#nMarket', '#nMatch']) { await ctx.click(v); await ctx.sleep(200); }
  ctx.log(`replayed ${files.length} old snapshots + 1 new-contract snapshot; console errors: ${ctx.errors.length - n0}`);
};
