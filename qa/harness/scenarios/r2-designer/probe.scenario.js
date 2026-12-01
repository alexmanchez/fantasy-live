// Round 2 probes: compact density, viewing another matchup, long team names in the strip, section-nav behaviour,
// reduced motion (OS emulation through CDP + the manual toggle), copy dump of the new labels.
const L = require('./lib.js');
module.exports = async ctx => {
  const th = process.env.TH || 'dark';
  await ctx.resize(1500, 940); await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await L.setTheme(ctx, th);
  // ---------- compact
  await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await L.setTheme(ctx, th);
  await ctx.send(L.four(ctx)); await ctx.sleep(2500);
  ctx.log('COMPACT before click', JSON.stringify(await ctx.js(`({bodyMulti:document.body.classList.contains('multi'), btn:!!document.getElementById('gMulti'), pressed:(document.getElementById('gMulti')||{}).getAttribute&&document.getElementById('gMulti').getAttribute('aria-pressed'), cards:document.querySelectorAll('#games .gwrap').length, gcount:document.getElementById('gcount').innerText, gamesH:Math.round(document.getElementById('games').getBoundingClientRect().height), cardH:[...document.querySelectorAll('#games .gwrap')].slice(0,5).map(e=>Math.round(e.getBoundingClientRect().height)+'x'+Math.round(e.getBoundingClientRect().width))})`)));
  await ctx.click('#gMulti'); await ctx.sleep(900);
  ctx.log('COMPACT after click', JSON.stringify(await ctx.js(`({bodyMulti:document.body.classList.contains('multi'), pressed:document.getElementById('gMulti').getAttribute('aria-pressed'), gamesH:Math.round(document.getElementById('games').getBoundingClientRect().height), cardH:[...document.querySelectorAll('#games .gwrap')].slice(0,5).map(e=>Math.round(e.getBoundingClientRect().height)+'x'+Math.round(e.getBoundingClientRect().width)), gridCols:getComputedStyle(document.getElementById('games')).gridTemplateColumns})`)));
  await ctx.js('window.scrollTo(0,0)'); await ctx.sleep(500); ctx.log(await ctx.shot(`1500-${th}-20-compact-on`));
  await ctx.click('#gMulti'); await ctx.sleep(600);
  ctx.log('COMPACT toggled off', await ctx.js(`document.body.classList.contains('multi')`));
  // ---------- viewing another matchup (real other matchup)
  await ctx.js("localStorage.setItem('fl.multi','0')"); await ctx.reload(); await L.setTheme(ctx, th);
  let s = L.live1(ctx); const other = s.league.find(m => m.h.id !== s.myId && m.a.id !== s.myId); s.focusId = other.h.id; await ctx.send(s); await ctx.sleep(2500);
  ctx.log('VIEWING', JSON.stringify(await ctx.js(`({vbar:document.getElementById('viewing').innerText, hero:document.getElementById('hero').innerText.replace(/\\n/g,' | ').slice(0,400), gTitle:document.getElementById('gTitle').innerText, chip:document.getElementById('youChip').innerText, crumb:document.getElementById('crumb').innerText, current:[...document.querySelectorAll('#strip .mc[aria-current]')].map(c=>c.getAttribute('aria-label').slice(0,60)), vbarRole:document.getElementById('viewing').firstChild&&document.getElementById('viewing').firstChild.getAttribute&&document.getElementById('viewing').firstChild.getAttribute('role')})`)));
  ctx.log(await ctx.shot(`1500-${th}-21-viewing-other`));
  // ---------- long names in strip
  s = L.live1(ctx); const long = 'The Extraordinarily Long Team Name Of Doom 2026';
  for (const m of s.league.slice(0, 3)) { m.h.name = long + ' ' + m.h.id; m.a.name = 'Short'; }
  s.league[0].a.name = 'Another ridiculously verbose franchise title here';
  await ctx.send(s); await ctx.sleep(2000);
  ctx.log('LONGNAMES strip', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#strip .mc')].slice(0,4).map(c=>({w:Math.round(c.getBoundingClientRect().width), txt:c.innerText.replace(/\\n/g,' | '), clipped:[...c.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className+':'+e.scrollWidth+'>'+e.clientWidth).slice(0,4), title:c.title.slice(0,70), aria:c.getAttribute('aria-label').slice(0,120)}))`)));
  ctx.log('LONGNAMES hero', JSON.stringify(await ctx.js(`document.getElementById('hero').innerText.replace(/\\n/g,' | ').slice(0,200)`)));
  await ctx.js('window.scrollTo(0,0)'); ctx.log(await ctx.shot(`1500-${th}-22-longnames`));
  // ---------- section nav behaviour
  await ctx.send(L.live1(ctx)); await ctx.sleep(2000);
  const nav = [];
  for (const name of ['Game', 'Markets', 'Props', 'League', 'Lineups']) {
    await ctx.js(`[...document.querySelectorAll('#secnav button')].find(b=>b.textContent.trim()==='${name}').click()`); await ctx.sleep(1500);
    nav.push(name + ' ' + JSON.stringify(await ctx.js(`(()=>{const on=[...document.querySelectorAll('#secnav button')].filter(b=>b.getAttribute('aria-current')==='true').map(b=>b.textContent.trim());const hh=Math.round(document.querySelector('.top').getBoundingClientRect().height);const nv=document.getElementById('secnav').getBoundingClientRect();return {scrollY:Math.round(scrollY),active:on.join(),secnavTop:Math.round(nv.top),secnavBottom:Math.round(nv.bottom),headerH:hh}})()`)));
  }
  ctx.log('SECNAV clicks\n' + nav.join('\n'));
  // does secnav cover the heading of the target?  measure target card top vs secnav bottom after click
  for (const [name, sel] of [['Game', '#gcSec, .gtabs, .bigfield'], ['Markets', '#market'], ['Props', '#props'], ['League', '#league']]) {
    await ctx.js(`[...document.querySelectorAll('#secnav button')].find(b=>b.textContent.trim()==='${name}').click()`); await ctx.sleep(1400);
    ctx.log('target after ' + name, JSON.stringify(await ctx.js(`(()=>{const e=document.querySelector('${sel}');const r=e.getBoundingClientRect();const nv=document.getElementById('secnav').getBoundingClientRect();return {targetTop:Math.round(r.top),secnavBottom:Math.round(nv.bottom),hidden:r.top<nv.bottom-1}})()`)));
  }
  await ctx.js('window.scrollTo(0,0)');
  // ---------- copy dump of the new labels
  ctx.log('COPY hero', await ctx.text('#hero'));
  ctx.log('COPY market', (await ctx.text('#market')).slice(0, 900));
  ctx.log('COPY props', (await ctx.text('#props')).slice(0, 900));
  ctx.log('COPY insights', (await ctx.text('#insights')).slice(0, 400));
  ctx.log('COPY swings', (await ctx.text('#swings')).slice(0, 400));
  ctx.log('COPY side', (await ctx.text('#c-side')).slice(0, 600));
  ctx.log('TITLE attrs sample', JSON.stringify(await ctx.js(`[...new Set([...document.querySelectorAll('[title]')].map(e=>e.title.slice(0,110)))].slice(0,40)`)));
  // ---------- reduced motion via OS emulation (CDP)
  const dbg = ctx.win.webContents.debugger; try { dbg.attach('1.3'); } catch (e) { ctx.log('debugger attach failed', String(e)); }
  const motion = `(()=>{ const out={dataMotion:document.documentElement.dataset.motion||null, mq:matchMedia('(prefers-reduced-motion: reduce)').matches}; const anim=[...document.querySelectorAll('body *')].filter(e=>{const c=getComputedStyle(e);return c.animationName!=='none'&&parseFloat(c.animationDuration)>0.05}).map(e=>(e.className.baseVal??e.className).toString().split(' ')[0]+':'+getComputedStyle(e).animationName+':'+getComputedStyle(e).animationDuration+':'+getComputedStyle(e).animationIterationCount); out.animating=[...new Set(anim)].slice(0,25); out.animCount=anim.length; const tk=document.querySelector('#ticker2 *'); out.tickerAnim=tk?getComputedStyle(tk).animationName:null; out.tickerScrollable=(document.getElementById('ticker2').style.cssText||'').slice(0,80); return out;})()`;
  ctx.log('MOTION default', JSON.stringify(await ctx.js(motion)));
  try { await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await ctx.sleep(600); ctx.log('MOTION os-reduce', JSON.stringify(await ctx.js(motion))); } catch (e) { ctx.log('emulate failed', String(e)); }
  try { await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await ctx.sleep(600); ctx.log('MOTION os-reset', JSON.stringify(await ctx.js(motion))); } catch (e) {}
  await ctx.js("localStorage.setItem('fl.motion','reduce')"); await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(2500);
  ctx.log('MOTION manual', JSON.stringify(await ctx.js(motion)));
  // celebration under reduced motion
  await ctx.click('#bSet'); await ctx.sleep(500); await ctx.click('#sCel'); await ctx.sleep(1500);
  ctx.log('CELEB reduced', JSON.stringify(await ctx.js(`({celebEls:[...document.querySelectorAll('[class*=cel], .cel')].map(e=>e.className.toString().slice(0,30)).slice(0,6), confetti:document.querySelectorAll('[class*=conf]').length, role:(document.querySelector('.cel')||{}).getAttribute&&document.querySelector('.cel').getAttribute('role'), text:(document.querySelector('.cel')||{innerText:''}).innerText.slice(0,120)})`)));
  ctx.log(await ctx.shot(`1500-${th}-23-celebration-reduced`));
  await ctx.sleep(6000);
  await ctx.js("localStorage.removeItem('fl.motion')");
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
