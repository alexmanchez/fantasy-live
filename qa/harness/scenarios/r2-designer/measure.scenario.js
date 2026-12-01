// Round 2 measurements (default 1500x940 dark; env SZ, TH): layout positions (findability), season table overflow, a11y audit,
// keyboard tab order, dialogs, status popover, theme switch. Output is text on stdout.
const L = require('./lib.js');
const AUDIT = `(() => {
  const FOC = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const all = [...document.querySelectorAll('body *')].filter(vis);
  const foc = all.filter(e => e.matches(FOC) && !e.disabled);
  const ptr = all.filter(e => getComputedStyle(e).cursor === 'pointer');
  const stranded = ptr.filter(e => !(e.closest(FOC) || e.querySelector(FOC)));
  const small = {}; let smallN = 0;
  for (const e of all) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize); if (fs >= 12) continue; const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(); smallN++; const k = fs + 'px ' + (e.className.baseVal ?? e.className).toString().split(' ')[0].slice(0,18) + (cs.textTransform==='uppercase'||t===t.toUpperCase()?' [caps]':''); small[k] = (small[k]||0)+1; }
  const short = foc.filter(e => !e.matches('input[type=checkbox],input[type=radio]')).map(e => { const r = e.getBoundingClientRect(); return [(e.id || String(e.className.baseVal ?? e.className).split(' ')[0] || e.tagName).slice(0,22), Math.round(r.width), Math.round(r.height)]; }).filter(x => x[2] < 28 || x[1] < 28);
  const grp = {}; for (const s of short) { const k = s[0] + ' ' + s[1] + 'x' + s[2]; grp[k] = (grp[k]||0)+1; }
  return { focusable: foc.length, pointerEls: ptr.length, strandedN: stranded.length, stranded: [...new Set(stranded.map(e => (e.tagName + '.' + String(e.className.baseVal ?? e.className).split(' ')[0])))].slice(0, 20),
    under12: smallN, under12Groups: small, shortTargets: short.length, shortGroups: grp, roles: document.querySelectorAll('[role]').length,
    h1: document.querySelectorAll('h1').length, landmarks: [...document.querySelectorAll('main,nav,header,aside,[role=main]')].map(e=>e.tagName+'#'+e.id).join(','), imgNoAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length, titleAttrs: document.querySelectorAll('[title]').length };
})()`;
const POS = `(() => { const q = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width) }; };
  const ids = ['.top','#viewing','#strip','#banner','#hero','#secnav','#h2h','#rowIns','#insights','#swings','#league','#standings','#market','#props','#feed','#games','#ticker','#ticker2','.bigfield','.mcols'];
  const o = {}; for (const i of ids) o[i] = q(i); o.pageH = document.documentElement.scrollHeight; o.vp = innerWidth + 'x' + innerHeight; return o; })()`;
module.exports = async ctx => {
  const th = process.env.TH || 'dark', [W, H] = (process.env.SZ || '1500x940').split('x').map(Number);
  await ctx.resize(W, H); await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await L.setTheme(ctx, th);
  await ctx.send(L.live1(ctx)); await ctx.sleep(3000);
  ctx.log('POS live1', JSON.stringify(await ctx.js(POS)));
  ctx.log('secnav', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#secnav button, #secnav a')].map(b=>[b.textContent.trim(), b.tagName, b.getAttribute('role'), b.getAttribute('aria-current'), Math.round(b.getBoundingClientRect().height)])`)));
  ctx.log('strip chips', JSON.stringify(await ctx.js(`[...document.querySelectorAll('#strip .mc')].map(c=>({tag:c.tagName,role:c.getAttribute('role'),tab:c.getAttribute('tabindex'),label:(c.getAttribute('aria-label')||'').slice(0,90),title:(c.title||'').slice(0,60),w:Math.round(c.getBoundingClientRect().width),h:Math.round(c.getBoundingClientRect().height),clipped:[...c.querySelectorAll('*')].some(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflow==='hidden')}))`)));
  ctx.log('AUDIT live1', JSON.stringify(await ctx.js(AUDIT), null, 1));
  await ctx.js('window.scrollTo(0,0); document.activeElement && document.activeElement.blur()');
  const desc = `(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const vis = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'; return [e.tagName, e.id || (e.className.baseVal ?? e.className).toString().split(' ')[0], (e.getAttribute('role')||''), (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\\s+/g,' ').slice(0, 22), 'ring=' + (vis ? 'y' : 'N'), Math.round(r.height) + 'h', r.bottom < 0 || r.top > innerHeight ? 'OFFSCREEN' : ''].join('|'); })()`;
  const tabs = []; for (let i = 0; i < 70; i++) { await L.key(ctx, 'Tab'); tabs.push((i + 1) + ' ' + await ctx.js(desc)); }
  ctx.log('TAB ORDER\n' + tabs.join('\n'));
  await ctx.js('window.scrollTo(0,0)');
  await ctx.js(`document.getElementById('bSet').focus()`); await L.key(ctx, 'Enter'); await ctx.sleep(700);
  ctx.log('settings open', JSON.stringify(await ctx.js(`(()=>{const d=document.querySelector('.dlg');const a=document.activeElement;return {role:d&&d.getAttribute('role'),modal:d&&d.getAttribute('aria-modal'),lab:d&&d.getAttribute('aria-labelledby'),active:a.id||a.tagName,labels:[...d.querySelectorAll('input,select')].map(i=>i.id+':'+(i.labels?i.labels.length:0)).join(','),h:Math.round(d.getBoundingClientRect().height),vh:innerHeight,bottom:Math.round(d.getBoundingClientRect().bottom)}})()`)));
  const trap = []; for (let i = 0; i < 24; i++) { await L.key(ctx, 'Tab'); trap.push(await ctx.js(`(()=>{const a=document.activeElement;return (a.id||a.tagName)+(document.querySelector('.dlg').contains(a)?'':'(OUTSIDE)')})()`)); }
  ctx.log('settings tab cycle', trap.join(' > '));
  await L.key(ctx, 'Escape'); await ctx.sleep(300);
  ctx.log('after Esc: hidden', await ctx.js(`document.getElementById('modal').classList.contains('hid')`), 'focus', await ctx.js(`document.activeElement.id||document.activeElement.tagName`));
  await ctx.click('#bSet'); await ctx.sleep(500);
  ctx.log('settings small controls', JSON.stringify(await ctx.js(`[...document.querySelectorAll('.dlg button,.dlg select,.dlg input')].map(e=>[e.id,Math.round(e.getBoundingClientRect().width),Math.round(e.getBoundingClientRect().height)]).filter(x=>x[2]<28)`)));
  await ctx.click('#sCancel'); await ctx.sleep(300);
  const tk = await ctx.js("(()=>{const e=document.querySelector('.prop[data-tk]');return e?e.dataset.tk:null})()");
  if (tk) {
    await ctx.js(`document.querySelector('.prop[data-tk]').focus()`); await L.key(ctx, 'Enter'); await ctx.sleep(1500);
    ctx.log('chart modal', JSON.stringify(await ctx.js(`(()=>{const d=document.querySelector('.dlg');const a=document.activeElement;return d?{role:d.getAttribute('role'),lab:d.getAttribute('aria-labelledby'),active:(a.id||a.className||a.tagName).toString().slice(0,30),text:d.innerText.slice(0,500)}:null})()`)));
    await L.key(ctx, 'Escape'); await ctx.sleep(300); ctx.log('chart Esc: hidden', await ctx.js(`document.getElementById('modal').classList.contains('hid')`), 'focus back on', await ctx.js(`(document.activeElement.dataset&&document.activeElement.dataset.tk)||document.activeElement.tagName`));
  } else ctx.log('no prop[data-tk] on live1');
  await ctx.js(`document.getElementById('srcBtn').focus()`); await L.key(ctx, 'Enter'); await ctx.sleep(300);
  ctx.log('status pop', JSON.stringify(await ctx.js(`(()=>{const p=document.getElementById('srcPop');return p?{role:p.getAttribute('role'),text:p.innerText.slice(0,300),expanded:document.getElementById('srcBtn').getAttribute('aria-expanded')}:null})()`)));
  await L.key(ctx, 'Escape'); await ctx.sleep(200); ctx.log('status Esc closed', await ctx.js(`!document.getElementById('srcPop')`), 'focus', await ctx.js(`document.activeElement.id`));
  ctx.log('theme switch', JSON.stringify(await ctx.js(`(()=>{const t=document.getElementById('thFlip');return [t.getAttribute('role'),t.getAttribute('aria-checked'),t.getAttribute('aria-label'),document.getElementById('thName').textContent,Math.round(t.getBoundingClientRect().width)+'x'+Math.round(t.getBoundingClientRect().height)]})()`)));
  await ctx.click('#nSeason'); await ctx.sleep(2000);
  ctx.log('SEASON', JSON.stringify(await ctx.js(`(()=>{const ts=document.querySelector('.tscroll'); const t=ts&&ts.querySelector('table'); const hs=[...document.querySelectorAll('#vSeason .card .h')].map(h=>h.innerText.slice(0,40)); if(!ts) return {none:true,hs}; return {vp:innerWidth, scrollW:ts.scrollWidth, clientW:ts.clientWidth, tableW:Math.round(t.getBoundingClientRect().width), overflow:ts.scrollWidth-ts.clientWidth, cardW:Math.round(ts.closest('.card').getBoundingClientRect().width), ths:[...t.querySelectorAll('th')].map(h=>[h.textContent,Math.round(h.getBoundingClientRect().right)]), hs}})()`)));
  ctx.log('POS season', JSON.stringify(await ctx.js(`(()=>{const o={};for(const c of document.querySelectorAll('#vSeason .card')){const r=c.getBoundingClientRect();o[(c.querySelector('.h')||c).innerText.slice(0,28)]=[Math.round(r.left),Math.round(r.top+scrollY),Math.round(r.width),Math.round(r.height)]}return o})()`)));
  ctx.log('AUDIT season', JSON.stringify(await ctx.js(AUDIT)));
  await ctx.click('#nMarket'); await ctx.sleep(2000); ctx.log('AUDIT projections', JSON.stringify(await ctx.js(AUDIT)));
  await ctx.click('#nPlayers'); await ctx.sleep(1000); ctx.log('AUDIT players', JSON.stringify(await ctx.js(AUDIT)));
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
