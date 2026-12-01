// Header tab order from a known focus point (run with --show).
const L = require('./lib.js');
module.exports = async ctx => {
  await ctx.resize(1500, 940); await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  await ctx.send(L.live1(ctx)); await ctx.sleep(2500);
  ctx.log('header tabindex', JSON.stringify(await ctx.js(`[...document.querySelectorAll('.top button')].map(b=>[b.id,b.getAttribute('tabindex'),b.getAttribute('role'),b.getAttribute('aria-selected')])`)));
  const d = `(()=>{const e=document.activeElement;return e===document.body?'BODY':(e.id||String(e.className).split(' ')[0])+':'+(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\\s+/g,' ').slice(0,18)})()`;
  await ctx.js(`document.getElementById('nMatch').focus()`);
  const a = []; for (let i = 0; i < 9; i++) { await L.key(ctx, 'Tab'); a.push(await ctx.js(d)); } ctx.log('from nMatch forward', a.join(' > '));
  await ctx.js(`document.querySelector('#strip .mc').focus()`);
  const b = []; for (let i = 0; i < 6; i++) { await L.key(ctx, 'Tab', ['shift']); b.push(await ctx.js(d)); } ctx.log('from first chip backward', b.join(' > '));
  // chip Enter switches page?  Space?
  await ctx.js(`document.querySelectorAll('#strip .mc')[1].focus()`); await L.key(ctx, 'Enter'); await ctx.sleep(300); ctx.log('Enter on chip ->', await ctx.js(`document.getElementById('viewing').innerText.replace(/\\n/g,' | ')`));
  // Esc / Home on tabs
  await ctx.js(`document.getElementById('nPlayers').focus()`); await L.key(ctx, 'Enter'); await ctx.sleep(500); ctx.log('Enter on tab ->', await ctx.js(`[...document.querySelectorAll('[role=tab]')].map(t=>t.getAttribute('aria-selected')).join()`));
  await ctx.js(`document.getElementById('nPlayers').focus()`); await L.key(ctx, 'Space'); ctx.log('active', await ctx.js(d));
  // tab traversal length through the whole Matchup page
  await ctx.click('#nMatch'); await ctx.sleep(400); await ctx.js(`document.getElementById('nMatch').focus(); window.scrollTo(0,0)`);
  let n = 0, last = ''; const seen = [];
  for (let i = 0; i < 400; i++) { await ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); await ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' }); const x = await ctx.js(d); n++; seen.push(x); if (x === 'BODY' || (x === seen[0] && i > 3)) break; }
  ctx.log('stops to loop through whole Matchup page (until BODY/wrap)', n);
  ctx.log('class counts of stops', JSON.stringify(seen.reduce((o, x) => { const k = x.split(':')[0]; o[k] = (o[k] || 0) + 1; return o; }, {})));
  ctx.log('console errors', JSON.stringify(ctx.errors));
};
