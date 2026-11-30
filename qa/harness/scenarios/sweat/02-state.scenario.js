// State survival during live updates: scroll, hover, selected tab, drive, bench, feed mode, theme; node identity
const { live4 } = require('./_lib');
module.exports = async ctx => {
  const files = ctx.snaps();
  const s0 = ctx.load(files[0]); live4(s0); s0.t = Date.now();
  await ctx.send(s0); await ctx.sleep(1200);
  await ctx.click('#thFlip');                       // light
  await ctx.click('#tBench');                       // show bench
  await ctx.click('.fm[data-f="league"]');          // feed league
  // select the 3rd market tab and a drive
  const tabs = await ctx.js(`[...document.querySelectorAll('#market .tabs .seg')].map(b=>b.textContent.trim())`);
  ctx.log('market tabs', JSON.stringify(tabs));
  await ctx.js(`document.querySelectorAll('#market .tabs .seg')[2].click()`); await ctx.sleep(200);
  await ctx.js(`document.querySelectorAll('#market .drow')[3].click()`); await ctx.sleep(300);
  await ctx.js(`document.querySelector('#market .dlist').scrollTop=60; document.querySelector('#feed .feed').scrollTop=0; window.scrollTo(0,420)`);
  // tag nodes
  await ctx.js(`(()=>{const T={drow:'#market .drow',prow:'#market .prow',tab:'#market .tabs .seg',h2hrow:'#h2h tbody tr',gc:'#games .gc',canvas:'canvas.gcfx',fi:'#feed .fi',tci:'#ticker2 .tci',svgwp:'#wpsvg svg',cv:'#cv svg',img:'#hero img',bench:'#tBench',strip:'#strip .sm3',ptxt:'#h2h .pc2'}; window.__T=T; for(const k in T) document.querySelectorAll(T[k]).forEach((e,i)=>e.__t=1);})()`);
  const st0 = await ctx.js(`({selGame,drive:JSON.stringify(gcDrive),showBench,feedMode,theme:document.documentElement.dataset.theme,dl:document.querySelector('#market .dlist').scrollTop,sy:scrollY,tab:document.querySelector('#market .tabs .seg.on').textContent.trim()})`);
  ctx.log('before', JSON.stringify(st0));
  // hover on WP chart and keep mouse there
  const box = await ctx.js(`(()=>{const r=document.querySelector('#wpsvg svg')?.getBoundingClientRect(); return r?{x:r.x+r.width*0.5,y:r.y+60,vis:r.y>0&&r.y<innerHeight}:null})()`);
  ctx.log('wp box', JSON.stringify(box));
  await ctx.js(`document.querySelector('#hero').scrollIntoView()`); await ctx.sleep(200);
  const box2 = await ctx.js(`(()=>{const r=document.querySelector('#wpsvg svg').getBoundingClientRect(); return {x:Math.round(r.x+r.width*0.5),y:Math.round(r.y+60)}})()`);
  await ctx.js('document.querySelector("#wpsvg svg").dispatchEvent(new MouseEvent("mousemove",{clientX:'+box2.x+',clientY:'+box2.y+',bubbles:true}))'); await ctx.sleep(300);
  const tip0 = await ctx.js(`(()=>{const t=document.querySelector('#wpsvg .ctip'); return t?{disp:t.style.display,txt:t.innerText.slice(0,60)}:null})()`);
  ctx.log('tip before', JSON.stringify(tip0));
  const tipLog = [];
  for (let i = 1; i < 25; i++) {
    const s = ctx.load(files[i]); live4(s); s.t = Date.now();
    await ctx.send(s); await ctx.sleep(80);
    tipLog.push(await ctx.js(`(()=>{const t=document.querySelector('#wpsvg .ctip'); return t?t.style.display+'|'+t.innerText.split(String.fromCharCode(10)).join(' ').slice(0,40):'none'})()`));
  }
  ctx.log('tip over replay (distinct)', JSON.stringify([...new Set(tipLog)].slice(0, 8)), 'hidden count', tipLog.filter(x => x.startsWith('none|')).length);
  const st1 = await ctx.js(`({selGame,drive:JSON.stringify(gcDrive),showBench,feedMode,theme:document.documentElement.dataset.theme,dl:document.querySelector('#market .dlist').scrollTop,sy:scrollY,tab:document.querySelector('#market .tabs .seg.on').textContent.trim(), benchTxt:document.querySelector('#tBench').textContent})`);
  ctx.log('after', JSON.stringify(st1));
  const surv = await ctx.js(`(()=>{const o={}; for(const k in __T){const els=[...document.querySelectorAll(__T[k])]; o[k]=els.length+'/'+els.filter(e=>e.__t).length;} return o;})()`);
  ctx.log('node survival (now/survived)', JSON.stringify(surv));
  ctx.log('shot', await ctx.shot('02-state'));
};
