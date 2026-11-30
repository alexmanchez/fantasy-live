// Round 2 Breaker: long-run behaviour. Run with qa/round2/run-breaker-r2.js (precise heap + gc).
//   node_modules/electron/dist/electron.exe qa/round2/run-breaker-r2.js --scenario=qa/harness/scenarios/r2-breaker/h-leak.scenario.js --out=qa/shots/r2-breaker
const { app } = require('electron');
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer } = L;
  await ctx.js("localStorage.setItem('fl.tour','1');localStorage.setItem('fl.celeb','off')"); await ctx.reload();
  const N = Number(process.env.BR2_N || 1600);
  const rend = () => { const m = app.getAppMetrics().find(x => x.type === 'Tab' || x.type === 'Renderer'); return m ? m.cpu.cumulativeCPUUsage : -1; };
  // instrumentation installed after load: unique listeners (target,type,fn,capture) added minus removed since now, outstanding timers, outstanding rAF
  await ctx.js(`(()=>{
    const U={n:0,add:0,rem:0},seen=new WeakMap(),ids=new WeakMap();let fid=0;const fk=f=>{let i=ids.get(f);if(!i){i=++fid;ids.set(f,i)}return i};
    const a=EventTarget.prototype.addEventListener,r=EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener=function(t,f,o){if(f){const c=(typeof o==='boolean'?o:o&&o.capture)?'c':'b',k=t+c+fk(f);let s=seen.get(this);if(!s){s=new Set();seen.set(this,s)}if(!s.has(k)){s.add(k);U.n++;U.add++}}return a.apply(this,arguments)};
    EventTarget.prototype.removeEventListener=function(t,f,o){if(f){const c=(typeof o==='boolean'?o:o&&o.capture)?'c':'b',k=t+c+fk(f);const s=seen.get(this);if(s&&s.delete(k)){U.n--;U.rem++}}return r.apply(this,arguments)};
    const T={to:new Set(),iv:new Set(),raf:new Set(),made:0};
    const st=window.setTimeout,ct=window.clearTimeout,si=window.setInterval,ci=window.clearInterval,ra=window.requestAnimationFrame,ca=window.cancelAnimationFrame;
    window.setTimeout=function(f,ms,...x){T.made++;const id=st(function(){T.to.delete(id);return typeof f==='function'?f.apply(this,arguments):0},ms,...x);T.to.add(id);return id};
    window.clearTimeout=function(id){T.to.delete(id);return ct(id)};
    window.setInterval=function(f,ms,...x){const id=si(f,ms,...x);T.iv.add(id);return id};window.clearInterval=function(id){T.iv.delete(id);return ci(id)};
    window.requestAnimationFrame=function(f){const id=ra(function(t){T.raf.delete(id);return f(t)});T.raf.add(id);return id};window.cancelAnimationFrame=function(id){T.raf.delete(id);return ca(id)};
    window.__U=U;window.__T=T;
  })()`);
  const stats = async () => JSON.parse(await ctx.js(`JSON.stringify({heapMB:(window.gc&&gc(),+(performance.memory.usedJSHeapSize/1048576).toFixed(2)),nodes:document.querySelectorAll('*').length,svg:document.querySelectorAll('svg').length,
    listenersNet:__U.n,listenersAdded:__U.add,listenersRemoved:__U.rem,timeouts:__T.to.size,timeoutsMade:__T.made,intervals:__T.iv.size,raf:__T.raf.size,agoEls:document.querySelectorAll('[data-ago]').length,
    bodyKids:document.body.children.length,celebs:document.querySelectorAll('.celeb,.celeb-toast').length,ctip:document.querySelectorAll('.ctip,.ptip').length,canvases:document.querySelectorAll('canvas').length})`));
  const base = live(); const hist0 = (base.hist || []).slice(-300);
  const T0 = Date.now(); let feedN = 0; const feedAll = []; const histX = [];
  const sceneTabs = ['#nMatch', '#nPlayers', '#nMarket', '#nSeason', '#nMatch'];
  const make = i => {
    const s = clone(base); s.t = Date.now(); s.seq = L.nextSeq();
    for (const [k, sd] of [[0, s.me], [1, s.op]]) sd.act += i * 0.01; s.me.act = Math.round(s.me.act * 100) / 100;
    for (const sd of [s.me, s.op]) for (const p of sd.S) { p.act = Math.round((p.act + (i % 40 === 0 ? 0.4 : 0)) * 100) / 100; if (p.mkt) { p.mkt.mean += Math.sin(i / 7) * 0.4; p.mkt.floor += Math.sin(i / 5) * .2; } }
    for (const g of s.games) { if (g.kalshi && g.kalshi.away && g.kalshi.away.last != null) { g.kalshi.away.last = Math.round((0.5 + 0.3 * Math.sin(i / 11)) * 100) / 100; } if (g.state === 'in') { g.clockSec = (g.clockSec || 900) - 1; g.sit = { ...(g.sit || {}), last: 'Play number ' + i + ' ' + 'x'.repeat(i % 40) }; } }
    if (i % 2 === 0) histX.push({ t: s.t, wp: 0.5 + 0.4 * Math.sin(i / 50), me: 100 + i / 10, op: 90 + i / 10 });
    const h = hist0.concat(histX).slice(-600); s.hist = h;
    if (i % 3 === 0) { feedN++; feedAll.unshift({ t: Date.now() + i, id: 1000 + (feedN % 40), n: 'P' + feedN, pos: 'WR', ab: 'CLE', head: '', d: 0.1 * (feedN % 9) + 0.2, act: 5 + feedN % 7, tid: 9, team: 'Team A', tot: 100, oppName: 'Team B', oppTot: 90, mine: feedN % 2 === 0, opp: feedN % 2 === 1, play: 'Play text ' + feedN }); if (feedAll.length > 500) feedAll.length = 500; }
    s.feed = feedAll.slice(); return s;
  };
  await ctx.send(make(0)); await ctx.sleep(1500);
  const before = await stats(); const c0 = rend(); const t0 = Date.now();
  ctx.log('BEFORE', JSON.stringify(before));
  let bytes = 0, maxMs = 0, sumMs = 0; const lat = [];
  for (let i = 1; i <= N; i++) {
    const s = make(i); if (i % 100 === 0) bytes = JSON.stringify(s).length;
    if (i % 150 === 0) { await ctx.click(sceneTabs[(i / 150) % sceneTabs.length | 0]); }
    const a = Date.now(); ctx.win.webContents.send('data', s); await ctx.js('1'); const dt = Date.now() - a; maxMs = Math.max(maxMs, dt); sumMs += dt; lat.push(dt);
    if (i % 400 === 0) ctx.log(`i=${i}`, JSON.stringify(await stats()), 'payload KB', Math.round(bytes / 1024), 'avg ms', (sumMs / i).toFixed(1));
  }
  await ctx.click('#nMatch'); await ctx.sleep(1500);
  const wall = Date.now() - t0, c1 = rend();
  const after = await stats();
  lat.sort((a, b) => a - b);
  ctx.log('AFTER', JSON.stringify(after));
  ctx.log(`wall ${(wall / 1000).toFixed(1)} s, renderer CPU ${(c1 - c0).toFixed(1)} s, per snapshot ${((c1 - c0) * 1000 / N).toFixed(1)} ms, roundtrip p50 ${lat[lat.length >> 1]} p95 ${lat[Math.floor(lat.length * .95)]} max ${maxMs}, payload ${Math.round(bytes / 1024)} KB, errors ${ctx.errors.length}`);
  // first 100 vs last 100 roundtrip (render time drift)
  const first = lat.length; ctx.log('delta heap MB', (after.heapMB - before.heapMB).toFixed(2), 'delta nodes', after.nodes - before.nodes, 'delta listeners', after.listenersNet - before.listenersNet, 'delta timeouts', after.timeouts - before.timeouts, 'raf', after.raf - before.raf, 'intervals', after.intervals - before.intervals);
  // idle: no snapshots for 60 s: the once-a-second timers
  const i0 = rend(), s0 = await stats(); await ctx.sleep(60000); const s1 = await stats();
  ctx.log('IDLE 60 s: CPU', (rend() - i0).toFixed(2), 's', 'heap', s0.heapMB, '->', s1.heapMB, 'timeouts', s0.timeouts, '->', s1.timeouts, 'intervals', s1.intervals, 'listeners', s0.listenersNet, '->', s1.listenersNet, 'raf', s0.raf, '->', s1.raf, 'nodes', s0.nodes, '->', s1.nodes);
  // 40 touchdown celebrations (mode all) then settle
  await ctx.js("localStorage.setItem('fl.celeb','all')"); await ctx.reload();
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.send(make(N + 1)); await ctx.sleep(500);
  const mk = (i) => ({ t: Date.now() + i, id: 800000 + i, n: 'TD Player ' + i, pos: 'WR', ab: 'DAL', d: 6.2, act: 6.2, tid: 1, team: 'T', tot: 10, oppTot: 9, oppName: 'O', mine: true, opp: false, td: true, play: 'TD Player ' + i + ' 20 yd TD' });
  for (let i = 0; i < 40; i++) { const s = make(N + 2 + i); s.feed = [mk(i), ...s.feed]; ctx.win.webContents.send('data', s); await ctx.sleep(100); }
  ctx.log('40 TD plays queued: celebrations on screen', await ctx.count('.celeb,.celeb-toast'), 'bodyKids', await ctx.js('document.body.children.length'));
  await ctx.sleep(30000); ctx.log('30 s later: celebrations', await ctx.count('.celeb,.celeb-toast'), 'bodyKids', await ctx.js('document.body.children.length'), 'errors', ctx.errors.length);
};
