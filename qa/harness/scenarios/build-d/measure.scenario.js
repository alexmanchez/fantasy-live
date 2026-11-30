// Measurements and behaviour checks for the design and accessibility pass.
// Run: node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/build-d/measure.scenario.js --out=qa/shots/build-d
// Add --audit-only to run just the accessibility audit (also works against an older build with --root=<folder>).
const L = require('./lib.js');
let bad = 0;
const ck = (ctx, name, ok, extra) => { if (!ok) bad++; ctx.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + extra : '')); };
const J = JSON.stringify;
module.exports = async ctx => {
  const auditOnly = process.argv.includes('--audit-only');
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  await ctx.resize(1500, 940);
  await ctx.send(L.live1(ctx)); await ctx.sleep(1500);
  const a = await ctx.js(L.AUDIT);
  ctx.log('AUDIT 1500x940 live', J(a));
  // Tab order walk: how many stops before the cycle repeats (cap 400)
  await ctx.js('document.activeElement && document.activeElement.blur(); window.scrollTo(0,0)');
  const seen = new Set(); let stops = 0;
  for (let i = 0; i < 400; i++) { await L.key(ctx, 'Tab'); const k = await ctx.js(`(() => { const e = document.activeElement; if (!e || e === document.body) return 'BODY'; const r = e.getBoundingClientRect(); return e.tagName + '|' + e.id + '|' + String(e.className).slice(0,30) + '|' + Math.round(r.left) + ',' + Math.round(r.top + scrollY); })()`); if (seen.has(k)) break; seen.add(k); stops++; }
  ctx.log('TAB STOPS before the sequence repeats:', stops);
  if (auditOnly) return;

  // ---- strip and first screen at 1280x720
  await ctx.resize(1280, 720); await ctx.js("localStorage.removeItem('showWP')"); await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1500);
  const f = await ctx.js(`(() => { const r = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const st = r('#strip'), big = r('#hero .big'), wp = r('#hero .wpbar'), row = r('#h2h tbody tr'), tk = r('#ticker2');
    return { strip: st && Math.round(st.height), chip: r('#strip .mc') && Math.round(r('#strip .mc').height), bigBottom: big && Math.round(big.bottom), wpBottom: wp && Math.round(wp.bottom), firstRowTop: row && Math.round(row.top), firstRowBottom: row && Math.round(row.bottom), tickerTop: Math.round(tk.top), vh: innerHeight, chartOpen: !!document.getElementById('wpcv') }; })()`);
  ctx.log('FIRST SCREEN 1280x720', J(f));
  ck(ctx, 'strip is one compact row (<= 62 px incl. scrollbar)', f.strip <= 62, f.strip);
  ck(ctx, 'score, win chance and the whole first lineup row are above the ticker at 1280x720', f.wpBottom < f.tickerTop && f.firstRowBottom <= f.tickerTop, `row bottom ${f.firstRowBottom}, ticker top ${f.tickerTop}`);
  ck(ctx, 'win-chance chart is collapsed by default at 720 px high', f.chartOpen === false);
  // ---- multi-game density
  for (const [w, h] of [[1920, 1080], [1500, 940]]) {
    await ctx.resize(w, h); await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await ctx.send(L.liveN(ctx, 4)); await ctx.sleep(1800); await ctx.js('window.scrollTo(0,0)');
    const m = await ctx.js(`(() => { const tk = document.getElementById('ticker2').getBoundingClientRect().top; const cards = [...document.querySelectorAll('#games .gc.live')].map(e => e.getBoundingClientRect()); const hero = document.querySelector('#hero .big').getBoundingClientRect(); return { live: cards.length, fit: cards.filter(r => r.top >= 0 && r.bottom <= tk).length, heights: cards.map(r => Math.round(r.height)), multi: document.body.classList.contains('multi'), heroVisible: hero.bottom < tk, scrollbar: document.documentElement.scrollHeight > innerHeight }; })()`);
    ctx.log(`MULTI ${w}x${h}`, J(m));
    ck(ctx, `${w}x${h}: compact mode on and live cards visible without scrolling`, m.multi && m.fit >= (w >= 1900 ? 4 : 3) && m.heroVisible, J(m));
  }
  await ctx.js("localStorage.setItem('fl.multi','0')");
  // ---- overflow at 980x640 on every tab (two snapshots: live and all final)
  await ctx.resize(980, 640); await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1200);
  for (const [tab, id] of [['Matchup', '#nMatch'], ['Players', '#nPlayers'], ['Projections', '#nMarket'], ['Season', '#nSeason']]) {
    await ctx.click(id); await ctx.sleep(900);
    const o = await ctx.js(`({ doc: document.documentElement.scrollWidth, win: innerWidth, body: document.body.scrollWidth })`);
    ck(ctx, `no page-level horizontal overflow at 980x640: ${tab}`, o.doc <= o.win && o.body <= o.win, J(o));
  }
  await ctx.click('#nMatch');
  // ---- keyboard walkthrough at 1500x940
  await ctx.resize(1500, 940); await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1500);
  await ctx.js('document.activeElement && document.activeElement.blur(); window.scrollTo(0,0)');
  const toward = async (pred, max = 80) => { for (let i = 0; i < max; i++) { await L.key(ctx, 'Tab'); const x = await L.active(ctx); if (x && pred(x)) return x; } return null; };
  const chip = await toward(x => x.cls.startsWith('mc') && x.mu && !x.cls.includes('mine'));
  ck(ctx, 'Tab reaches a league matchup chip', !!chip, J(chip));
  const n0 = ctx.calls.filter(c => c.ch === 'focus').length; await L.key(ctx, 'Enter'); await ctx.sleep(200);
  const fc = ctx.calls.filter(c => c.ch === 'focus');
  ck(ctx, 'Enter on the chip focuses that matchup (IPC focus called with its team id)', fc.length === n0 + 1 && chip && String(fc[fc.length - 1].args[0]) === String(chip.mu), J(fc.slice(-1)));
  await ctx.send(L.live1(ctx)); await ctx.sleep(400);
  await ctx.js('document.activeElement.blur(); window.scrollTo(0,0)');
  const pl = await toward(x => x.cls.includes('lnk') && x.pid, 120);
  ck(ctx, 'Tab reaches a player name', !!pl, J(pl));
  await L.key(ctx, 'Enter'); await ctx.sleep(900);
  ck(ctx, 'Enter on a player opens the player page', await ctx.js(`!document.getElementById('vPlayers').classList.contains('hid') && !!document.querySelector('#vPlayers .bio')`));
  await ctx.click('#nMatch'); await ctx.sleep(300);
  await ctx.js("document.getElementById('bSet').focus()"); await L.key(ctx, 'Enter'); await ctx.sleep(700);
  const d = await ctx.js(`(() => { const m = document.querySelector('#modal .dlg'); return m ? { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), lab: m.getAttribute('aria-labelledby'), inside: m.contains(document.activeElement) } : null; })()`);
  ck(ctx, 'Settings is a labelled modal dialog and focus moved inside', d && d.role === 'dialog' && d.modal === 'true' && !!d.lab && d.inside, J(d));
  for (let i = 0; i < 30; i++) await L.key(ctx, 'Tab');
  ck(ctx, 'Tab stays trapped inside the dialog', await ctx.js(`document.querySelector('#modal .dlg').contains(document.activeElement)`));
  await L.key(ctx, 'Escape'); await ctx.sleep(300);
  ck(ctx, 'Esc closes Settings and focus returns to the Settings button', await ctx.js(`document.getElementById('modal').classList.contains('hid') && document.activeElement.id === 'bSet'`));
  await ctx.js("document.querySelector('.prop[data-tk]').focus()"); await L.key(ctx, 'Enter'); await ctx.sleep(900);
  ck(ctx, 'Enter on a prop chip opens the chart modal', await ctx.js(`!document.getElementById('modal').classList.contains('hid') && !!document.querySelector('#modal [aria-labelledby="mTitle"]')`));
  await L.key(ctx, 'Escape'); await ctx.sleep(300);
  ck(ctx, 'Esc closes the chart modal and focus returns to the prop chip', await ctx.js(`document.getElementById('modal').classList.contains('hid') && document.activeElement.matches('.prop[data-tk]')`));
  // theme switch
  const th = await ctx.js(`(() => { const b = document.getElementById('thFlip'); return [b.getAttribute('role'), b.getAttribute('aria-checked'), b.getAttribute('aria-label'), b.title].join(' | '); })()`);
  ctx.log('THEME SWITCH', th);
  // ---- section nav with a dragged order and scroll spy
  await ctx.js(`localStorage.setItem('fl.layout', JSON.stringify({ 'c-right': ['w-props', 'w-market'], 'c-left': ['w-lg', 'w-h2h', 'w-ins'] }))`); await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1500);
  await ctx.js(`document.querySelector('[data-sec="w-props"]').click()`); await ctx.sleep(4500);
  const sp = await ctx.js(`(() => { const t = document.getElementById('w-props').getBoundingClientRect().top; const on = document.querySelector('#secnav [aria-current]'); return { top: Math.round(t), on: on && on.dataset.sec, hh: getComputedStyle(document.documentElement).getPropertyValue('--hh') }; })()`);
  ck(ctx, 'section nav scrolls to Props with a dragged widget order and marks it current', sp.on === 'w-props' && sp.top < 260 && sp.top > 0, J(sp));
  await ctx.js("localStorage.removeItem('fl.layout')");
  // ---- reduced motion
  await ctx.js("localStorage.setItem('fl.motion','reduce')"); await ctx.reload(); await ctx.resize(1500, 940);
  const s = L.live1(ctx); await ctx.send(s); await ctx.sleep(600);
  const s2 = L.clone(s); s2.feed = [{ t: Date.now() - 1000, id: s.me.S[0].id, n: s.me.S[0].n, pos: 'WR', ab: 'SEA', head: '', d: 6, act: 20, tid: s.myId, team: s.me.name, tot: 110, oppName: s.op.name, oppTot: 100, mine: true, opp: false, play: 'Long pass, TOUCHDOWN', td: true }];
  s2.seq = (s.seq || 0) + 1; await ctx.send(s2); await ctx.sleep(1200);
  const rm = await ctx.js(`({ attr: document.documentElement.dataset.motion, anims: document.getAnimations().length, toast: !!document.querySelector('.celeb-toast'), celeb: !!document.querySelector('.celeb'), ticker: document.querySelectorAll('#ticker2 .tci').length, staticTicker: !!document.querySelector('#ticker2 .tview-static') })`);
  ck(ctx, 'reduced motion (switch): no running animations, a toast instead of the celebration, a static ticker', rm.attr === 'reduce' && rm.anims === 0 && rm.toast && !rm.celeb && rm.staticTicker && rm.ticker > 0, J(rm));
  await ctx.js("localStorage.removeItem('fl.motion')"); await ctx.reload();
  // OS setting through the devtools protocol
  const dbg = ctx.win.webContents.debugger; try { dbg.attach('1.3'); } catch {}
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1200);
  const os = await ctx.js(`({ attr: document.documentElement.dataset.motion, anims: document.getAnimations().length })`);
  ck(ctx, 'reduced motion (operating system setting): no running animations', os.attr === 'reduce' && os.anims === 0, J(os));
  await dbg.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await ctx.reload(); await ctx.send(L.live1(ctx)); await ctx.sleep(1200);
  ctx.log('animations running with motion allowed (for contrast):', await ctx.js('document.getAnimations().length'));
  ctx.log(bad ? 'FAILED ' + bad : 'ALL PASS'); ctx.log('console errors:', J(ctx.errors));
};
