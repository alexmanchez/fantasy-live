// DS2-01 the projected-standings table fits without horizontal scroll (1500x940, 1280x720, 1920x1080), CM2-05 a 60-character unbroken team name
// ellipsises in the schedule card and the bracket (no page overflow at 1500 and 980 wide), and the footnote wording. Both themes are looked at.
const { L, ok, done, init, clone, stamp } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  const season = async (name, long) => {
    const s = stamp(L.live1(ctx));
    if (long) {
      const id = String(s.season.bracket.seeds[1]), nm = 'W'.repeat(60);
      s.season.names[id] = nm; for (const r of s.season.standings) if (String(r.id) === id) r.name = nm;
      for (const m of s.league || []) for (const t of [m.h, m.a]) if (String(t.id) === id) t.name = nm;
      for (const r of s.standings || []) if (String(r.id) === id) r.name = nm;
    }
    await ctx.send(s); await ctx.click('#nSeason'); await ctx.sleep(500);
  };
  const measure = () => ctx.js(`(()=>{
    const card=[...document.querySelectorAll('#vSeason .card')].find(c=>/Projected final standings/.test(c.querySelector('.h').textContent));
    const sc=card.querySelector('.tscroll'); const ths=[...card.querySelectorAll('thead th')].map(t=>({t:t.textContent.trim(), r:Math.round(t.getBoundingClientRect().right)}));
    const bar=sc.getBoundingClientRect();
    return {scrollW:sc.scrollWidth, clientW:sc.clientWidth, titleVisible:ths.length&&ths[ths.length-1].t==='Title'&&ths[ths.length-1].r<=bar.right+1, cols:ths.map(x=>x.t).join('|'), pageW:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth}})()`);
  for (const th of ['dark', 'light']) {
    await L.setTheme(ctx, th);
    for (const [w, h] of [[1500, 940], [1280, 720], [1920, 1080]]) {
      await ctx.resize(w, h); await season('s'); await ctx.js('window.scrollTo(0,0)');
      const m = await measure();
      ok(ctx, `DS2-01 ${th} ${w}x${h}: projected table fits, Title visible, no page scroll`, m.scrollW <= m.clientW && m.titleVisible && m.pageW <= m.vw && /Title$/.test(m.cols), m);
      if (w !== 1920) await ctx.shot(`05-season-${th}-${w}`);
    }
  }
  await L.setTheme(ctx, 'dark');
  for (const w of [1500, 980]) {
    await ctx.resize(w, w === 1500 ? 940 : 640); await season('long', true);
    const m = await ctx.js(`({pageW:document.documentElement.scrollWidth, vw:document.documentElement.clientWidth, schedClipped:[...document.querySelectorAll('.schtbl .ell')].some(e=>e.scrollWidth>e.clientWidth), bracketClipped:[...document.querySelectorAll('.bt .ell')].some(e=>e.scrollWidth>e.clientWidth)})`);
    ok(ctx, `CM2-05 60-character name at ${w}: no page overflow, names ellipsise in the schedule and the bracket`, m.pageW <= m.vw && m.schedClipped && m.bracketClipped, m);
    await ctx.shot(`05-season-long-${w}`, { full: true });
  }
  await ctx.resize(1500, 940); await season('foot');
  const foot = await ctx.text('#vSeason .foot');
  ok(ctx, 'footnote injury sentence', /Players listed out miss this week only; players on IR or suspended miss the rest of the season\./.test(foot) && !/players who are out, suspended or on IR removed/.test(foot), (foot.match(/Players listed[^.]*\./) || [])[0]);
  done(ctx);
};
