// BR2-10 header at 980 signed out, DS2-03/04 strip names, legend and shape labels, DS2-08 section nav, DS-02 chart default, DS-23 hit heights,
// BR2-13 escaped ids, BR-25 Projections history. Run with --show (the nav check needs real scrolling).
const { L, U2, ok, done, init, clone, stamp } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  const rects = sel => ctx.js(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.offsetParent!==null).map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom),(e.id||e.className||e.tagName).toString().slice(0,20)]})`);
  const hit = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;

  // BR2-10 header: no two header controls overlap, and the page does not scroll sideways
  for (const th of ['dark', 'light']) {
    await L.setTheme(ctx, th);
    for (const [w, h, fx] of [[980, 640, 'snapshot-signedout.json'], [1100, 700, 'snapshot-signedout.json'], [980, 640, 'snapshot-live.json'], [1280, 720, 'snapshot-signedout.json']]) {
      await ctx.resize(w, h); await ctx.send(fx === 'snapshot-live.json' ? stamp(L.live1(ctx)) : stamp(L.fixture(ctx, fx))); await ctx.sleep(600);
      const els = await rects('.top .brand > *:not(.nav):not(.sep), .top .nav .seg, .top .actions > *');
      const bad = []; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (hit(els[i], els[j])) bad.push([els[i][4], els[j][4]]);
      const pg = await ctx.js('[document.documentElement.scrollWidth, document.documentElement.clientWidth]');
      ok(ctx, `BR2-10 ${th} ${w}x${h} ${fx.replace('snapshot-', '').replace('.json', '')}: no overlapping header controls, no sideways scroll`, !bad.length && pg[0] <= pg[1], { bad: bad.slice(0, 3), pg });
      if (w === 980 && fx.includes('signedout')) { await ctx.sleep(900); await ctx.shot(`06-header-980-${th}`); }
    }
  }
  await L.setTheme(ctx, 'dark');

  // DS2-03 / DS2-04 the strip
  await ctx.resize(1920, 1080);
  const s = stamp(L.live1(ctx));
  const LONG = 'The Extraordinarily Long Fantasy Team Name Number ';
  s.league = s.league.slice(0, 3); s.league[1].h.name = LONG + 'One'; s.league[1].a.name = LONG + 'Two'; s.league[1].h.ab = 'ONE'; s.league[2].h.name = LONG + 'Three'; s.league[2].a.name = LONG + 'Four';
  await ctx.send(s); await ctx.sleep(700);
  const strip = await ctx.js(`(()=>{const cs=[...document.querySelectorAll('#strip .mc')]; return {n:cs.length, titles:cs.map(c=>c.title), texts:cs.map(c=>c.querySelector('.mc-tms').textContent.replace(/\\s+/g,' ').trim()), shapes:[...document.querySelectorAll('#strip .mc .mc-st')].map(e=>e.getAttribute('aria-label')), legend:!!document.querySelector('#strip .mc-leg'), legTxt:(document.querySelector('#strip .mc-leg')||{}).textContent, over:document.getElementById('strip').scrollWidth>document.getElementById('strip').clientWidth}})()`);
  ok(ctx, 'DS2-03 chip title holds both full names and both scores', strip.titles[1].includes(LONG + 'One') && strip.titles[1].includes(LONG + 'Two') && /\d+\.\d/.test(strip.titles[1]), strip.titles[1]);
  ok(ctx, 'DS2-03 a very long name falls back to the abbreviation when there is one', strip.texts[1].startsWith('ONE') && !strip.texts[1].includes('Extraordinarily Long Fantasy Team Name Number One'), strip.texts[1]);
  ok(ctx, 'DS2-04 each status shape has words in its aria-label', strip.shapes.every(x => ['live', 'final', 'upcoming'].includes(x)) && strip.shapes.length === 3, strip.shapes);
  ok(ctx, 'DS2-04 legend shown with room (3 chips at 1920)', strip.legend && /live/.test(strip.legTxt) && /final/.test(strip.legTxt) && /upcoming/.test(strip.legTxt) && !strip.over, strip);
  await ctx.sleep(900); await ctx.shot('06-strip-long-names');
  await ctx.resize(1280, 720); await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(600);
  ok(ctx, 'DS2-04 legend hidden when the strip has no room (12 chips at 1280)', !(await ctx.js(`!!document.querySelector('#strip .mc-leg')`)));
  await ctx.resize(1920, 1080); await ctx.sleep(500);

  // DS-02 chart default by window height, explicit choice wins
  await ctx.js(`localStorage.removeItem('showWP')`); await ctx.resize(1500, 940); await ctx.reload(); await ctx.sleep(400);
  await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(600);
  ok(ctx, 'DS-02 940 px high: win-chance chart collapsed by default', !(await ctx.js(`!!document.getElementById('wpcv')`)) && /Show chart/.test(await ctx.text('#tWP')));
  await ctx.click('#tWP'); await ctx.sleep(400);
  ok(ctx, 'DS-02 explicit Show chart opens it and is remembered', (await ctx.js(`!!document.getElementById('wpcv')`)) && (await ctx.js(`localStorage.getItem('showWP')`)) === '1');
  await ctx.reload(); await ctx.sleep(400); await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(600);
  ok(ctx, 'DS-02 after reload still open at 940 (choice wins)', await ctx.js(`!!document.getElementById('wpcv')`));
  await ctx.click('#tWP'); await ctx.js(`localStorage.removeItem('showWP')`);
  await ctx.resize(1500, 1100); await ctx.reload(); await ctx.sleep(400); await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(600);
  ok(ctx, 'DS-02 1100 px high: open by default', await ctx.js(`!!document.getElementById('wpcv')`));
  await ctx.js(`localStorage.removeItem('showWP')`);

  // DS-23 hit heights
  await ctx.resize(1500, 940); await ctx.reload(); await ctx.sleep(400); await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(700);
  const hh = await ctx.js(`(()=>{const q=s=>[...document.querySelectorAll(s)].filter(e=>e.offsetParent!==null).map(e=>({h:Math.round(e.getBoundingClientRect().height*10)/10, fs:getComputedStyle(e).fontSize})); return {lnk:q('.lnk'), mkl:q('.mkl'), rowH:Math.round(document.querySelector('#h2h tbody tr').getBoundingClientRect().height)}})()`);
  ok(ctx, 'DS-23 player-name links are at least 28 px high', hh.lnk.length > 0 && hh.lnk.every(x => x.h >= 28), { n: hh.lnk.length, min: Math.min(...hh.lnk.map(x => x.h)), fs: [...new Set(hh.lnk.map(x => x.fs))] });
  ok(ctx, 'DS-23 "Market x" buttons are at least 28 px high', hh.mkl.length > 0 && hh.mkl.every(x => x.h >= 28), { n: hh.mkl.length, min: Math.min(...hh.mkl.map(x => x.h)), fs: [...new Set(hh.mkl.map(x => x.fs))] });
  ctx.log('lineup first row height', hh.rowH);

  // DS2-08 section nav follows the click, then the scroll position
  for (const reduce of [false, true]) {
    await ctx.js(reduce ? `localStorage.setItem('fl.motion','reduce')` : `localStorage.removeItem('fl.motion')`); await ctx.reload(); await ctx.sleep(400);
    await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(700);
    const ids = await ctx.js(`[...document.querySelectorAll('#secnav [data-sec]')].map(b=>b.dataset.sec)`);
    const cur = () => ctx.js(`(document.querySelector('#secnav [aria-current]')||{dataset:{}}).dataset.sec`);
    const seq = ['mk-chart', 'w-lg', 'w-h2h', 'w-props', 'w-market'];
    const res = [];
    for (const id of seq.filter(x => ids.includes(x))) {
      await ctx.js(`window.scrollTo(0,0)`); await ctx.sleep(300);
      await ctx.js(`document.querySelector('#secnav [data-sec="${id}"]').click()`); await ctx.sleep(reduce ? 900 : 2200);
      res.push([id, await cur()]);
    }
    ok(ctx, `DS2-08 ${reduce ? 'reduced motion' : 'smooth scroll'}: the pill stays on what was clicked`, res.every(r => r[0] === r[1]), res);
    // then it follows the scroll position
    await ctx.js(`window.scrollTo(0,0)`); await ctx.sleep(500);
    const y = await ctx.js(`document.getElementById('w-props').getBoundingClientRect().top + scrollY - 200`);
    await ctx.js(`window.scrollTo(0,${y})`); await ctx.sleep(1200);
    const c2 = await cur(); ok(ctx, `DS2-08 ${reduce ? 'reduced' : 'smooth'}: after scrolling by hand the pill follows the position`, ['w-props', 'w-market', 'mk-chart'].includes(c2), c2);
  }
  await ctx.js(`localStorage.removeItem('fl.motion')`);

  // BR2-13 ids and abbreviations are escaped
  await ctx.reload(); await ctx.sleep(400);
  const x = stamp(L.live1(ctx));
  const g0 = x.games.find(g => g.mine);
  g0.id = '1"><b id="inj1">'; g0.away.ab = 'LV<b id="inj2">';
  x.me.S[0].id = '7"><i id="inj3">';
  x.feed = [{ t: Date.now() - 1000, id: 5, n: 'P', pos: 'RB', ab: 'DAL', head: '', d: 1, act: 1, tid: '9"><u id="inj4">', team: 'A', tot: 1, oppName: 'B', oppTot: 1, mine: true, opp: false, play: 'x' }];
  await ctx.send(x); await ctx.sleep(800);
  await ctx.click('#nPlayers'); await ctx.sleep(500); await ctx.click('#nMarket'); await ctx.sleep(500); await ctx.click('#nMatch'); await ctx.sleep(300);
  const inj = await ctx.js(`['inj1','inj2','inj3','inj4'].filter(i=>document.getElementById(i))`);
  ok(ctx, 'BR2-13 markup in id / gid / ab / tid is not turned into elements', inj.length === 0, inj);

  // BR-25 Projections history: a point only when mean, P10 or P90 changes
  await ctx.reload(); await ctx.sleep(400);
  const base = stamp(L.live1(ctx));
  const live = s => { const p = [...s.me.S, ...s.op.S].find(q => q.mkt); return p; };
  await ctx.send(base); await ctx.click('#nMarket'); await ctx.sleep(600);
  for (let i = 0; i < 5; i++) { const s2 = stamp(clone(base)); live(s2).live += 0.1 * (i + 1); await ctx.send(s2); await ctx.sleep(250); }
  const empty = await ctx.js(`!!document.querySelector('#vMarket .nodata')`);
  ok(ctx, 'BR-25 ESPN-only changes add no history point', empty);
  const s3 = stamp(clone(base)); live(s3).mkt.mean += 0.4; live(s3).mkt.floor += 0.2; await ctx.send(s3); await ctx.sleep(400);
  const s4 = stamp(clone(base)); live(s4).mkt.mean += 0.9; await ctx.send(s4); await ctx.sleep(500);
  ok(ctx, 'BR-25 a mean change adds points and the chart appears', !(await ctx.js(`!!document.querySelector('#vMarket .nodata')`)));
  done(ctx);
};
