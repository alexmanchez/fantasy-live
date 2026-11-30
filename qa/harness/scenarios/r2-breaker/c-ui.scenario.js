// Round 2 Breaker: dialog helper, keyboard handler, tour, section nav, collapsed finals, compact mode, Players search, localStorage corruption.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, fx, prep, send, sendP, probe, txt } = L;
  const key = k => ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }) || ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
  const press = async (k, mods) => { ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mods || [] }); ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mods || [] }); await ctx.sleep(120); };
  const ae = () => ctx.js("(()=>{const a=document.activeElement;return a?(a.tagName+'#'+a.id+'.'+(a.className||'')).slice(0,60):null})()");
  const modalOpen = () => ctx.js("!document.getElementById('modal').classList.contains('hid')");
  await L.skipTour();
  const good = live();
  await sendP(good, 500);

  // ---- D1 nested opens, open during re-render
  await ctx.click('#bSet'); await ctx.sleep(400);
  const lgIn = await ctx.js("document.getElementById('sLeague').value");
  await ctx.js("(()=>{const i=document.getElementById('sLeague');i.value='424242';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  for (let i = 0; i < 8; i++) await sendP(i % 2 ? good : Object.assign(clone(good), { feed: [] }), 40);
  ctx.log('D1 Settings open during 8 snapshots: still open', await modalOpen(), 'typed value kept', await ctx.js("document.getElementById('sLeague').value"), '(was', lgIn + ')', 'focus', await ae());
  // nested open: chart modal over Settings
  const tk = await ctx.js("(()=>{const d=document.createElement('div');d.dataset.tk='KXTEST-1';d.dataset.lbl='Nested <b>chart</b>';document.body.appendChild(d);d.dispatchEvent(new MouseEvent('click',{bubbles:true}));return true})()"); await ctx.sleep(300);
  ctx.log('D1 openMarket while Settings open: title', JSON.stringify(await txt('#modal h2')), 'dialogs in DOM', await ctx.count('#modal .dlg'), 'role', await ctx.js("document.querySelector('#modal .dlg').getAttribute('role')"), 'labelledby', await ctx.js("document.querySelector('#modal .dlg').getAttribute('aria-labelledby')"), 'focus', await ae());
  await press('Escape'); ctx.log('   Esc closes chart: open?', await modalOpen(), 'focus', await ae());
  ctx.log('   Settings gone (not restored under it) -> expected by design; settings typed value lost');
  // Esc then reopen quickly many times
  for (let i = 0; i < 20; i++) { await ctx.click('#bSet'); await ctx.js("document.getElementById('modal').querySelector('#sCancel')&&document.getElementById('modal').querySelector('#sCancel').click()"); }
  ctx.log('D1 20 rapid open/close: open?', await modalOpen(), 'keydown listeners leaked? check Esc still harmless:', await (async () => { await press('Escape'); return await modalOpen(); })());
  // ---- D2 focus trap with zero focusable elements, label missing
  const r = await ctx.js(`(async()=>{const m=await import('./src/renderer/dialog.js');const d=m.openDialog('<div class="dlg"><h2 id="zt">No controls</h2><p>nothing focusable</p></div>',{labelledBy:'zt'});return {open:m.dialogOpen(),act:document.activeElement.tagName}})().catch(e=>({err:String(e)}))`);
  ctx.log('D2 zero-focusable dialog:', JSON.stringify(r));
  if (!r.err) {
    await press('Tab'); ctx.log('   Tab: active', await ae(), '(focus stays on body/page behind the modal?)'); await press('Tab', ['shift']);
    ctx.log('   after Shift+Tab active', await ae(), 'is inside page behind overlay:', await ctx.js("!document.getElementById('modal').contains(document.activeElement)"));
    await press('Escape'); ctx.log('   Esc closes zero-focusable dialog:', !(await modalOpen()));
    // dialog with html missing .dlg
    const r2 = await ctx.js(`(async()=>{const m=await import('./src/renderer/dialog.js');try{m.openDialog('<div>no dlg class</div>');return 'ok'}catch(e){return 'THROWS '+e.message}})()`);
    ctx.log('D2b openDialog without .dlg element:', r2, 'modal state after:', await modalOpen(), '(a thrown openDialog leaves #modal visible but cur=null)');
    ctx.log('   Esc works after that?', await (async () => { await press('Escape'); return !(await modalOpen()); })(), 'backdrop stuck visible:', await modalOpen());
    await ctx.js("document.getElementById('modal').classList.add('hid');document.getElementById('modal').innerHTML=''");
  }
  // ---- D3 tour + Esc
  await ctx.js("localStorage.removeItem('fl.tour')"); await ctx.reload();
  await sendP(good, 600); ctx.log('D3 tour visible on first run:', await ctx.js("!document.getElementById('tour').classList.contains('hid')"), JSON.stringify((await txt('#tour')).slice(0, 80)), 'focus', await ae());
  await ctx.shot('01-tour');
  await press('Escape'); ctx.log('   Esc ends tour:', await ctx.js("document.getElementById('tour').classList.contains('hid')"), 'tour-on classes left', await ctx.count('.tour-on'));
  await ctx.js("localStorage.removeItem('fl.tour')"); await ctx.reload(); await sendP(good, 600);
  // Enter on a focused role=button row while the tour is up
  await ctx.js("(()=>{const r=document.querySelector('#league tr[role=button]');r&&r.focus()})()"); const before = await txt('#tour');
  await press('Enter'); ctx.log('   Enter on a focused league row during the tour: tour advanced:', before !== await txt('#tour'), '(row click -> focusTeam AND tour next?)', 'ipc', JSON.stringify(ctx.calls.slice(-2).map(c => c.ch)));
  // settings opened during the tour; Esc closes only the dialog
  await ctx.click('#bSet'); await ctx.sleep(300); ctx.log('   tour hidden while Settings open:', await ctx.js("document.getElementById('tour').classList.contains('hid')"));
  await press('Escape'); await ctx.sleep(200); ctx.log('   after Esc: modal open', await modalOpen(), 'tour visible again', await ctx.js("!document.getElementById('tour').classList.contains('hid')"));
  await press('Escape'); await press('Escape'); await press('Escape'); await ctx.js("localStorage.setItem('fl.tour','1')");
  // ---- D4 delegated keyboard handler
  await ctx.reload(); await sendP(good, 500);
  const n = await ctx.count('[role="button"]'); ctx.log('D4 role=button elements on Matchup:', n, 'without tabindex:', await ctx.js("[...document.querySelectorAll('[role=\"button\"]')].filter(e=>e.tabIndex<0).length"));
  // Enter/Space on an element that is replaced mid-render
  await ctx.js("(()=>{const e=document.querySelector('.tk[role=button],#league tr[role=button],.fi .lnk');window.__e=e;e.focus();})()");
  await ctx.js("window.__n=0;document.addEventListener('click',()=>{window.__n++},true)");
  await ctx.js("window.fl && 0"); const s2 = clone(good); s2.league = s2.league.slice().reverse(); s2.feed = s2.feed.slice(1);
  await ctx.js("(()=>{const e=window.__e;e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))})()");
  ctx.log('   Enter dispatched -> clicks fired', await ctx.js("window.__n"));
  await sendP(s2, 300); ctx.log('   element still connected after re-render:', await ctx.js("window.__e.isConnected"));
  await ctx.js("window.__n=0;window.__e.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}))"); ctx.log('   Space on a detached element: clicks', await ctx.js("window.__n"));
  // Space on role=button inside a text input? and Enter on nested [role=button] in a <button>
  await ctx.js("document.body.insertAdjacentHTML('beforeend','<button id=zz><span role=button tabindex=0 id=zz2>x</span></button>');window.__n=0;document.getElementById('zz2').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))"); ctx.log('   role=button inside <button>: clicks fired (double activation?)', await ctx.js("window.__n"));
  await ctx.js("document.getElementById('zz').remove()");
  // ---- D5 sticky nav with corrupt / dragged layout
  const layouts = [['all widgets into c-side', { 'c-side': ['w-h2h', 'w-ins', 'w-lg', 'w-market', 'w-props', 'w-feed', 'w-games', 'w-nfl'], 'c-left': [], 'c-right': [] }], ['w-market first, h2h last', { 'c-left': ['w-market', 'w-props', 'w-h2h'], 'c-right': ['w-lg', 'w-ins'] }], ['empty columns', { 'c-left': [], 'c-right': [], 'c-side': [] }]];
  for (const [nm, lay] of layouts) {
    await ctx.js(`localStorage.setItem('fl.layout', ${JSON.stringify(JSON.stringify(lay))})`); await ctx.reload(); await sendP(good, 500);
    const nav = await ctx.js("[...document.querySelectorAll('#secnav [data-sec]')].map(b=>b.dataset.sec+(b.getAttribute('aria-current')?'*':'')).join(',')");
    const misses = await ctx.js("[...document.querySelectorAll('#secnav [data-sec]')].filter(b=>!document.getElementById(b.dataset.sec)||!document.getElementById(b.dataset.sec).getClientRects().length).map(b=>b.dataset.sec)");
    await ctx.js("window.scrollTo(0,2500)"); await ctx.sleep(300);
    const sp = await ctx.js("document.querySelector('#secnav [aria-current]')&&document.querySelector('#secnav [aria-current]').dataset.sec");
    ctx.log(`D5 layout "${nm}": nav=${nav} dead-targets=${JSON.stringify(misses)} after scroll current=${sp} scrollHeight=${await ctx.js('document.documentElement.scrollHeight')}`);
    await ctx.js("document.querySelector('#secnav [data-sec]') && document.querySelector('#secnav [data-sec]:last-child').click()"); await ctx.sleep(500);
    await ctx.shot('02-layout-' + nm.replace(/\W+/g, '_').slice(0, 20));
    await ctx.js("window.scrollTo(0,0)");
  }
  await ctx.js("localStorage.removeItem('fl.layout')"); await ctx.reload(); await sendP(good, 400);
  // nav hidden on other tabs? and sticky while 3 views
  await ctx.click('#nPlayers'); await ctx.sleep(200); ctx.log('   nav visible on Players tab:', await ctx.js("document.getElementById('secnav').getClientRects().length>0"));
  await ctx.click('#nMatch');
  // ---- D6 collapsed finals + compact toggles under rapid snapshots
  const fourLive = L.prep(fx('d-four-live.json')); fourLive.sources = good.sources; fourLive.auth = 'ok';
  await send(fourLive, 500);
  ctx.log('D6 four-live: live cards', await ctx.count('.gwrap'), 'gMulti present', await ctx.exists('#gMulti'), 'gFin', await ctx.exists('#gFin'), 'finOpen', await ctx.js("(document.getElementById('gFin')||{getAttribute:()=>null}).getAttribute('aria-expanded')"));
  for (let i = 0; i < 40; i++) { await ctx.js("(document.getElementById(['gFin','gMulti'][" + (i % 2) + "])||{click(){}}).click()"); await ctx.js("0"); ctx.win.webContents.send('data', prep(i % 3 ? fourLive : good)); }
  await ctx.sleep(500);
  ctx.log('   after 40 rapid toggles+snapshots: gFin exp', await ctx.js("(document.getElementById('gFin')||{getAttribute:()=>null}).getAttribute('aria-expanded')"), 'gMulti pressed', await ctx.js("(document.getElementById('gMulti')||{getAttribute:()=>null}).getAttribute('aria-pressed')"), 'body.multi', await ctx.js("document.body.classList.contains('multi')"), 'cards', await ctx.count('.gwrap'), 'final rows', await ctx.count('.gfr'));
  await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await send(fourLive, 600); ctx.log('   fl.multi=1 persisted: body.multi', await ctx.js("document.body.classList.contains('multi')"));
  await ctx.shot('03-compact');
  // multi pref with fewer than 3 live games
  await send(prep(good), 400); ctx.log('   multi pref + 1 live game: body.multi', await ctx.js("document.body.classList.contains('multi')"), 'gMulti shown', await ctx.exists('#gMulti'), '(toggle disappears: user cannot turn the preference off from here)');
  await ctx.js("localStorage.removeItem('fl.multi')"); await ctx.reload(); await sendP(good, 400);
  // keyboard on gFin
  // ---- D7 Players filter/search odd input
  await ctx.click('#nPlayers'); await ctx.sleep(300);
  const odd = ['<img src=x onerror=alert(1)>', '(.*)+', '[', '\\', '"><b>', 'a'.repeat(100000), '\u0000‮', '🏈'.repeat(500), ' ', '%', "'; DROP", '{{7*7}}', '${1+1}', '<script>alert(1)</script>'];
  for (const q of odd) {
    await probe('players search ' + JSON.stringify(q.slice(0, 20)), async () => {
      await ctx.js(`(()=>{const i=document.getElementById('pfQ');i.focus();i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await ctx.sleep(120);
      const st = await ctx.js("(()=>{const i=document.getElementById('pfQ');return {len:i.value.length,focus:document.activeElement===i,cards:document.querySelectorAll('.pcard').length,empty:/No players match/.test(document.getElementById('vPlayers').innerText),inj:document.querySelectorAll('#vPlayers img[onerror], #vPlayers script, #vPlayers b').length}})()");
      ctx.log('   ', JSON.stringify(q.slice(0, 14)), JSON.stringify(st));
    });
  }
  await ctx.js("(()=>{const i=document.getElementById('pfQ');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  for (const f of ['me', 'op', 'live', 'all']) { await ctx.js(`document.querySelector('[data-pf="${f}"]').click()`); await ctx.sleep(100); ctx.log('   filter', f, 'cards', await ctx.count('.pcard'), 'pressed', await ctx.js(`document.querySelector('[data-pf="${f}"]').getAttribute('aria-pressed')`)); }
  // typing: does focus/caret survive a snapshot while typing?
  await ctx.js("(()=>{const i=document.getElementById('pfQ');i.focus();i.value='all';i.dispatchEvent(new Event('input',{bubbles:true}));i.setSelectionRange(1,1)})()");
  const s3 = clone(good); s3.me.S[0].act += 0.1; await sendP(s3, 300);
  ctx.log('   snapshot while typing: focus kept', await ctx.js("document.activeElement.id==='pfQ'"), 'caret', await ctx.js("document.getElementById('pfQ').selectionStart"), 'value', await ctx.js("document.getElementById('pfQ').value"));
  await ctx.js("document.getElementById('pfQ').value='';document.getElementById('pfQ').dispatchEvent(new Event('input',{bubbles:true}))");
  // ---- D8 reduced-motion toggle mid celebration
  await ctx.click('#nMatch'); await ctx.sleep(100);
  await ctx.click('#bSet'); await ctx.sleep(300); await ctx.click('#sCel'); await ctx.sleep(900);
  ctx.log('D8 preview celebration shown:', await ctx.count('.celeb'), 'toast', await ctx.count('.celeb-toast'));
  await ctx.js("(()=>{const m=document.documentElement;m.dataset.motion='reduce';document.dispatchEvent(new CustomEvent('flmotion'))})()"); await ctx.sleep(300);
  ctx.log('   after switching to reduce mid-celebration: .celeb', await ctx.count('.celeb'), '.celeb-toast', await ctx.count('.celeb-toast'));
  await ctx.sleep(7000); ctx.log('   7 s later: .celeb', await ctx.count('.celeb'), 'toast', await ctx.count('.celeb-toast'));
  await ctx.js("delete document.documentElement.dataset.motion");
  // celebration via feed with queue flood while reduce toggles
  const cel = clone(good); const base = cel.feed.slice();
  const mk = (i, mine) => ({ t: Date.now() + i, id: 900000 + i, n: 'Player ' + i, pos: 'WR', ab: 'DAL', d: 6.2, act: 6.2, tid: 1, team: 'T', tot: 10, oppTot: 9, oppName: 'O', mine, opp: !mine, td: true, play: 'Player ' + i + ' 20 yd TD' });
  await sendP(good, 100);
  for (let i = 0; i < 12; i++) { const c = clone(good); c.feed = [mk(i, i % 2 === 0), ...base]; await sendP(c, 60); }
  await ctx.sleep(500); ctx.log('   12 TD plays in 1 s: celebrations in DOM', await ctx.count('.celeb'), 'toasts', await ctx.count('.celeb-toast'), '(queue max 4)');
  await ctx.js("document.querySelectorAll('.celeb').forEach(e=>e.click())"); await ctx.sleep(2500);
  ctx.log('   after clicking away: left', await ctx.count('.celeb'), 'then queue continues:', await ctx.sleep(900) || await ctx.count('.celeb'));
  await ctx.js("document.querySelectorAll('.celeb').forEach(e=>e.remove())");
  ctx.log('done errors', ctx.errors.length, JSON.stringify([...new Set(ctx.errors.map(e => e.message.slice(0, 120) + ' @' + e.src + ':' + e.line))].slice(0, 12)));
};
