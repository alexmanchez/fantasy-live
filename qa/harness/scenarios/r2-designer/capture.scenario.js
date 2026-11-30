// Round 2 capture. Env: SZ=1500x940 TH=dark|light PART=a|b
// part a: matchup variants (live1 / live4 compact / live4 full cards / all final); part b: other tabs and states
const L = require('./lib.js');
module.exports = async ctx => {
  const [W, H] = (process.env.SZ || '1500x940').split('x').map(Number), th = process.env.TH || 'dark', part = process.env.PART || 'a';
  const tag = `${W}-${th}-`; const log = [];
  await ctx.resize(W, H);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const shot = async (name, o) => { await ctx.sleep(1100); const f = await ctx.shot(tag + name, o); const t = await L.theme(ctx); log.push(`${f} theme=${t} vp=${await ctx.js('innerWidth+"x"+innerHeight')}`); if (t !== th) throw new Error('theme mismatch ' + f); };
  await L.setTheme(ctx, th);
  const reset = () => ctx.js('window.scrollTo(0,0)');
  if (part === 'a') {
    await ctx.send(L.live1(ctx)); await ctx.sleep(3000); await reset(); await shot('01-live1');
    await shot('02-live1-full', { full: true }); await reset();
    await ctx.js("localStorage.setItem('fl.multi','1')"); await ctx.reload(); await L.setTheme(ctx, th);
    await ctx.send(L.four(ctx)); await ctx.sleep(3000); await reset(); await shot('03-live4-compact'); await shot('03b-live4-compact-full', { full: true }); await reset();
    await ctx.js("localStorage.setItem('fl.multi','0')"); await ctx.reload(); await L.setTheme(ctx, th);
    await ctx.send(L.four(ctx)); await ctx.sleep(3000); await reset(); await shot('04-live4-normal'); await shot('04b-live4-normal-full', { full: true }); await reset();
    await ctx.send(L.allFinal(ctx)); await ctx.sleep(2000); await reset(); await shot('05-allfinal'); await shot('05b-allfinal-full', { full: true }); await reset();
  } else {
    await ctx.send(L.live1(ctx)); await ctx.sleep(3000);
    await ctx.click('#nPlayers'); await ctx.sleep(900); await shot('06-players');
    await ctx.js(`(()=>{const i=document.getElementById('pfQ'); i.value='a'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await ctx.click('[data-pf="live"]'); await ctx.sleep(500); await shot('06b-players-live-search');
    await ctx.click('[data-pf="all"]'); await ctx.js(`(()=>{const i=document.getElementById('pfQ'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await ctx.click('.pcard'); await ctx.sleep(2500); await shot('07-player'); await shot('07b-player-full', { full: true });
    await ctx.click('#nMarket'); await ctx.sleep(2000); await shot('08-projections'); await shot('08b-projections-full', { full: true });
    await ctx.click('#nSeason'); await ctx.sleep(2000); await shot('09-season'); await shot('09b-season-full', { full: true });
    await ctx.click('#nMatch'); await ctx.sleep(600); await reset();
    await ctx.click('#bSet'); await ctx.sleep(900); await shot('10-settings');
    await ctx.js(`(()=>{const d=document.querySelector('.dlg'); d.scrollTop=d.scrollHeight; const m=document.getElementById('modal'); m.scrollTop=m.scrollHeight;})()`); await ctx.sleep(300); await shot('10b-settings-scrolled');
    await ctx.click('#sCancel'); await ctx.sleep(300);
    const tk = await ctx.js("(()=>{const e=document.querySelector('.prop[data-tk]');return e?e.dataset.tk:null})()");
    if (tk) { await ctx.click('.prop[data-tk]'); await ctx.sleep(2000); await shot('11-chartmodal'); await L.key(ctx, 'Escape'); await ctx.sleep(300); } else log.push('NO prop[data-tk]');
    // welcome, picker
    await ctx.send(L.fixture(ctx, 'snapshot-signedout.json')); await ctx.sleep(1200); await shot('12-welcome');
    await ctx.send(L.fixture(ctx, 'snapshot-needteam.json')); await ctx.sleep(1200); await shot('13-teampicker');
    // tour
    await ctx.js("localStorage.removeItem('fl.tour')"); await ctx.reload(); await L.setTheme(ctx, th); await ctx.send(L.live1(ctx)); await ctx.sleep(1500); await shot('14-tour');
    await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload(); await L.setTheme(ctx, th);
    // viewing
    const v = L.live1(ctx); v.focusId = v.op.id; await ctx.send(v); await ctx.sleep(1500); await shot('15-viewing');
    // status popover
    await ctx.send(L.live1(ctx)); await ctx.sleep(1000); await ctx.click('#srcBtn'); await ctx.sleep(500); await shot('16-statuspop'); await ctx.click('#srcBtn');
    // stale
    const st = L.live1(ctx); st.stale = true; st.sources.espn = { ok: false, lastOk: Date.now() - 95000, err: 'HTTP 503', backoff: true }; st.sources.kalshi = { ok: true, lastOk: Date.now() - 50000, err: null, backoff: true }; await ctx.send(st); await ctx.sleep(1200); await shot('17-stale');
    await ctx.click('#srcBtn'); await ctx.sleep(500); await shot('17b-stale-pop'); await ctx.click('#srcBtn');
    // error banner
    const er = L.live1(ctx); er.errors = ['ESPN fantasy request failed: HTTP 429', 'Kalshi: timeout']; await ctx.send(er); await ctx.sleep(1200); await shot('18-errorbanner');
    const er2 = L.fixture(ctx, 'snapshot-error.json'); await ctx.send(er2); await ctx.sleep(1200); await shot('18b-error-auth');
  }
  ctx.log(log.join('\n')); ctx.log('console errors', JSON.stringify(ctx.errors));
};
