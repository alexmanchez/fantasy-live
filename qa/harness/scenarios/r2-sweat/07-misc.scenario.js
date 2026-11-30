// Long play text in the celebration card (SW-18), status dots for backoff / stale / down, "No data" state.
const { mk } = require('../build-u2/lib');
module.exports = async ctx => {
  const { snap, fresh } = mk(ctx);
  const R = (n, v) => ctx.log(n.padEnd(52), JSON.stringify(v));
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  await ctx.send(snap({ feed: [] })); await ctx.sleep(300);
  const long = 'J.Cook up the middle for 5 yards, TOUCHDOWN. '.repeat(10);
  await ctx.send(snap({ feed: [fresh({ id: 5001, d: 6, play: long, td: true })] })); await ctx.sleep(900);
  R('celebration paragraph (450 chars) height px / lines', await ctx.js(`(()=>{const p=document.querySelector('.celeb .cpts p'); if(!p) return null; const cs=getComputedStyle(p); return {h:Math.round(p.getBoundingClientRect().height), lines:Math.round(p.getBoundingClientRect().height/parseFloat(cs.lineHeight)), clamp:cs.webkitLineClamp}})()`));
  await ctx.shot('07-long-celeb'); await ctx.js(`document.querySelector('.celeb').click()`); await ctx.sleep(700);
  const now = Date.now();
  const src = (o) => ({ ok: true, lastOk: now, err: null, backoff: false, ...o });
  await ctx.send(snap({ feed: [], sources: { espn: src(), nfl: src({ lastOk: now - 45000 }), kalshi: src({ backoff: true, ok: false, err: 'Kalshi is limiting requests (429)' }), pm: src({ ok: false, err: 'Polymarket timed out', lastOk: now - 600000 }) } })); await ctx.sleep(600);
  R('dots', await ctx.js(`[...document.querySelectorAll('#srcStatus .sd')].map(e=>e.className+' | '+e.getAttribute('title'))`));
  R('banner/errors text', await ctx.js(`(document.querySelector('#err, .errbar, .banner')||{}).textContent||null`));
  await ctx.shot('07-status');
  await ctx.sleep(16500);
  R('after 16.5 s with no snapshots: #upd', await ctx.js(`document.querySelector('#upd').textContent`));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
