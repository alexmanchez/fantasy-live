// Round 2 Breaker: re-test of Round 1 findings through the DOM.  node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=... --out=qa/shots/r2-breaker
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, newer, fx, sendP, probe, txt } = L;
  await L.skipTour();
  const good = live();
  ctx.log('live base: games', good.games.length, 'live', good.games.filter(g => g.state === 'in').length, 'props.me', good.props && good.props.me.length, 'propsById', Object.keys(good.propsById || {}).length, 'mkt', good.me.S.filter(p => p.mkt).length, 'hist', (good.hist || []).length);

  // BR-01 banner clears after a blip
  await sendP(good, 400);
  await sendP({ t: Date.now(), errors: ['Request failed: boom'], games: [] }, 300);
  ctx.log('BR-01 during error: banner=', JSON.stringify(await txt('#banner')), 'hero=', JSON.stringify((await txt('#hero')).slice(0, 60)));
  await sendP(good, 400);
  ctx.log('BR-01 after recovery: banner=', JSON.stringify(await txt('#banner')), 'class=', await ctx.js("document.getElementById('banner').className"), 'hero has score=', /\d+\.\d/.test(await txt('#hero')));
  // BR-02 ESPN failing: main now sends stale + last good data; renderer side
  const st = clone(good); st.stale = true; st.sources.espn = { ok: false, lastOk: Date.now() - 45000, err: 'ESPN returned an error (503)', backoff: false }; st.errors = ['ESPN returned an error (503)'];
  await sendP(st, 400);
  ctx.log('BR-02 stale: banner=', JSON.stringify(await txt('#banner')), '| lineup rows', await ctx.count('#h2h tbody tr'), 'games', await ctx.count('.gwrap'), 'strip', await ctx.count('#strip [data-mu]'), 'status btn', JSON.stringify(await ctx.js("document.getElementById('srcBtn').getAttribute('aria-label')")));
  await ctx.shot('01-stale');
  await sendP(good, 300);
  // BR-02 b: the tick-catch snapshot (main.js tick catch: {seq,t,errors,games:[]}) still blanks everything for a second
  await sendP({ t: Date.now(), errors: ['internal'], games: [] }, 300);
  ctx.log('BR-02b tick-catch snapshot: hero=', JSON.stringify((await txt('#hero')).slice(0, 60)), 'lineup rows', await ctx.count('#h2h tbody tr'), 'games', await ctx.count('.gwrap'), 'strip', await ctx.count('#strip [data-mu]'));
  await sendP(good, 300);

  // BR-03 bye week
  const bye = L.prep(fx('snapshot-bye.json')); await L.send(bye, 400);
  ctx.log('BR-03 bye hero:', JSON.stringify((await txt('#hero')).slice(0, 140)));
  await ctx.click('#nPlayers'); await ctx.sleep(200); ctx.log('   players tab:', JSON.stringify((await txt('#vPlayers')).slice(0, 140)));
  await ctx.click('#nMarket'); await ctx.sleep(300); ctx.log('   projections tab:', JSON.stringify((await txt('#vMarket')).slice(0, 140)));
  await ctx.click('#nSeason'); await ctx.sleep(300); ctx.log('   season tab:', JSON.stringify((await txt('#vSeason')).slice(0, 100)));
  await ctx.click('#nMatch'); await ctx.sleep(100);
  await ctx.shot('02-bye');
  await sendP(good, 300);

  // BR-04 chart race / BR-20 PM rung / BR-08 errors cached
  const now = Date.now(), T0 = Date.now();
  ctx.mock.mhist = async t => { if (/-A$|SLOW/.test(t)) { await ctx.sleep(1500); return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.15 + i / 200]); } return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.85 - i / 200]); };
  await ctx.click('#nPlayers'); await ctx.sleep(300);
  const withTk = await ctx.js("(()=>{const out=[];for(const c of document.querySelectorAll('.pcard')){out.push(c.dataset.pid)};return out})()");
  let opened = null;
  for (const pid of withTk) { await ctx.js(`document.querySelector('.pcard[data-pid="${pid}"]').click()`); await ctx.sleep(250); if (await ctx.count('[data-tk]') >= 2) { opened = pid; break; } await ctx.click('#pBack'); await ctx.sleep(100); }
  ctx.log('BR-04 player page with >=2 clickable rungs:', opened, 'rungs', await ctx.count('[data-tk]'));
  if (opened) {
    const tks = await ctx.js("[...document.querySelectorAll('[data-tk]')].map(e=>e.dataset.tk)");
    ctx.mock.mhist = async t => { if (t === tks[0]) { await ctx.sleep(1500); return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.15 + i / 200]); } return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.85 - i / 200]); };
    await ctx.js("document.querySelectorAll('[data-tk]')[0].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(100);
    await ctx.js("document.getElementById('mClose').click()"); await ctx.sleep(50);
    await ctx.js("document.querySelectorAll('[data-tk]')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await ctx.sleep(400);
    const before = await txt('#modal .leg .v'); await ctx.sleep(1800); const after = await txt('#modal .leg .v');
    ctx.log('BR-04 second prop chart legend before/after the first (late) answer:', JSON.stringify(before.slice(0, 16)), '->', JSON.stringify(after.slice(0, 16)), 'title', JSON.stringify(await txt('#modal h2')));
    await ctx.js("document.getElementById('mClose').click()"); await ctx.sleep(100);
    await ctx.click('#pBack');
  }
  // BR-20: Polymarket-only rung
  const pmOnly = clone(good); const mp = pmOnly.props.me[0];
  mp.items = [{ ser: 'KXNFLTD', label: 'TD', main: null, hit: null, pmOnly: true, ladder: [{ line: '1+', strike: 0.5, bid: 0.3, ask: 0.35, p: 0.325, src: 'mid', wide: false, last: null, status: 'active', venue: 'Polymarket', ticker: null, vol: 100, volUnit: 'usd' }] }]; pmOnly.propsById[mp.id] = mp.items;
  await sendP(pmOnly, 300);
  await ctx.js(`document.querySelector('.pcard[data-pid="${mp.id}"]').click()`); await ctx.sleep(400);
  ctx.log('BR-20 PM-only rung: rows with data-tk=', await ctx.count('tr[data-tk]'), 'chip PM present', /Polymarket/.test(await txt('#vPlayers')));
  await ctx.click('#pBack');
  // BR-08 error not cached
  ctx.mock.player = id => ({ error: 'athletes returned 500' }); ctx.mock.gamelog = id => ({ error: 'ESPN returned an error (503)', rows: [] });
  const ids = await ctx.js("[...document.querySelectorAll('.pcard')].map(e=>e.dataset.pid)");
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[4]}"]').click()`); await ctx.sleep(500);
  ctx.log('BR-08 bio/log error shown:', JSON.stringify((await txt('#vPlayers')).slice(0, 220)), 'retry button?', await ctx.js("!![...document.querySelectorAll('#vPlayers button')].find(b=>/retry|try again/i.test(b.textContent))"));
  ctx.mock.player = id => ({ id, name: 'RECOVERED', jersey: '#9', pos: 'WR', stats: [] }); ctx.mock.gamelog = id => ({ rows: [], pos: 'WR', total: 5 });
  await ctx.click('#pBack'); await ctx.sleep(100);
  await ctx.js(`document.querySelector('.pcard[data-pid="${ids[4]}"]').click()`); await ctx.sleep(600);
  ctx.log('BR-08 immediately after recovery: h1=', JSON.stringify(await txt('#vPlayers h1')), 'glog=', JSON.stringify((await txt('#glog')).slice(0, 80)));
  await ctx.sleep(31000);
  await ctx.click('#pBack'); await ctx.sleep(100); await ctx.js(`document.querySelector('.pcard[data-pid="${ids[4]}"]').click()`); await ctx.sleep(700);
  ctx.log('BR-08 31 s later reopen: h1=', JSON.stringify(await txt('#vPlayers h1')), 'glog=', JSON.stringify((await txt('#glog')).slice(0, 80)));
  // BR-21 player leaves the roster
  const t2 = clone(good); const pid = Number(ids[4]);
  for (const sd of [t2.me, t2.op]) { sd.S = sd.S.filter(p => p.id !== pid); sd.bn = (sd.bn || []).filter(p => p.id !== pid); }
  t2.league = (t2.league || []).map(m => { for (const k of ['h', 'a']) { m[k].S = m[k].S.filter(p => p.id !== pid); m[k].bn = (m[k].bn || []).filter(p => p.id !== pid); } return m; });
  await sendP(t2, 400);
  ctx.log('BR-21 player removed while on his page:', JSON.stringify((await txt('#vPlayers')).slice(0, 120)));
  await sendP(good, 300); await ctx.click('#nMatch');

  // BR-11 NaN price; BR-24 coverage missing; BR-22 sit null; BR-26 pm px undefined
  await probe('BR-11 pm.away=NaN (JSON null) / strings', async () => { const s = clone(good); for (const g of s.games) if (g.pm) { g.pm.away = 'abc'; g.pm.home = null; if (g.pm.fair) g.pm.fair.away = { p: NaN }; } await sendP(s, 500); for (let i = 0; i < 3; i++) await sendP(s, 100); });
  const nanPath = await ctx.js("[...document.querySelectorAll('svg path')].filter(p=>/NaN/.test(p.getAttribute('d')||'')).length");
  ctx.log('   svg paths with NaN:', nanPath);
  await probe('BR-22 g.sit null / detail missing / league without standings', async () => { const s = clone(good); for (const g of s.games) { g.sit = null; delete g.detail; } delete s.standings; await sendP(s, 500); });
  await sendP(good, 300);
  await probe('BR-24 mkt without cov/coverage', async () => { const s = clone(good); for (const sd of [s.me, s.op]) for (const p of sd.S) if (p.mkt) { delete p.mkt.cov; delete p.mkt.coverage; } await sendP(s, 400); });
  ctx.log('   mkt players with mkt in good:', good.me.S.filter(p => p.mkt).length + good.op.S.filter(p => p.mkt).length);
  await sendP(good, 300);
  // BR-23 hero rec / streak XSS
  await probe('BR-23 rec/streak html', async () => { const s = clone(good); s.me.rec = '<u class=XSSM>1-0</u>'; s.op.rec = '"><img src=x onerror=alert(1)>'; s.me.streak = 'W<u class=XSSM>3'; await sendP(s, 400); });
  ctx.log('   injected elements:', await ctx.js("document.querySelectorAll('.XSSM, img[onerror]').length"));
  await sendP(good, 300);

  // BR-19 Esc closes Settings; BR-33 pointercancel
  await ctx.click('#bSet'); await ctx.sleep(400);
  ctx.log('BR-19 settings open:', !(await ctx.js("document.getElementById('modal').classList.contains('hid')")), 'role', await ctx.js("document.querySelector('#modal .dlg').getAttribute('role')"), 'active', await ctx.js("document.activeElement.id"));
  await ctx.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await ctx.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await ctx.sleep(300);
  ctx.log('   after Esc: hidden=', await ctx.js("document.getElementById('modal').classList.contains('hid')"), 'focus back on', await ctx.js("document.activeElement.id"));
  // BR-31 dead modal
  ctx.log('BR-31 openMatchup symbol in src:', await ctx.js("fetch('src/renderer/matchup.js').then(r=>r.text()).then(t=>/openMatchup/.test(t))"));
  // BR-33 pointercancel mid-drag
  const g0 = await ctx.js("(()=>{const e=document.querySelector('#games > .gwrap');if(!e)return null;const r=e.getBoundingClientRect();return [r.left+20,r.top+20]})()");
  if (g0) {
    await ctx.js(`(()=>{const e=document.elementFromPoint(${g0[0]},${g0[1]});const o={bubbles:true,clientX:${g0[0]},clientY:${g0[1]},button:0,pointerId:1};e.dispatchEvent(new PointerEvent('pointerdown',o));document.dispatchEvent(new PointerEvent('pointermove',{...o,clientX:${g0[0] + 40},clientY:${g0[1] + 60}}));})()`); await ctx.sleep(100);
    const onDrag = await ctx.js("document.body.classList.contains('is-dragging')");
    await ctx.js("document.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1}))"); await ctx.sleep(300);
    ctx.log('BR-33 dragging started', onDrag, 'after pointercancel is-dragging=', await ctx.js("document.body.classList.contains('is-dragging')"), 'ghost left', await ctx.count('.dghost'), 'placeholder left', await ctx.count('.dph'));
    await sendP(good, 300); ctx.log('   games sidebar still renders', await ctx.count('.gwrap'));
  } else ctx.log('BR-33: no game card');
  // BR-12 ticker repeated empty feed
  const e1 = clone(good); e1.feed = []; await sendP(e1, 300); await sendP(e1, 300);
  ctx.log('BR-12 ticker items after empty feed:', await ctx.count('#ticker2 .tci'), JSON.stringify((await txt('#ticker2')).slice(0, 80)));
  await sendP(good, 300);
  // BR-25 live series sampling: record points only when changed? count
  ctx.log('BR-25 inspect (code): see report');
  ctx.log('done; total renderer errors', ctx.errors.length, [...new Set(ctx.errors.map(e => e.message.slice(0, 100)))].slice(0, 8));
};
