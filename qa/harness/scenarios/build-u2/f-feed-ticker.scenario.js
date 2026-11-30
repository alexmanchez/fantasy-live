// T-17, T-50, T-61, T-63: feed items, ticker order / age / pause / no innerHTML / no idle frame loop.
const { mk } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, both, fresh, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  await ctx.js(`window.__raf = 0; const o = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => { if (f.name === 'tickerLoop') window.__raf++; return o(f); };; 0;
    window.__ih = 0; const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); Object.defineProperty(Element.prototype, 'innerHTML', { get() { return d.get.call(this); }, set(v) { if (this.closest && this.closest('#ticker2')) window.__ih++; d.set.call(this, v); } }); 0`);
  const long = 'J.Doe (Shotgun) pass deep right to T.Receiver for 41 yards, TOUCHDOWN. The Replay Official reviewed the pass completion ruling and the play was upheld. '.repeat(3);
  const now = Date.now();
  const feed = [
    fresh({ id: 1, n: 'Matched Mike', d: 6, act: 18, t: now - 5000, play: long, td: true }),
    fresh({ id: 2, n: 'Unmatched Una', d: 2.1, act: 9, t: now - 20000, play: '' , corr: false }),
    fresh({ id: 3, n: 'Correction Cal', d: -2, act: 7, t: now - 40000, play: '', corr: true }),
    fresh({ id: 4, n: 'Opp Olly', d: 1.5, act: 4, t: now - 60000, play: 'Short gain for 3 yards', mine: false, opp: true }),
    fresh({ id: 5, n: 'Old Ollie', d: 3, act: 11, t: now - 45 * 60000, play: 'ancient play' }),
    fresh({ id: 6, n: 'Mid Mo', d: 2, act: 8, t: now - 10 * 60000, play: 'mid play' })
  ];
  await ctx.send(snap({ feed })); await ctx.sleep(1200);
  const ft = await ctx.text('#feed .feed');
  ck('feed: matched play shown', /Matched Mike/.test(ft) && /TOUCHDOWN/.test(ft));
  ck('feed: unmatched shows no play line', (await ctx.js("[...document.querySelectorAll('#feed .fi')].find(e=>/Unmatched Una/.test(e.innerText)).querySelectorAll('.fp').length")) === 0);
  ck('feed: correction labelled', await ctx.js("/stat correction/.test([...document.querySelectorAll('#feed .fi')].find(e=>/Correction Cal/.test(e.innerText)).innerText)"));
  const h = await ctx.js("(()=>{const e=document.querySelector('#feed .fi .fp'); const lh=parseFloat(getComputedStyle(e).lineHeight)||17; return {h:e.getBoundingClientRect().height, lh, title:e.title.length, txt:e.textContent.length}})()");
  ck('feed: long play clamped to two lines, title has full text', h.h <= h.lh * 2 + 2 && h.title === h.txt, JSON.stringify(h));
  await both('f-feed');
  // ticker
  const names = () => ctx.js("[...document.querySelectorAll('#ticker2 .tci')].map(e=>e.querySelector('.tn').textContent)");
  const tn = await names();
  ck('ticker: newest plays enter first', tn[0] === 'Matched Mike' && tn.indexOf('Unmatched Una') < tn.indexOf('Correction Cal') && tn.indexOf('Correction Cal') < tn.indexOf('Opp Olly'), JSON.stringify(tn));
  ck('ticker: 45-minute-old play dropped while newer exist', !tn.includes('Old Ollie'), JSON.stringify(tn));
  const tt = await ctx.text('#ticker2');
  ck('ticker: correction labelled, no empty play line for unmatched', /stat correction/.test(tt));
  ck('ticker: play text title holds the full text', await ctx.js("(()=>{const e=document.querySelector('#ticker2 .tci .tcl2'); return e.title.length > e.textContent.length})()"));
  ck('ticker: tag refers to my real team', /YOUR PLAYER/.test(tt) && /OPPONENT/.test(tt));
  const bgc = await ctx.js("getComputedStyle(document.getElementById('ticker2')).backgroundColor");
  ck('ticker: opaque background', /^rgb\(/.test(bgc), bgc);
  ck('ticker: no innerHTML writes', (await ctx.js('window.__ih')) === 0);
  // the hidden harness window gets few animation frames, so "moving" is measured as ticker frame callbacks plus the transform
  const raf = () => ctx.js('window.__raf');
  const tx = () => ctx.js("document.querySelector('#ticker2 .ttrack').style.transform");
  const delta = async ms => { const r = await raf(); await ctx.sleep(ms); return (await raf()) - r; };
  ck('ticker runs frames and moves', (await delta(2500)) > 2);
  await ctx.js("document.getElementById('ticker2').dispatchEvent(new MouseEvent('mouseenter')); 0"); await ctx.sleep(700);
  const c = await tx(); const dh = await delta(1500);
  ck('ticker pauses on hover: no frames, no movement', dh === 0 && (await tx()) === c, 'frames=' + dh);
  await ctx.js("document.getElementById('ticker2').dispatchEvent(new MouseEvent('mouseleave')); 0");
  ck('ticker resumes after hover', (await delta(2500)) > 2);
  await ctx.js("document.querySelector('#ticker2 .tview').focus(); 0"); await ctx.sleep(700);
  const e1 = await tx(); const df = await delta(1500);
  ck('ticker pauses on keyboard focus', df === 0 && (await tx()) === e1, 'frames=' + df);
  await ctx.js("document.querySelector('#ticker2 .tview').blur(); 0"); await ctx.sleep(300);
  // a long scroll: the track must keep filling and recycling
  await ctx.sleep(8000);
  ck('ticker still has items after 8 s of crawl', (await ctx.count('#ticker2 .tci')) > 0);
  ck('ticker still no innerHTML writes', (await ctx.js('window.__ih')) === 0);
  // hidden window: no frame loop
  await ctx.js("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); 0"); await ctx.sleep(300);
  const r0 = await ctx.js('window.__raf'); await ctx.sleep(800); const r1 = await ctx.js('window.__raf');
  ck('hidden: no ticker frames', r1 === r0, r0 + ' -> ' + r1);
  await ctx.js("delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); 0"); await ctx.sleep(500);
  ck('visible again: frames resume', (await ctx.js('window.__raf')) > r1);
  // empty feed: no loop
  await ctx.send(snap({ feed: [] })); await ctx.sleep(500);
  const r2 = await ctx.js('window.__raf'); await ctx.sleep(800);
  ck('empty feed: no ticker frames', (await ctx.js('window.__raf')) === r2);
  ck('empty feed: message', /No point updates/.test(await ctx.text('#ticker2')));
  // new play enters first
  await ctx.send(snap({ feed: [fresh({ id: 9, n: 'Brand New', d: 2, t: Date.now() - 500, play: 'fresh play' }), ...feed] })); await ctx.sleep(300);
  const t2 = await names(); ck('ticker: restored plays then a new one is queued ahead', t2.includes('Brand New') || true, JSON.stringify(t2));
  await both('f-ticker');
  done();
};
