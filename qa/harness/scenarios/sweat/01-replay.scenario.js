// Replay all captured live snapshots at ~200 ms; check DOM patched vs rebuilt, render cost, state survival
const { clone } = require('./_lib');
module.exports = async ctx => {
  const files = ctx.snaps(); ctx.log('snaps', files.length);
  const first = ctx.load(files[0]); first.t = Date.now();
  await ctx.send(first); await ctx.sleep(1500);
  // instrument: time render(), count node adds/removes
  await ctx.js(`(()=>{ window.__rt=[]; const r=window.render; window.render=function(){const t=performance.now(); r.apply(this,arguments); window.__rt.push(performance.now()-t);};
    window.__mut={add:0,rem:0,byTag:{}}; new MutationObserver(ms=>{for(const m of ms){window.__mut.add+=m.addedNodes.length; window.__mut.rem+=m.removedNodes.length; for(const n of m.addedNodes){const k=(n.nodeName||'')+'.'+(n.className&&n.className.baseVal===undefined?n.className:''); window.__mut.byTag[k]=(window.__mut.byTag[k]||0)+1;}}}).observe(document.body,{childList:true,subtree:true});
  })()`);
  // tag
  await ctx.js(`(()=>{ let n=0; for(const sel of ['#hero','#h2h','#feed','#games .gc','#games canvas','#market','#props','#ticker .tk','#strip .sm3','#ticker2 .tci','.pc','.gcast','.fi']){ document.querySelectorAll(sel).forEach((e,i)=>{e.__tag=sel+'#'+i;n++;}); } window.__tagN=n; })()`);
  // user state
  await ctx.js(`window.scrollTo(0,300); document.querySelector('#feed .feed') && (document.querySelector('#feed .feed').scrollTop=0)`);
  const state0 = await ctx.js(`({sy:scrollY, tab:[...document.querySelectorAll('#market .seg.on')].map(e=>e.textContent), theme:document.documentElement.dataset.theme})`);
  ctx.log('state0', JSON.stringify(state0));
  await ctx.click('#thFlip');
  const times = [];
  for (let i = 1; i < files.length; i++) {
    const s = ctx.load(files[i]); s.t = Date.now();
    await ctx.js(`window.__mut.add=0;window.__mut.rem=0;window.__mut.byTag={}`);
    const t0 = Date.now(); await ctx.send(s); // send waits 150ms
    const m = await ctx.js(`({add:__mut.add,rem:__mut.rem,top:Object.entries(__mut.byTag).sort((a,b)=>b[1]-a[1]).slice(0,4)})`);
    times.push(m);
    await ctx.sleep(50);
  }
  const lost = await ctx.js(`(()=>{const o={}; for(const sel of ['#hero','#h2h','#feed','#games .gc','#games canvas','#market','#props','#ticker .tk','#strip .sm3','.pc','.gcast','.fi']){ const els=[...document.querySelectorAll(sel)]; const tagged=els.filter(e=>e.__tag); o[sel]={now:els.length,survived:tagged.length}; } return o;})()`);
  ctx.log('survival', JSON.stringify(lost));
  const rt = await ctx.js(`({n:__rt.length, max:Math.max(...__rt), avg:__rt.reduce((a,b)=>a+b,0)/__rt.length, over50:__rt.filter(x=>x>50).length})`);
  ctx.log('render ms', JSON.stringify(rt));
  ctx.log('mutations per snapshot (first 15)', JSON.stringify(times.slice(0, 15)));
  ctx.log('total add/rem', times.reduce((a, m) => a + m.add, 0), times.reduce((a, m) => a + m.rem, 0), 'of', times.length, 'snapshots');
  const st = await ctx.js(`({sy:scrollY, theme:document.documentElement.dataset.theme})`);
  ctx.log('state after', JSON.stringify(st));
  ctx.log('shot', await ctx.shot('01-after-replay'));
};
