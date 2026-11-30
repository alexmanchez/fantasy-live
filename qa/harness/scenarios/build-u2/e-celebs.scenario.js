// T-12, T-17, T-23: celebration triggers and non-triggers, restored-feed flood, click-dismiss overlap, modes.
const { mk } = require('./lib');
module.exports = async ctx => {
  const { snap, ck, fresh, done } = mk(ctx);
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  let feed = [], seq = 0;
  const push = async (...items) => { feed = [...items.reverse(), ...feed]; await ctx.send(snap({ feed })); await ctx.sleep(800); };
  const celeb = () => ctx.text('.celeb .cword');
  const dismiss = async () => { await ctx.click('.celeb'); await ctx.sleep(700); };
  const mode = m => ctx.js(`import('./src/renderer/celebrations.js').then(x=>x.setCelebMode(${JSON.stringify(m)}))`);
  let id = 100; const F = o => fresh({ id: ++id, t: Date.now() - 1000 - id, ...o });
  await ctx.send(snap({ feed: [] })); await ctx.sleep(400);   // primes

  await push(F({ d: 6, play: 'J.Doe 12 yard pass to X for a TOUCHDOWN', td: true }));
  ck('td:true fires TOUCHDOWN', /TOUCH\s*DOWN/.test(await celeb() || ''), await celeb()); await ctx.shot('e-celeb-td'); await dismiss();
  await push(F({ d: 6, play: '' }));
  ck('+6 with no matched play: nothing', !(await ctx.exists('.celeb')));
  await push(F({ d: 5.6, play: '', corr: true }));
  ck('+5.6 stat correction: nothing', !(await ctx.exists('.celeb')));
  await push(F({ d: 6, play: 'TOUCHDOWN', td: true, corr: true }));
  ck('corr never celebrates even with td', !(await ctx.exists('.celeb')));
  await push(F({ d: 3, pos: 'K', play: 'K.Bar 45 yard field goal is GOOD' }));
  ck('kicker +3 matched play: FIELD GOAL', /FIELD\s*GOAL/.test(await celeb() || ''), await celeb()); await dismiss();
  await push(F({ d: 3, pos: 'K', play: '' }));
  ck('kicker +3 unmatched: nothing', !(await ctx.exists('.celeb')));
  await push(F({ d: 4, play: 'J.Doe 40 yard run' }));
  ck('+4 matched: BIG PLAY', /BIG\s*PLAY/.test(await celeb() || ''), await celeb()); await dismiss();
  await push(F({ d: 3.9, play: 'J.Doe 39 yard run' }));
  ck('+3.9 matched: nothing', !(await ctx.exists('.celeb')));
  await push({ ...F({ d: 6, play: 'TD', td: true }), t: Date.now() - 120000 });
  ck('item older than 60 s: nothing', !(await ctx.exists('.celeb')));
  await push(F({ d: 6, play: 'DEF TD', td: true, pos: 'D/ST' }));
  ck('D/ST td: DEFENSE TD', /DEFENSE/.test(await celeb() || ''), await celeb()); await dismiss();

  // modes
  await push(F({ d: 6, play: 'opp TD', td: true, mine: false, opp: true }));
  ck('mode all: opponent td celebrates (bad style)', await ctx.exists('.celeb.bad')); await ctx.shot('e-celeb-opp'); await dismiss();
  await mode('mine');
  await push(F({ d: 6, play: 'opp TD', td: true, mine: false, opp: true }));
  ck('mode mine: opponent silent', !(await ctx.exists('.celeb')));
  await push(F({ d: 6, play: 'my TD', td: true }));
  ck('mode mine: mine fires', await ctx.exists('.celeb')); await dismiss();
  await mode('off');
  await push(F({ d: 6, play: 'my TD', td: true }));
  ck('mode off: silent', !(await ctx.exists('.celeb')));
  ck('mode off persisted', (await ctx.js("localStorage.getItem('fl.celeb')")) === 'off');
  await mode('all');
  await push(F({ d: 6, play: 'not mine', td: true, mine: false, opp: false }));
  ck('league (neither mine nor opp): silent', !(await ctx.exists('.celeb')));

  // oldest first
  await push(F({ d: 4.5, play: 'older big play' }), F({ d: 6, play: 'newer td', td: true }));
  ck('queue oldest first', /BIG/.test(await celeb() || ''), await celeb());
  await dismiss();
  ck('then the newer one', /TOUCH/.test(await celeb() || ''), await celeb()); await dismiss();

  // restored-feed flood: first snapshot has no feed, then a restored feed with recent td items
  await ctx.reload();
  const s1 = snap(); delete s1.feed; await ctx.send(s1); await ctx.sleep(300);
  const restored = Array.from({ length: 20 }, (_, i) => F({ d: 6, play: 'restored td ' + i, td: true }));
  await ctx.send(snap({ feed: restored })); await ctx.sleep(1500);
  ck('restored feed after a feed-less first snapshot: no celebration', !(await ctx.exists('.celeb')));
  await ctx.send(snap({ feed: [F({ d: 6, play: 'live td', td: true }), ...restored] })); await ctx.sleep(900);
  ck('a genuinely new item afterwards still fires', await ctx.exists('.celeb')); await dismiss();

  // click-dismiss never overlaps
  feed = [];
  await ctx.send(snap({ feed: [] })); await ctx.sleep(200);
  await push(F({ d: 6, play: 'a', td: true }), F({ d: 6, play: 'b', td: true }), F({ d: 6, play: 'c', td: true }));
  let max = 0, seen = 0; const t0 = Date.now(); let clicks = 0;
  while (Date.now() - t0 < 15000) {
    const n = await ctx.count('.celeb'); max = Math.max(max, n); if (n) seen++;
    const el = Date.now() - t0;
    if (clicks < 3 && el > 1000 + clicks * 2500) { clicks++; await ctx.js("(document.querySelector('.celeb')||{click(){}}).click()"); }
    await ctx.sleep(250);
  }
  ck('never more than one .celeb element over 15 s', max === 1, 'max=' + max + ' samples with a celebration=' + seen);
  ck('all three shown and dismissed', (await ctx.count('.celeb')) === 0);
  done();
};
