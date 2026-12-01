// Celebrations under the new rules, driven through the DOM: kicker extra point, QB+WR on one TD, split updates of one TD,
// click-dismiss, queue order, restored feed, 60 s age, corr label for an unmatched play.
const { mk } = require('../build-u2/lib');
module.exports = async ctx => {
  const { snap, fresh } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  let feed = [], id = 900; const R = (n, v) => ctx.log(n.padEnd(62), JSON.stringify(v));
  const push = async (...items) => { feed = [...items.reverse(), ...feed]; await ctx.send(snap({ feed })); await ctx.sleep(700); };
  const F = o => fresh({ id: ++id, t: Date.now() - 1000 - id, ...o });
  const celeb = () => ctx.js(`(()=>{const e=document.querySelector('.celeb, .celeb-toast'); return e? (e.querySelector('.cword')||e).textContent.replace(/\s+/g,' ').trim()+' | '+(e.querySelector('.cpts b')||{}).textContent : null})()`);
  const dismiss = async () => { await ctx.js(`(document.querySelector('.celeb')||document.querySelector('.celeb-toast'))&&(document.querySelector('.celeb')||document.querySelector('.celeb-toast')).click()`); await ctx.sleep(900); };
  const nCeleb = () => ctx.count('.celeb');
  await ctx.send(snap({ feed: [] })); await ctx.sleep(400);
  const TD = 'J.Cook up the middle for 5 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
  // 1. what main.js sends for the kicker's extra point while that text is the last play: td:true (observed in main-node.node.js)
  await push(F({ pos: 'K', n: 'T. Bass', d: 1, play: TD, td: true }));
  R('1 kicker +1.0 extra point (td:true, real ESPN text)', await celeb()); await ctx.shot('03-kicker-xp'); await dismiss();
  // 2. QB and receiver for one TD, both matched to the same text
  await push(F({ pos: 'QB', n: 'J. Allen', d: 4.4, play: 'J.Allen pass complete to K.Shakir for 12 yards, TOUCHDOWN.', td: true }), F({ pos: 'WR', n: 'K. Shakir', d: 7.2, play: 'J.Allen pass complete to K.Shakir for 12 yards, TOUCHDOWN.', td: true }));
  R('2 QB + WR same TD: first', await celeb()); await dismiss(); R('2 QB + WR same TD: second', await celeb()); await dismiss();
  // 3. one TD posted in two updates (yards first, then the TD)
  await push(F({ pos: 'RB', n: 'J. Cook', d: 0.5, play: TD, td: true }));
  R('3a split update, yards only (+0.5, text says TOUCHDOWN)', await celeb()); await dismiss();
  await push(F({ pos: 'RB', n: 'J. Cook', d: 6, play: TD, td: true }));
  R('3b split update, the TD itself', await celeb()); await dismiss();
  // 4. unmatched plays show "stat correction" in feed and ticker
  await push(F({ pos: 'WR', n: 'Real Play', d: 8.5, play: '', corr: true }));
  const fp = await ctx.js(`[...document.querySelectorAll('#feed .fi')].slice(0,1).map(e=>e.textContent.replace(/\s+/g,' ').trim())`);
  R('4 +8.5 whose play text had already moved on (main sets corr:true)', { celeb: await celeb(), feedRow: fp });
  // 5. click-dismiss overlap: two queued, click the first, count simultaneous celebrations over 8 s
  await push(F({ d: 6, n: 'A One', play: 'A.One TOUCHDOWN', td: true }), F({ d: 6, n: 'B Two', play: 'B.Two TOUCHDOWN', td: true }), F({ d: 6, n: 'C Three', play: 'C.Three TOUCHDOWN', td: true }));
  await ctx.js(`document.querySelector('.celeb').click()`);
  let max = 0; for (let i = 0; i < 16; i++) { await ctx.sleep(500); max = Math.max(max, await nCeleb()); }
  R('5 click-dismiss then watch 8 s: max simultaneous .celeb', max);
  await ctx.sleep(9000); await dismiss(); await dismiss();
  // 6. restored feed after restart: first snapshot has no feed, second has 30 one-hour-old TDs and 2 items 45 s old
  await ctx.reload(); await ctx.sleep(300);
  const s1 = snap(); delete s1.feed; await ctx.send(s1); await ctx.sleep(300);
  const old = Array.from({ length: 30 }, (_, i) => F({ d: 6, play: 'old td ' + i, td: true, t: Date.now() - 3600000 - i * 1000 }));
  const recent = [F({ d: 6, n: 'Recent One', play: 'x TOUCHDOWN', td: true, t: Date.now() - 45000 })];
  await ctx.send(snap({ feed: [...recent, ...old] })); await ctx.sleep(900);
  R('6 restored feed (30 old + 1 at 45 s) after a no-feed first snapshot', { celeb: await celeb(), queued: await nCeleb() });
  await dismiss(); R('6b after dismissing', await celeb());
  ctx.log('errors', JSON.stringify(ctx.errors));
};
