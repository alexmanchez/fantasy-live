// Round 3 verifier: 30 older-format live snapshots and all current-format snapshots, EVERY snapshot visited on EVERY tab (plus a player page and Settings).
const path = require('path'), fs = require('fs');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await ctx.sleep(300); await ctx.resize(1500, 940);
  const tabs = ['#nMatch', '#nPlayers', '#nMarket', '#nSeason'];
  const all = ctx.snaps(), pick = []; for (let i = 0; i < 30; i++) pick.push(all[Math.floor(i * (all.length - 1) / 29)]);
  let n = 0, seq = 0;
  const visit = async (s, deep) => {
    for (const t of tabs) { await ctx.click(t); await ctx.sleep(70);
      if (deep && t === '#nPlayers') { await ctx.js(`(document.querySelector('.pcard')||{click(){}}).click()`); await ctx.sleep(120); await ctx.js(`(document.querySelector('#nPlayers')||{click(){}}).click()`); } }
    await ctx.click('#nMatch');
  };
  for (const f of pick) { const s = ctx.load(f); s.t = Date.now(); await ctx.send(s); n++; await visit(s, n % 6 === 1); await ctx.sleep(40); }
  ctx.log(`replayed ${n} older-format live snapshots on every tab: consoleErrors=${ctx.errors.length}`);
  const e1 = ctx.errors.length;
  const dir = path.resolve(__dirname, '..', '..', '..', 'fixtures', 'new'); const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort(); let m = 0;
  for (const f of files) { const s = ctx.load(path.join(dir, f)); s.t = Date.now(); s.seq = 600000 + (++seq); await ctx.send(s); m++; await visit(s, m % 6 === 1);
    if (m % 8 === 1) { await ctx.click('#bSet'); await ctx.sleep(150); await ctx.js(`document.getElementById('sCancel')&&document.getElementById('sCancel').click()`); } await ctx.sleep(40); }
  ctx.log(`replayed ${m} of ${files.length} current-format snapshots (qa/fixtures/new) on every tab: consoleErrors=${ctx.errors.length - e1}`);
  ctx.log(`RESULT total console errors=${ctx.errors.length}`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5)));
};
