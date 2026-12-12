// Market vs ESPN flags (disagree.js / acclog.js): the Projections tab list and scorecard, the lineup advice, the Free agents column and filter.
// Run with --snap=test/fixtures/snapshot-full.json. Everything asserted is read from the DOM.
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const s = ctx.base();
  const all = [...s.me.S, ...s.me.bn, ...s.op.S, ...s.op.bn];
  // a big flag on one of my starters, built from the numbers he already has
  const st = s.me.S.find(p => p.dis && !p.dis.flag);
  st.proj = st.mkt.mean - 4.3; st.dis = { d: 4.3, pct: 0.44, flag: 'up', big: true, thin: false, why: { label: 'Rec yds', kind: 'cont', mkt: 71, espn: 48, pts: 2.3 } };
  const bn = s.me.bn.find(p => p.dis && p.dis.flag);
  const b2 = s.me.bn.find(p => p !== bn), s2 = s.me.S.find(p => p !== st && p.g.state === 'PRE' && p.mkt);
  s.alerts.push({ lvl: 'warn', kind: 'mktswap', n: b2.n, pts: 16.5, over: s2.n, overPts: 13.3, slot: s2.slotName, d: 3.2, espnD: 0.4 });
  s.acc = { n: 46, mkt: 27, espn: 17, tie: 2, maeMkt: 5.1, maeEspn: 5.8, weeks: 3, flagged: { n: 9, mkt: 6, espn: 3, tie: 0 } };
  // free agents: one flagged up (big), one flagged up, one flagged down, one thin
  const pre = s.fa.rows.filter(x => x.state === 'PRE' && x.espn != null).slice(0, 4);
  const mk = (x, mean, q) => { x.mkt = { mean, floor: mean * 0.4, ceil: mean * 1.7, p10: mean * 0.4, p90: mean * 1.7, quality: q, cov: ['Rec yds', 'TD'], tdOnly: false, mktShare: 0.8, asOf: s.t }; x.best = mean; x.src = 'market'; };
  const dis = (x, flag, big, thin) => { const d = Math.round((x.mkt.mean - x.espn) * 10) / 10; x.dis = { d, pct: Math.round(Math.abs(d) / x.espn * 100) / 100, flag, big, thin }; };
  if (pre[0]) { mk(pre[0], pre[0].espn + 4.6, 'good'); dis(pre[0], 'up', true, false); }
  if (pre[1]) { mk(pre[1], pre[1].espn + 2.4, 'good'); dis(pre[1], 'up', false, false); }
  if (pre[2]) { mk(pre[2], Math.max(1, pre[2].espn - 2.6), 'good'); dis(pre[2], 'down', false, false); }
  if (pre[3]) { mk(pre[3], pre[3].espn + 5.2, 'thin'); dis(pre[3], null, false, true); }
  ctx.log('fa rows with both numbers', pre.length, 'players with dis', all.filter(p => p.dis).length);

  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await ctx.click('#thFlip');
    await ctx.click('#nMatch'); await ctx.send(s);
    await ctx.js("document.getElementById('insights').scrollIntoView({block:'center'})"); await ctx.sleep(300);
    ctx.log(theme, 'insights:', await ctx.text('#insights'));
    await ctx.shot(`advice-${theme}`);
    await ctx.click('#nMarket'); await ctx.send(s); await ctx.sleep(300);
    await ctx.js(`(() => { const r = [...document.querySelectorAll('[data-mkp]')].find(e => e.textContent.includes(${JSON.stringify(st.n)})); r && r.click(); })()`);
    await ctx.send(s); await ctx.sleep(300);
    ctx.log(theme, 'side:', (await ctx.text('.mk-side')).replace(/\s+/g, ' ').slice(0, 900));
    ctx.log(theme, 'dline:', await ctx.text('.dline'));
    await ctx.shot(`projections-${theme}`);
    await ctx.js("document.querySelector('.acc').scrollIntoView({block:'center'})"); await ctx.sleep(300);
    ctx.log(theme, 'scorecard:', (await ctx.text('.acc')).replace(/\s+/g, ' '));
    await ctx.shot(`scorecard-${theme}`);
    await ctx.click('#nFA'); await ctx.send(s); await ctx.sleep(300);
    await ctx.shot(`free-agents-${theme}`);
    await ctx.click('[data-fasort="dis"]'); await ctx.sleep(200);
    await ctx.shot(`free-agents-sorted-${theme}`);
    await ctx.click('[data-famh]'); await ctx.sleep(200);
    ctx.log(theme, 'market higher rows:', await ctx.count('tr.fa-r'), 'chips', await ctx.count('#vFA .dchip'));
    await ctx.shot(`free-agents-market-higher-${theme}`);
    await ctx.click('[data-famh]'); await ctx.click('[data-fasort="dis"]');
  }
  ctx.log('console errors:', JSON.stringify(ctx.errors));
};
