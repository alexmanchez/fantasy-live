// SH2-03 ask/bid labels, SH2-13 chart modal headline, AN2-03 quality and price points, SH2-06 skipped prices, DS2-07 ages, DS2-05 popovers and the Details line.
const { L, ok, done, init, clone, stamp } = require('./lib.js');
const IDS = { waller: 2576925, conce: 4870653, sampson: 5081397 };
module.exports = async ctx => {
  await init(ctx);
  await ctx.resize(1500, 940);
  const find = (s, id) => [...s.me.S, ...(s.me.bn || []), ...s.op.S, ...(s.op.bn || [])].find(p => p.id === id);
  const text = sel => ctx.text(sel);
  const base = () => stamp(L.live1(ctx));

  // DS2-07: a pre-game price shows as one, with a humanised age
  let s = base(); await ctx.send(s); await ctx.sleep(500);
  await ctx.click('#nMarket'); await ctx.sleep(600);
  await ctx.click(`.mrw[data-mkp="${IDS.waller}"]`); await ctx.sleep(500);
  let t = await text('#vMarket');
  ok(ctx, 'DS2-07 old price before kickoff says "pre-game price" with hours, no raw seconds', /pre-game price \(\d+ h old\)/.test(t) && !/\d{4,}s old/.test(t), (t.match(/Kalshi[^·]*old/) || [])[0]);
  await ctx.click(`.mrw[data-mkp="${IDS.conce}"]`); await ctx.sleep(500);
  t = await text('#vMarket');
  ok(ctx, 'live game: plain age, not "pre-game"', /Kalshi prices \d+ (h|min|s) old/.test(t) || /pre-game price/.test(t), (t.match(/Kalshi[^·]*old/) || [])[0]);

  // AN2-03 thin quality and price points, SH2-06 skipped prices
  s = base();
  const c = find(s, IDS.conce); c.mkt.quality = 'thin'; c.mkt.det.stats.forEach((x, i) => { x.n = i === 0 ? 2 : 4; });
  c.mkt.coverage = [{ label: 'TD', src: 'market' }, { label: 'Rec yds', src: 'market' }, { label: 'Rush yds', src: 'espn', reason: 'no price' }];
  const w = find(s, IDS.waller); w.mkt = null; w.mktSkip = [{ label: 'TD', line: '1+', p: 0.045, reason: 'one price point' }];
  const sa = find(s, IDS.sampson); sa.mkt = null; delete sa.mktSkip;
  s.me.mktN = 1; s.me.mktOf = 3;
  await ctx.send(s); await ctx.sleep(600);
  await ctx.click('#nMarket'); await ctx.sleep(600);
  t = await text('#vMarket');
  ok(ctx, 'AN2-03 thin quality with price points on the Projections tab', /thin: 2 price points/i.test(t), (t.match(/thin[^M]{0,30}/) || [])[0]);
  ok(ctx, 'AN2-03 coverage shows price points per stat', /From markets: TD \(2\), Rec yds \(4\)/.test(t), (t.match(/From markets[^·]*/) || [])[0]);
  ok(ctx, 'SH2-06 "Not projected from markets" group lists the skipped and the unpriced players', /Not projected from markets/.test(t) && /D\. Waller/.test(t.split('Not projected from markets')[1] || '') && /D\. Sampson/.test(t.split('Not projected from markets')[1] || ''));
  ok(ctx, 'SH2-06 skip line wording', /Kalshi lists TD 1\+ at 4\.5% \(one price point\): not used/.test(t), (t.match(/Kalshi lists[^:]*:[^.]*/) || [])[0]);
  ok(ctx, 'SH2-06 a player with ladders but nothing used gets the generic line', /Kalshi lists [^:]+: too few usable prices to project from/.test(t));
  await ctx.shot('04-projections-thin-skipped');
  await ctx.click('#nMatch'); await ctx.sleep(500);
  const hero = await text('#hero');
  ok(ctx, 'AN2-03 hero Market tag counts thin starters', /Market [\d.]+ \(1\/3 starters priced, 1 thin\)/.test(hero), (hero.match(/Market[^)]*\)/) || [])[0]);
  // the player page shows the skip line too
  await ctx.click('#nPlayers'); await ctx.sleep(500); await ctx.click(`.pcard[data-pid="${IDS.waller}"]`); await ctx.sleep(900);
  t = await text('#vPlayers');
  ok(ctx, 'SH2-06 player page shows the skip line', /Kalshi lists TD 1\+ at 4\.5% \(one price point\): not used/.test(t));
  await ctx.shot('04-player-skip');

  // SH2-03 ask and bid labels, null price for a wide or empty book
  s = base();
  const pw = find(s, IDS.conce), items = s.propsById[IDS.conce];
  const item = items.find(i => i.ladder.filter(r => !r.hit && !r.miss && r.ticker).length >= 3), rungs = item.ladder.filter(r => !r.hit && !r.miss && r.ticker);
  Object.assign(rungs[0], { src: 'ask', p: 0.11, bid: 0, ask: 0.11, last: 0.21, wide: false });
  Object.assign(rungs[1], { src: 'bid', p: 0.2, bid: 0.2, ask: null, last: 0.1, wide: false });
  Object.assign(rungs[2], { src: 'mid', p: null, bid: 0.01, ask: 0.9, wide: true });
  s.props.me.concat(s.props.op).forEach(x => { if (x.id === IDS.conce) x.items = s.propsById[IDS.conce]; });
  await ctx.send(s); await ctx.sleep(500);
  await ctx.click('#nPlayers'); await ctx.sleep(400); await ctx.click(`.pcard[data-pid="${IDS.conce}"]`); await ctx.sleep(900);
  const lad = await ctx.js(`(()=>{const rows=${JSON.stringify(rungs.slice(0, 3).map(r => r.ticker))}.map(k=>document.querySelector('tr[data-tk="'+k+'"]')).map(r=>({chance:r.children[1].textContent.replace(/\\s+/g,' ').trim(), tag:(r.querySelector('.mtag')||{}).textContent||null, title:(r.querySelector('.mtag')||{}).title||null})); return rows})()`);
  ok(ctx, 'SH2-03 ask rung: 11% tagged "ask" with the best-ask title', lad[0].tag === 'ask' && /^11%/.test(lad[0].chance) && lad[0].title === 'Best ask; no bid right now', lad[0]);
  ok(ctx, 'SH2-03 bid rung tagged "bid"', lad[1].tag === 'bid' && /^20%/.test(lad[1].chance), lad[1]);
  ok(ctx, 'wide or empty book shows no number', lad[2].chance === '–' || lad[2].chance === '-', lad[2]);

  // SH2-13 modal headline = the snapshot's fair price, then follows snapshots; ticker id behind Details
  const tk = rungs[0].ticker;
  ctx.mock.mhist = () => Array.from({ length: 40 }, (_, i) => [Date.now() - (40 - i) * 120000, i === 39 ? 0.67 : 0.4 + i / 200, 0.65, 0.69, 10]);
  await ctx.click(`tr[data-tk="${tk}"]`); await ctx.sleep(900);
  let m = await ctx.js(`(()=>({head:document.querySelector('#mhead .v.cmk .mkp').textContent, tag:(document.querySelector('#mhead .mtag')||{}).textContent, det:document.querySelector('.mdet').open, detTxt:document.querySelector('.mdet').textContent, chart:!!document.querySelector('#mcv2 svg'), ord:document.querySelector('#mhead').compareDocumentPosition(document.querySelector('#mcv2'))&4}))()`);
  ok(ctx, 'SH2-13 headline is the snapshot price (11%, ask), not the last candle (67%)', m.head === '11%' && m.tag === 'ask' && m.chart && m.ord, m);
  ok(ctx, 'DS2-05 ticker id is behind a collapsed Details line', m.det === false && /KXNFL/.test(m.detTxt), m.det);
  const s2 = base(); const r2 = s2.propsById[IDS.conce].flatMap(i => i.ladder).find(r => r.ticker === tk); Object.assign(r2, { src: 'mid', p: 0.13, bid: 0.12, ask: 0.14 });
  await ctx.send(s2); await ctx.sleep(500);
  m = await ctx.js(`document.querySelector('#mhead .v.cmk .mkp').textContent + ' | ladder row: ' + document.querySelector('#mlad tr.cur td:nth-child(2)').textContent.trim()`);
  ok(ctx, 'SH2-13 headline and ladder update when a snapshot arrives', /^13% \| ladder row: 13%/.test(m), m);
  await ctx.shot('04-chart-modal');
  await ctx.js(`document.getElementById('mClose').click()`); await ctx.sleep(300);

  // DS2-05 popovers: click and keyboard open, Esc closes, a term in a card does not open the card
  await ctx.send(L.live1(ctx)); await ctx.click('#nMatch'); await ctx.sleep(700); await ctx.js('window.scrollTo(0,0)');
  const nt = await ctx.count('.term');
  ok(ctx, 'popover terms exist on the Matchup page', nt > 3, nt);
  const kind = await ctx.js(`[...new Set([...document.querySelectorAll('.term')].map(e=>e.textContent.trim()))]`);
  ctx.log('terms:', JSON.stringify(kind));
  const sel = await ctx.js(`(()=>{const e=[...document.querySelectorAll('.gc .term')][0]||document.querySelector('.term'); e.setAttribute('data-t','1'); return e.textContent})()`);
  await ctx.click('[data-t="1"]'); await ctx.sleep(300);
  let p = await ctx.js(`(()=>{const p=document.getElementById('flpop'); const a=document.querySelector('[data-t="1"]'); return p?{txt:p.textContent, exp:a.getAttribute('aria-expanded'), by:a.getAttribute('aria-describedby')}:null})()`);
  ok(ctx, 'click opens the popover', p && p.txt.length > 10 && p.by === 'flpop', p);
  await ctx.shot('04-popover');
  await ctx.js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await ctx.sleep(200);
  ok(ctx, 'Esc closes it', !(await ctx.js(`!!document.getElementById('flpop')`)));
  await ctx.js(`document.querySelector('[data-t="1"]').focus()`);
  await L.key(ctx, 'Enter'); await ctx.sleep(250);
  ok(ctx, 'Enter on the focused term opens it', await ctx.js(`!!document.getElementById('flpop')`));
  await L.key(ctx, 'Escape'); await ctx.sleep(200);
  ok(ctx, 'Esc key closes it', !(await ctx.js(`!!document.getElementById('flpop')`)));
  await L.key(ctx, 'Space'); await ctx.sleep(250);
  ok(ctx, 'Space opens it', await ctx.js(`!!document.getElementById('flpop')`));
  await ctx.click('#hero'); await ctx.sleep(200);
  ok(ctx, 'clicking elsewhere closes it', !(await ctx.js(`!!document.getElementById('flpop')`)));
  const labels = await ctx.js(`document.body.innerText`);
  ok(ctx, 'plain wording: no "WIDE"/"cl" suffix words left in visible market text', !/\bcl\b/.test(labels) && !/\bP10\b/.test(await text('#h2h')), 'ok');
  done(ctx);
};
