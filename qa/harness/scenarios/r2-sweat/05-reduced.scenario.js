// Reduced motion (manual switch fl.motion=reduce): celebrations become toasts, ticker static, running CSS animations, plus ticker behaviour normal mode.
const { mk } = require('../build-u2/lib');
const { four, stamp } = require('./lib');
module.exports = async ctx => {
  const { snap, fresh } = mk(ctx);
  const R = (n, v) => ctx.log(n.padEnd(58), JSON.stringify(v));
  for (const mode of ['normal', 'reduce']) {
    await ctx.js(`localStorage.setItem('fl.tour','1'); ${mode === 'reduce' ? "localStorage.setItem('fl.motion','reduce')" : "localStorage.removeItem('fl.motion')"}`); await ctx.reload(); await ctx.sleep(400);
    await ctx.resize(1920, 1080);
    let id = 700; const F = o => fresh({ id: ++id, t: Date.now() - 1000 - id, ...o });
    const s0 = four(ctx); stamp(s0); s0.feed = []; await ctx.send(s0); await ctx.sleep(500);
    const items = [F({ n: 'Old A', d: 2.0, play: 'A.Old rush for 9 yards', t: Date.now() - 40 * 60000 }), F({ n: 'Mid B', d: 3.0, play: 'B.Mid pass complete for 20 yards', t: Date.now() - 600000 }), F({ n: 'New C', d: 6, play: 'C.New 20 yd TOUCHDOWN', td: true, t: Date.now() - 2000 })];
    const s1 = four(ctx); stamp(s1); s1.feed = items.slice().sort((a, b) => b.t - a.t); await ctx.send(s1); await ctx.sleep(1500);
    R(mode + ': html data-motion', await ctx.js(`document.documentElement.dataset.motion||null`));
    R(mode + ': celebration element', await ctx.js(`({celeb:document.querySelectorAll('.celeb').length, toast:document.querySelectorAll('.celeb-toast').length, toastText:(document.querySelector('.celeb-toast')||{}).textContent})`));
    R(mode + ': running animations (document.getAnimations)', await ctx.js(`(()=>{const a=document.getAnimations(); const by={}; for(const x of a){const n=(x.animationName||x.constructor.name)+'@'+((x.effect&&x.effect.target&&x.effect.target.className&&x.effect.target.className.baseVal!==undefined?x.effect.target.className.baseVal:(x.effect&&x.effect.target&&x.effect.target.className))||'').toString().split(' ')[0]; by[n]=(by[n]||0)+1;} return {total:a.length, by}})()`));
    R(mode + ': ticker', await ctx.js(`(()=>{const t=document.querySelector('#ticker2'); const tr=t.querySelector('.ttrack'); return {items:t.querySelectorAll('.tci').length, static:!!t.querySelector('.tview-static'), transform:tr&&tr.style.transform, order:[...t.querySelectorAll('.tci .tn')].map(e=>e.textContent)}})()`));
    await ctx.sleep(3000);
    R(mode + ': ticker 3 s later', await ctx.js(`(()=>{const tr=document.querySelector('#ticker2 .ttrack'); return {transform:tr&&tr.style.transform, order:[...document.querySelectorAll('#ticker2 .tci .tn')].map(e=>e.textContent)}})()`));
    await ctx.shot('05-' + mode + '-top');
    if (mode === 'reduce') { await ctx.js(`document.querySelector('.celeb-toast')&&document.querySelector('.celeb-toast').click()`); await ctx.sleep(300); R('reduce: toast after click', await ctx.count('.celeb-toast')); }
  }
  ctx.log('errors', JSON.stringify(ctx.errors));
};
