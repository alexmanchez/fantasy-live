// Round 2 Breaker: localStorage corruption for every key the renderer uses.
module.exports = async ctx => {
  const L = require('./lib')(ctx);
  const { clone, live, sendP, txt } = L;
  const good = live();
  const keys = ['fl.tour', 'fl.celeb', 'fl.multi', 'fl.gc', 'fl.gameOrder', 'fl.layout', 'fl.theme', 'fl.motion', 'showWP'];
  const vals = ['', 'null', '{}', '[]', '5', '"x"', '{"a":', '<img src=x onerror=alert(1)>', '{"__proto__":{"polluted":1},"c-left":["w-h2h"]}', 'A'.repeat(200000), 'true', '[null,{},7]', '{"c-left":"w-h2h"}', '{"skin":"__proto__","players":"yes","c-left":[["w-h2h"]]}'];
  const bad = [];
  for (const k of keys) {
    const res = [];
    for (const v of vals) {
      await ctx.js("localStorage.clear()"); await ctx.js(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})`); if (k !== 'fl.tour') await ctx.js("localStorage.setItem('fl.tour','1')");
      ctx.errors.length = 0; await ctx.reload();
      await sendP(good, 250); await sendP(Object.assign(clone(good), { feed: [] }), 150);
      const e = [...new Set(ctx.errors.map(x => `${x.message.slice(0, 80)} @${x.src}:${x.line}`))];
      const st = await ctx.js("JSON.stringify({games:document.querySelectorAll('.gwrap').length,rows:document.querySelectorAll('#h2h tbody tr').length,theme:document.documentElement.getAttribute('data-theme'),motion:document.documentElement.getAttribute('data-motion'),multi:document.body.classList.contains('multi'),hero:/\\d+\\.\\d/.test(document.getElementById('hero').innerText),modal:!document.getElementById('modal').classList.contains('hid'),tour:!document.getElementById('tour').classList.contains('hid'),pollutedObj:({}).polluted===1})");
      const ok = e.length === 0 && JSON.parse(st).rows > 0 && JSON.parse(st).hero && !JSON.parse(st).pollutedObj;
      if (!ok) bad.push([k, v.slice(0, 30), e, st]);
      res.push(ok ? '.' : 'X');
    }
    ctx.log(`${k.padEnd(13)} ${res.join('')}`);
  }
  ctx.log('failures:', bad.length); for (const b of bad) ctx.log('  ', JSON.stringify(b));
  // storage unavailable: getItem/setItem throw (private window, blocked site data)
  await ctx.js("localStorage.clear()"); await ctx.js("localStorage.setItem('fl.tour','1')");
  const r = await ctx.js(`(async()=>{const s=Storage.prototype,g=s.getItem,st=s.setItem,rm=s.removeItem;s.getItem=function(){throw new Error('blocked')};s.setItem=function(){throw new Error('quota')};s.removeItem=function(){throw new Error('blocked')};
    try{const m=await import('./src/renderer/celebrations.js');const o=m.getCelebMode();m.setCelebMode('mine');const mo=await import('./src/renderer/motion.js');mo.setMotionPref(true);return {celeb:o,motion:mo.motionPref()}}catch(e){return {err:e.message}}finally{s.getItem=g;s.setItem=st;s.removeItem=rm}})()`);
  ctx.log('storage throws: celeb/motion helpers ->', JSON.stringify(r));
  ctx.log('done errors', ctx.errors.length, JSON.stringify([...new Set(ctx.errors.map(e => e.message.slice(0, 100)))].slice(0, 6)));
  await ctx.js("localStorage.clear()");
};
