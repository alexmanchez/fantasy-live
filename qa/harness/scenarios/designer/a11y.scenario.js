module.exports = async ctx => {
  const s = ctx.base(); s.t = Date.now(); await ctx.send(s); await ctx.sleep(2500);
  const r = await ctx.js(`(()=>{
    const out={};
    const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
    const all=[...document.querySelectorAll('body *')].filter(vis);
    const foc=all.filter(e=>e.matches('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])'));
    out.focusable=foc.length;
    const clk=all.filter(e=>{const c=getComputedStyle(e).cursor;return c==='pointer'&&!e.matches('button,a,input,select,label,textarea')});
    out.pointerNonButton=clk.length; out.pointerNonButtonWithRoleOrTab=clk.filter(e=>e.getAttribute('role')||e.hasAttribute('tabindex')).length;
    out.pointerClasses=[...new Set(clk.map(e=>e.className&&e.className.toString().split(' ')[0]))].slice(0,30);
    out.dataClick=[...new Set(all.filter(e=>e.hasAttribute('data-gid')||e.hasAttribute('data-mu')||e.hasAttribute('data-pid')||e.hasAttribute('data-tk')).map(e=>(e.className||e.tagName).toString().split(' ')[0]))];
    out.roles=document.querySelectorAll('[role]').length; out.ariaLabels=document.querySelectorAll('[aria-label]').length; out.landmarks=document.querySelectorAll('main,nav,header,aside,[role=main],[role=navigation]').length;
    out.navIsNavEl=!!document.querySelector('nav'); out.tablist=!!document.querySelector('[role=tablist]'); out.ariaSelectedTabs=document.querySelectorAll('#nMatch[aria-selected],#nMatch[aria-current]').length;
    out.imgNoAlt=[...document.images].filter(i=>!i.hasAttribute('alt')).length; out.imgEmptyAlt=[...document.images].filter(i=>i.getAttribute('alt')==='').length; out.imgs=document.images.length;
    const small=[];const sizes={};
    all.forEach(e=>{if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))return;const fs=parseFloat(getComputedStyle(e).fontSize);const k=Math.floor(fs);sizes[fs]=(sizes[fs]||0)+1;if(fs<12)small.push([fs,(e.className||e.tagName).toString().slice(0,20),e.textContent.trim().slice(0,24)])});
    out.fontSizeHist=sizes; out.small=small.slice(0,25); out.smallCount=small.length;
    out.targets=foc.map(e=>{const r=e.getBoundingClientRect();return [e.id||e.className.toString().slice(0,18)||e.tagName,Math.round(r.width),Math.round(r.height)]}).filter(x=>x[2]<24||x[1]<24).slice(0,20);
    const bs=[...document.querySelectorAll('button')].filter(vis).map(b=>Math.round(b.getBoundingClientRect().height));out.btnHeights=[...new Set(bs)];
    out.hasFocusCss=[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r.selectorText&&/focus/.test(r.selectorText)).map(r=>r.selectorText);
    out.reduceRules=[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r.media&&/reduced-motion/.test(r.media.mediaText)).map(r=>r.cssText.slice(0,200));
    out.animated=[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r.type===7).map(r=>r.name);
    out.titleAttrs=document.querySelectorAll('[title]').length;
    out.outlineNone=[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r.style&&/outline:\s*none|outline:0/.test(r.cssText)).map(r=>r.selectorText);
    out.lang=document.documentElement.lang; out.h1=document.querySelectorAll('h1').length; out.headings=[...document.querySelectorAll('h1,h2,h3')].length;
    out.tickerH=document.getElementById('ticker2').getBoundingClientRect().height; out.gridPadBottom=getComputedStyle(document.querySelector('.grid')).paddingBottom; out.bodyPadBottom=getComputedStyle(document.body).paddingBottom;
    out.tickerAnim=getComputedStyle(document.querySelector('#ticker2 *')).animationName;
    return out})()`);
  ctx.log(JSON.stringify(r, null, 1));
  // keyboard: tab through 40 stops, record active element
  const tabs = [];
  for (let i = 0; i < 25; i++) { await ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); await ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' }); await ctx.sleep(60);
    tabs.push(await ctx.js(`(()=>{const e=document.activeElement;const cs=getComputedStyle(e);return (e.id||e.className.toString().slice(0,20)||e.tagName)+'|'+e.textContent.trim().slice(0,16)+'|outline:'+cs.outlineStyle+' '+cs.outlineWidth+'|shadow:'+(cs.boxShadow!=='none')})()`)); }
  ctx.log('TAB ORDER', tabs.join('\n'));
  await ctx.js(`document.activeElement.blur()`);
  // modal focus trap / Esc
  await ctx.click('#bSet'); await ctx.sleep(500);
  await ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await ctx.sleep(300);
  ctx.log('modal after Esc hidden?', await ctx.js(`document.getElementById('modal').classList.contains('hid')`));
  ctx.log('modal role', await ctx.js(`(()=>{await0=1;return 'n/a'})()`));
  await ctx.click('#bSet'); await ctx.sleep(400);
  ctx.log('dlg attrs', await ctx.js(`(()=>{const d=document.querySelector('.dlg');return d?[d.getAttribute('role'),d.getAttribute('aria-modal'),document.activeElement.tagName+'#'+document.activeElement.id, [...document.querySelectorAll('.dlg label')].map(l=>!!l.htmlFor).join()].join(' | '):'none'})()`));
  ctx.log('label for inputs', await ctx.js(`[...document.querySelectorAll('.dlg input')].map(i=>i.id+':'+(i.labels&&i.labels.length)).join()`));
  await ctx.click('#sCancel');
  // reduced motion
  ctx.log('mq reduce', await ctx.js(`matchMedia('(prefers-reduced-motion: reduce)').matches`));
  ctx.log('gamecast reduce check', await ctx.js(`typeof window.matchMedia`));
};
