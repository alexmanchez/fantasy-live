module.exports = async ctx => {
  const B = ctx.base(); B.t = Date.now(); await ctx.send(B); await ctx.sleep(500);
  const r = await ctx.js(`new Promise(res=>{let n=0;const t0=performance.now();function f(){n++; if(performance.now()-t0<1000) requestAnimationFrame(f); else res({n, vis:document.visibilityState, off:TK.off, running:TK.running});} requestAnimationFrame(f); setTimeout(()=>res({n,timeout:1,vis:document.visibilityState,off:TK.off}),2500);})`);
  ctx.log('raf in 1s', JSON.stringify(r));
};
