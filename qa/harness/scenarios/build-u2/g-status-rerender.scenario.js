// T-09 display half, DS-19: source status indicator + popover, "No data" state; no re-render when only seq/t/lastOk change.
const { mk, src } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, both, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const cls = () => ctx.js("[...document.querySelectorAll('#srcBtn .sd')].map(e=>e.className.replace('sd ','')).join(',')");
  const titles = () => ctx.js("[...document.querySelectorAll('#srcBtn .sd')].map(e=>e.title)");
  await ctx.send(snap()); await ctx.sleep(300);
  ck('all four green', (await cls()) === 'ok,ok,ok,ok', await cls());
  ck('labels', /ESPN\s*NFL\s*Kalshi\s*Polymarket/.test((await ctx.text('#srcBtn')).replace(/\n/g, ' ')));
  ck('titles say Last updated Ns ago', (await titles()).every(t => /^Last updated \d+s ago$/.test(t)), JSON.stringify(await titles()));
  const now = Date.now();
  await ctx.send(snap({ sources: { espn: src({ ok: false, lastOk: now - 90000, err: 'ESPN is not responding' }), nfl: src({ backoff: true }), kalshi: src({ lastOk: now - 45000 }), pm: src() } })); await ctx.sleep(300);
  ck('red / amber (backoff) / amber (45 s) / green', (await cls()) === 'bad,warn,warn,ok', await cls());
  ck('red title holds the error text', /ESPN is not responding/.test((await titles())[0]), (await titles())[0]);
  await ctx.click('#srcBtn'); await ctx.sleep(200);
  const pop = await ctx.text('#srcPop');
  ck('popover lists four sources with times and errors', (await ctx.count('#srcPop .srcrow')) === 4 && /ESPN is not responding/.test(pop) && /Last updated [12]m ago/.test(pop) && /slow down/.test(pop), pop.replace(/\n/g, ' | '));
  await both('g-status-popover');
  if (!(await ctx.exists('#srcPop'))) await ctx.click('#srcBtn');
  await ctx.click('#srcBtn'); await ctx.sleep(150);
  ck('click toggles popover closed', !(await ctx.exists('#srcPop')));
  await ctx.click('#srcBtn'); await ctx.js("document.body.click(); 0"); await ctx.sleep(150);
  ck('click outside closes popover', !(await ctx.exists('#srcPop')));
  // relative times update once a second without a snapshot
  await ctx.send(snap()); await ctx.sleep(300);
  const t1 = (await titles())[0]; await ctx.sleep(3100); const t2 = (await titles())[0];
  ck('title time advances on its own', t1 !== t2, t1 + ' -> ' + t2);
  // no data: stop sending
  ck('no "No data" text while healthy', (await ctx.text('#upd')) === '');
  await ctx.sleep(14000);
  ck('"No data for N seconds" after 15+ s of silence', /^No data for \d+ seconds$/.test(await ctx.text('#upd')), await ctx.text('#upd'));
  await ctx.shot('g-nodata');
  await ctx.send(snap()); await ctx.sleep(1300);
  ck('clears when data returns', (await ctx.text('#upd')) === '');

  // no full re-render on seq-only change
  await ctx.send(snap({ feed: [] })); await ctx.sleep(600);
  await ctx.js(`window.__mut = []; window.__mo = new MutationObserver(ms => { for (const m of ms) { const n = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (n && !n.closest('#srcStatus, #upd, #ticker2')) window.__mut.push((n.id || n.className || n.tagName) + ':' + m.type); } }); window.__mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); 0`);
  const s0 = snap({ feed: [] });
  for (let i = 0; i < 10; i++) { const s = JSON.parse(JSON.stringify(s0)); s.seq = s0.seq + i + 1; s.t = Date.now(); s.buildMs = 5 + i; for (const k of Object.keys(s.sources)) s.sources[k].lastOk = Date.now(); await ctx.send(s); await ctx.sleep(120); }
  const mut = await ctx.js('window.__mut');
  ck('10 identical snapshots with rising seq: zero DOM mutations outside the status indicator', mut.length === 0, JSON.stringify(mut.slice(0, 10)));
  const s2 = JSON.parse(JSON.stringify(s0)); s2.seq += 50; s2.me.act += 1; await ctx.send(s2); await ctx.sleep(300);
  ck('a real change does re-render (observer works)', (await ctx.js('window.__mut.length')) > 0);
  done();
};
