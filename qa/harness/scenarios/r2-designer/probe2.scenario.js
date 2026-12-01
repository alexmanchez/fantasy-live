// Round 2 probe 2. RUN WITH --show (focus ring only matches in a focused window; hidden windows never match :focus-visible).
// Fresh load tab order from the very first Tab, focus ring computed style + a screenshot, section-nav targets with instant scroll,
// OS prefers-reduced-motion applied at load, genuine "viewing another matchup" fixture.
const L = require('./lib.js');
const path = require('path');
module.exports = async ctx => {
  const th = process.env.TH || 'dark';
  await ctx.resize(1500, 940); await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await L.setTheme(ctx, th);
  await ctx.send(L.live1(ctx)); await ctx.sleep(2500);
  ctx.log('hasFocus', await ctx.js('document.hasFocus()'));
  await ctx.js('window.scrollTo(0,0); document.activeElement.blur(); getSelection().removeAllRanges()');
  const desc = `(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return [e.tagName, e.id || (e.className.baseVal ?? e.className).toString().split(' ')[0], (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\\s+/g,' ').slice(0, 20), 'outline=' + cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, 'match=' + e.matches(':focus-visible'), r.bottom < 0 || r.top > innerHeight ? 'OFFSCREEN' : ''].join('|'); })()`;
  const tabs = [];
  for (let i = 0; i < 16; i++) { await L.key(ctx, 'Tab'); tabs.push((i + 1) + ' ' + await ctx.js(desc)); if (i === 2) ctx.log(await ctx.shot(`1500-${th}-30-focus-header`)); if (i === 5) ctx.log(await ctx.shot(`1500-${th}-31-focus-chip`)); }
  ctx.log('FRESH TAB ORDER\n' + tabs.join('\n'));
  // Shift+Tab back from first, skip-link?
  ctx.log('skip link', await ctx.js(`!![...document.querySelectorAll('a[href^="#"]')].length`));
  // Space/Enter on role=button spans and strip chips
  await ctx.js(`document.querySelector('.lnk[role=button]').focus()`); await ctx.sleep(100); ctx.log(await ctx.shot(`1500-${th}-32-focus-playerlink`));
  await L.key(ctx, 'Enter'); await ctx.sleep(1200); ctx.log('Enter on player link -> view', await ctx.js(`document.getElementById('nPlayers').getAttribute('aria-selected')+' '+(document.querySelector('#vPlayers h1')||{}).textContent+' | '+document.querySelector('#vPlayers').innerText.slice(0,60).replace(/\\n/g,' ')`));
  await ctx.click('#nMatch'); await ctx.sleep(500);
  // arrow keys on tablist?
  await ctx.js(`document.getElementById('nMatch').focus()`); await L.key(ctx, 'Right'); ctx.log('Right arrow on tab ->', await ctx.js(`document.activeElement.id`));
  // section nav targets with instant scroll
  await ctx.js("localStorage.setItem('fl.motion','reduce')"); await ctx.reload(); await L.setTheme(ctx, th); await ctx.send(L.live1(ctx)); await ctx.sleep(2500);
  const out = [];
  for (const [name, sel] of [['Game', '#w-market'], ['Markets', '#mk-chart'], ['Props', '#w-props'], ['League', '#w-lg'], ['Lineups', '#w-h2h']]) {
    await ctx.js(`[...document.querySelectorAll('#secnav button')].find(b=>b.textContent.trim()==='${name}').click()`); await ctx.sleep(1500);
    out.push(name + ' ' + JSON.stringify(await ctx.js(`(()=>{const e=document.querySelector('${sel}');const r=e.getBoundingClientRect();const nv=document.getElementById('secnav').getBoundingClientRect();return {scrollY:Math.round(scrollY),targetTop:Math.round(r.top),secnavBottom:Math.round(nv.bottom),hiddenUnderNav:r.top<nv.bottom-1,active:[...document.querySelectorAll('#secnav [aria-current]')].map(b=>b.textContent.trim()).join(),vis:Math.round(Math.min(innerHeight-58,r.bottom)-Math.max(nv.bottom,r.top))}})()`)));
    if (name === 'Props') ctx.log(await ctx.shot(`1500-${th}-33-secnav-props`));
  }
  ctx.log('SECNAV (instant scroll)\n' + out.join('\n'));
  // manual scroll then active section follows? (scroll spy)
  await ctx.js('window.scrollTo(0,2400)'); await ctx.sleep(900); ctx.log('spy at 2400', await ctx.js(`[...document.querySelectorAll('#secnav [aria-current]')].map(b=>b.textContent.trim()).join()`));
  await ctx.js('window.scrollTo(0,0)'); await ctx.sleep(400);
  await ctx.js("localStorage.removeItem('fl.motion')");
  // OS prefers-reduced-motion applied at load
  const dbg = ctx.win.webContents.debugger; try { dbg.attach('1.3'); } catch (e) {}
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(2500);
  ctx.log('OS reduce at load', JSON.stringify(await ctx.js(`({dm:document.documentElement.dataset.motion||null, mq:matchMedia('(prefers-reduced-motion: reduce)').matches, anim:[...document.querySelectorAll('body *')].filter(e=>{const c=getComputedStyle(e);return c.animationName!=='none'&&parseFloat(c.animationDuration)>0.05}).length, tickerAnim:getComputedStyle(document.querySelector('#ticker2')).animationName, ticker2html:document.getElementById('ticker2').innerHTML.slice(0,200)})`)));
  // mid-session toggle of the OS setting, wait longer
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await ctx.sleep(3000);
  ctx.log('OS back to no-preference after 3 s (live change)', await ctx.js(`document.documentElement.dataset.motion||null`));
  try { await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await ctx.sleep(3000); ctx.log('OS reduce mid-session after 3 s', await ctx.js(`document.documentElement.dataset.motion||null`)); await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); } catch (e) {}
  // genuine viewing fixture
  await ctx.reload(); await ctx.send(L.fixture(ctx, 'u2-viewing.json')); await ctx.sleep(2500);
  ctx.log('VIEWING fixture', JSON.stringify(await ctx.js(`({vbar:document.getElementById('viewing').innerText.replace(/\\n/g,' | '), hero:document.getElementById('hero').innerText.replace(/\\n/g,' | ').slice(0,260), gTitle:document.getElementById('gTitle').innerText, chip:document.getElementById('youChip').innerText, youInStrip:document.querySelectorAll('#strip .mc-you').length, current:[...document.querySelectorAll('#strip .mc[aria-current]')].map(c=>c.getAttribute('aria-label').slice(0,70))})`)));
  ctx.log(await ctx.shot(`1500-${th}-34-viewing-fixture`));
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
