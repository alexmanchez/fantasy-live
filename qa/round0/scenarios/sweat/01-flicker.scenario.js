// SW: replay a live-game sequence at ~200 ms/snapshot; check DOM is patched (tagged nodes survive), scroll/hover/selection state survives
const L = require('./lib');
module.exports = async ctx => {
  const real = ctx.snaps().map(f => ctx.load(f));
  const base = L.clone(real[real.length - 1]);
  // make it a real live game with a few other live games so market tabs exist
  const mk = (i, over = {}) => {
    const s = L.clone(base); s.t = Date.now();
    const g = L.goLive(s, s.games[0].id, { clock: `${8 - Math.floor(i / 5)}:${String(59 - (i * 7) % 60).padStart(2, '0')}`, clockSec: 520 - i * 7, last: `Play number ${i} by somebody for ${i % 9} yards.` });
    g.klive.pos = 70 + (i % 20); g.klive.upd = Date.now();
    g.away.score = 13 + Math.floor(i / 12); g.home.score = 17 + Math.floor(i / 20); g.klive.away = g.away.score; g.klive.home = g.home.score;
    g.kalshi.away.last = +(0.15 + 0.003 * i).toFixed(3); g.kalshi.home.last = +(0.86 - 0.003 * i).toFixed(3);
    g.drive = L.mkDrive(g, { nplays: 3 + (i % 8), poss: i % 2 ? 'home' : 'away' });
    if (i % 4 === 0) s.me.S.filter(x => x.g.state === 'LIVE' || true).slice(0, 2).forEach(x => { x.act += 0.4; }), (s.me.act += 0.4);
    s.feed = (s.feed || []).slice();
    for (let k = 0; k <= Math.floor(i / 5); k++) s.feed.unshift(L.feedItem(s, k % 2 ? 'op' : 'me', { d: 0.4 + k, t: Date.now() - (Math.floor(i / 5) - k) * 1000, play: 'play ' + k, player: s.me.S[k % s.me.S.length] }));
    return Object.assign(s, over);
  };
  await ctx.send(mk(0)); await ctx.sleep(600);
  // state to preserve
  await ctx.js(`document.querySelector('.fm[data-f=league]').click()`);
  await ctx.js(`document.getElementById('tBench') && document.getElementById('tBench').click()`);
  await ctx.sleep(150);
  const H = await ctx.js(`document.documentElement.scrollHeight`);
  ctx.log('page scrollHeight', H);
  await ctx.js(`window.scrollTo(0, 300)`);
  // select a drive in the drive list (old drive) and the 'Scoring' filter
  await ctx.js(`(()=>{const d=document.querySelector('.drow'); if(d) d.click();})()`); await ctx.sleep(300);
  await ctx.js(`(()=>{const d=document.querySelector('[data-gcf=score]'); if(d) d.click();})()`); await ctx.sleep(200);
  // hover chart (market) : dispatch mousemove
  await ctx.js(`(()=>{const svg=document.querySelector('#cv svg'); if(!svg) return; const r=svg.getBoundingClientRect(); svg.dispatchEvent(new MouseEvent('mousemove',{clientX:r.left+r.width*0.5,clientY:r.top+60,bubbles:true}));})()`);
  // hover a field play to show tooltip
  const before = await ctx.js(`({tab:(document.querySelector('#market .tabs .seg.on')||{}).textContent, bench:(document.getElementById('tBench')||{}).textContent, feedOn:(document.querySelector('.fm.on')||{}).textContent, tip:(document.querySelector('.ctip')||{}).style&&document.querySelector('.ctip').style.display, scroll:window.scrollY, viewing:!!document.querySelector('.viewing'), filter:(document.querySelector('.dtabs .seg.on')||{}).textContent})`);
  ctx.log('before', JSON.stringify(before));
  // tag nodes + instrument
  await ctx.js(`(()=>{
    let n=0; document.querySelectorAll('body *').forEach(e=>{e.__t=1;n++});
    window.__M={added:{},removed:{},anim:{}};
    const who=e=>{let p=e; while(p&&p!==document.body){ if(p.id) return p.id; p=p.parentElement;} return 'body'};
    window.__obs=new MutationObserver(ms=>{for(const m of ms){ for(const a of m.addedNodes) if(a.nodeType===1){ const w=who(m.target); window.__M.added[w]=(window.__M.added[w]||0)+1+a.querySelectorAll('*').length; } for(const r of m.removedNodes) if(r.nodeType===1){ const w=who(m.target); window.__M.removed[w]=(window.__M.removed[w]||0)+1+r.querySelectorAll('*').length; } }});
    window.__obs.observe(document.body,{childList:true,subtree:true});
    document.addEventListener('animationstart',e=>{const k=(e.animationName)+'@'+(who(e.target)); window.__M.anim[k]=(window.__M.anim[k]||0)+1;},true);
    window.__keep={hero:document.querySelector('#hero h1'), card:document.querySelector('#games .gc'), field:document.querySelector('#games .gc svg.field'), h2h:document.querySelector('#h2h tbody tr'), tab:document.querySelector('#market .tabs .seg'), mchart:document.querySelector('#cv svg'), fi:document.querySelector('#feed .fi'), gc:document.querySelector('#market .gcast'), tbody:document.querySelector('#h2h table')};
    return n; })()`);
  const N = 40; const t0 = Date.now(); const lat = [];
  for (let i = 1; i <= N; i++) { const s = mk(i); const a = Date.now(); await ctx.js(`window.__t0=performance.now()`); ctx.win.webContents.send('data', s); await ctx.sleep(200); lat.push(Date.now() - a); }
  ctx.log('replay ms', Date.now() - t0);
  const after = await ctx.js(`({tab:(document.querySelector('#market .tabs .seg.on')||{}).textContent, bench:(document.getElementById('tBench')||{}).textContent, feedOn:(document.querySelector('.fm.on')||{}).textContent, tip:(document.querySelector('.ctip')||{}).style&&document.querySelector('.ctip').style.display, scroll:window.scrollY, viewing:!!document.querySelector('.viewing'), filter:(document.querySelector('.dtabs .seg.on')||{}).textContent,
    survive:Object.fromEntries(Object.entries(window.__keep).map(([k,e])=>[k, !!e && document.body.contains(e)])), M:window.__M})`);
  ctx.log('after', JSON.stringify(after, null, 1));
  // fraction of nodes that are new after replay
  ctx.log('untagged nodes now', await ctx.js(`[...document.querySelectorAll('body *')].filter(e=>!e.__t).length+' / '+document.querySelectorAll('body *').length`));
  ctx.log('shot', await ctx.shot('01-flicker-end'));
  // per-render cost: time render() with a snapshot
  const cost = await ctx.js(`(()=>{ const t=performance.now(); for(let i=0;i<20;i++){ render(); } return (performance.now()-t)/20 })()`).catch(e => 'n/a ' + e);
  ctx.log('render() avg ms (same S, 20x)', cost);
  const kb = JSON.stringify(mk(3)).length / 1024; ctx.log('snapshot KB', kb.toFixed(0));
  const st = await ctx.js(`(()=>{ const s=S; const t=performance.now(); for(let i=0;i<20;i++) JSON.stringify({...s,t:0}); return (performance.now()-t)/20 })()`).catch(e => 'n/a ' + e);
  ctx.log('JSON.stringify(snapshot) avg ms', st);
};
