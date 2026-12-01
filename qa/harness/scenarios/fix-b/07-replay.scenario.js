// Replay: 40 older-format live snapshots (qa/fixtures/live) and every current-format snapshot (qa/fixtures/new), visiting every tab. Zero console errors expected.
const path = require('path'), fs = require('fs');
const { L, ok, done, init, stamp } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  const all = ctx.snaps(), pick = [];
  for (let i = 0; i < 40; i++) pick.push(all[Math.floor(i * (all.length - 1) / 39)]);
  const tabs = ['#nMatch', '#nPlayers', '#nMarket', '#nSeason'];
  let n = 0;
  for (const f of pick) {
    const s = ctx.load(f); s.t = Date.now(); await ctx.send(s); n++;
    if (n % 4 === 1) { for (const t of tabs) { await ctx.click(t); await ctx.sleep(120); } await ctx.click('#nMatch'); }
    await ctx.sleep(60);
  }
  ok(ctx, `replayed ${n} older-format live snapshots`, n === 40 && ctx.errors.length === 0, ctx.errors.slice(0, 3));
  const dir = path.join(path.resolve(__dirname, '..', '..', '..', '..'), 'qa', 'fixtures', 'new');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  let m = 0;
  for (const f of files) {
    const s = ctx.load(path.join(dir, f)); s.t = Date.now(); s.seq = (s.seq || 0) + 100000 + m; await ctx.send(s); m++;
    if (m % 5 === 1) { for (const t of tabs) { await ctx.click(t); await ctx.sleep(120); } await ctx.click('#nMatch'); await ctx.click('#bSet'); await ctx.sleep(200); await ctx.js(`document.getElementById('sCancel')&&document.getElementById('sCancel').click()`); }
    await ctx.sleep(60);
  }
  ok(ctx, `replayed ${m} current-format snapshots from qa/fixtures/new`, m === files.length && ctx.errors.length === 0, ctx.errors.slice(0, 3));
  for (const fx of ['snapshot-live.json', 'snapshot-signedout.json', 'snapshot-needteam.json', 'snapshot-notmember.json', 'snapshot-bye.json', 'snapshot-error.json', 'snapshot-final.json', 'u2-badwidget.json', 'u2-feed.json', 'u2-viewing.json', 'd-four-live.json']) {
    await ctx.send(stamp(L.fixture(ctx, fx))); await ctx.sleep(150);
    for (const t of tabs) { await ctx.click(t); await ctx.sleep(80); } await ctx.click('#nMatch');
  }
  ok(ctx, 'test fixtures in every state', ctx.errors.length === 0, ctx.errors.slice(0, 3));
  done(ctx);
};
