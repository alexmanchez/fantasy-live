// Replays 40 consecutive real live snapshots through the renderer, rotating through the tabs, and reports console errors.
//   node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/build-g/replay40.scenario.js --out=qa/shots/build-g/replay
module.exports = async ctx => {
  const files = ctx.snaps().slice(30, 70);
  const tabs = ['#nMatch', '#nPlayers', '#nMarket', '#nSeason'];
  let i = 0;
  for (const f of files) {
    await ctx.send(ctx.load(f));
    if (i % 5 === 0) await ctx.click(tabs[(i / 5) % tabs.length]);
    i++;
  }
  await ctx.click('#nMatch'); await ctx.sleep(400);
  ctx.log('replayed', files.length, 'snapshots; hero text length', (await ctx.text('#hero')).length, '; games cards', await ctx.count('#games .gwrap'));
  ctx.log('renderer errors:', ctx.errors.length);
};
