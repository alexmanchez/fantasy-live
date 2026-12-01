const { L, init, stamp } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  await ctx.send(stamp(L.live1(ctx))); await ctx.sleep(700);
  const info = () => ctx.js(`(()=>{const n=document.getElementById('secnav');const line=n.getBoundingClientRect().bottom+24;const o={};for(const id of ['w-h2h','w-market','mk-chart','w-props','w-lg']){const e=document.getElementById(id);const r=e.getBoundingClientRect();o[id]=[Math.round(r.top),Math.round(r.bottom)]}return {line:Math.round(line),sy:Math.round(scrollY),cur:(document.querySelector('#secnav [aria-current]')||{dataset:{}}).dataset.sec,o}})()`);
  for (const id of ['w-market', 'w-lg']) {
    await ctx.js(`window.scrollTo(0,0)`); await ctx.sleep(400);
    await ctx.js(`document.querySelector('#secnav [data-sec="${id}"]').click()`);
    for (let i = 0; i < 6; i++) { await ctx.sleep(500); ctx.log(id, i, JSON.stringify(await info())); }
  }
};
