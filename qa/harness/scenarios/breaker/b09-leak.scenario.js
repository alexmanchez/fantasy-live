const { app } = require('electron');
module.exports = async ctx => {
  const files = ctx.snaps(); const snaps = files.map(f => ctx.load(f));
  const rend = () => { const m = app.getAppMetrics().find(x => x.type === 'Tab' || x.type === 'Renderer'); return m ? m.cpu.cumulativeCPUUsage : -1; };
  const stats = async () => JSON.parse(await ctx.js(`JSON.stringify({heapMB:(window.gc&&gc(),+(performance.memory.usedJSHeapSize/1048576).toFixed(2)), nodes:document.querySelectorAll('*').length,
    liveH:Object.values(liveH).reduce((a,x)=>a+x.length,0), remoteH:Object.keys(remoteH).length, seenFeed:seenFeed.size, TKseen:TK.seen.size, TKnew:TK.newIds.size, hoverMem:Object.keys(hoverMem).length, bios:Object.keys(bios).length, driveFetch:Object.keys(driveFetch).length,
    ctip:document.querySelectorAll('.ctip').length, svgs:document.querySelectorAll('svg').length, canvases:document.querySelectorAll('canvas').length, bodyChildren:document.body.children.length, celebs:document.querySelectorAll('.celeb').length, per:Object.fromEntries(['hero','h2h','insights','swings','league','standings','market','props','feed','games','ticker','ticker2','strip','vPlayers','vMarket','vSeason','modal'].map(i=>[i,(document.getElementById(i)||document.body).querySelectorAll('*').length])), tkTrack:document.querySelectorAll('.ttrack > *').length, bodyDirect:[...document.body.children].map(e=>e.tagName+'.'+e.className+'#'+e.id).join(',')})`));
  const N = Number(process.env.BR_N || 700);
  const base = snaps[snaps.length - 1];
  const T0 = Date.now(); let feedN = 0; const histExtra = [];
  const make = i => {
    const s = JSON.parse(JSON.stringify(snaps[i % snaps.length]));
    s.t = Date.now();
    for (const sd of [s.me, s.op]) for (const p of sd.S) if (p.mkt) { p.mkt.mean += Math.sin(i / 7) * 0.4; p.mkt.floor += Math.sin(i / 5) * .2; }
    for (const g of s.games) { if (g.kalshi && g.kalshi.away) { g.kalshi.away.last = Math.round((0.5 + 0.3 * Math.sin(i / 11)) * 100) / 100; if (g.kalshi.home) g.kalshi.home.last = 1 - g.kalshi.away.last; } }
    if (i % 5 === 0) histExtra.push({ t: s.t, wp: 0.5 + 0.4 * Math.sin(i / 50), me: 100 + i / 10, op: 90 + i / 10 });
    s.hist = (s.hist || []).concat(histExtra);
    if (i % 3 === 0) { feedN++; }
    const fk = []; for (let k = Math.min(feedN, 500) - 1; k >= 0; k--) fk.push({ t: T0 + (feedN - 1 - k) * 3000, id: 1000 + (k % 40), n: 'P' + k, pos: 'WR', ab: 'CLE', head: '', d: 0.1 * (k % 9), act: 5 + k % 7, tid: 9, team: 'Team A', tot: 100, oppName: 'Team B', oppTot: 90, mine: k % 4 === 0, opp: k % 4 === 1, play: 'Some play text ' + k }); fk.reverse(); s.feed = fk.concat(s.feed || []);
    return s;
  };
  await ctx.send(make(0)); await ctx.sleep(1500);
  const before = await stats(); const c0 = rend(); const t0 = Date.now();
  ctx.log('before', JSON.stringify(before));
  let bytes = 0; let maxMs = 0;
  for (let i = 1; i <= N; i++) {
    const s = make(i); bytes = JSON.stringify(s).length;
    const a = Date.now(); ctx.win.webContents.send('data', s); await ctx.js('1'); maxMs = Math.max(maxMs, Date.now() - a);
    if (i % 100 === 0) ctx.log(`i=${i}`, JSON.stringify(await stats()), 'payload KB', Math.round(bytes / 1024));
  }
  await ctx.sleep(1500);
  const wall = Date.now() - t0, c1 = rend();
  ctx.log('after', JSON.stringify(await stats()), 'wall s', (wall / 1000).toFixed(1), 'renderer CPU s', (c1 - c0).toFixed(1), 'per snapshot ms', ((c1 - c0) * 1000 / N).toFixed(1), 'max roundtrip ms', maxMs, 'final payload KB', Math.round(bytes/1024), 'hist pts', histExtra.length);
  // idle cost (no snapshots), live game on screen
  const i0 = rend(); await ctx.sleep(5000); ctx.log('idle 5s renderer CPU s', (rend() - i0).toFixed(2));
  // other tabs idle
  for (const t of ['#nMarket', '#nPlayers', '#nSeason']) { await ctx.click(t); await ctx.sleep(500); const j0 = rend(); await ctx.sleep(3000); ctx.log('idle 3s on', t, 'CPU s', (rend() - j0).toFixed(2)); }
  ctx.log('errors', ctx.errors.length, JSON.stringify(ctx.errors.slice(0, 2)));
};
