// SW2-03: one celebration per touchdown play, from the feed fields kind:'xp', scorer, playKey, unmatched. DOM assertions only.
const { U2, ok, done, init } = require('./lib.js');
module.exports = async ctx => {
  await init(ctx);
  const { snap, fresh } = U2.mk(ctx);
  let feed = [], id = 900;
  const push = async (...items) => { feed = [...items.reverse(), ...feed]; await ctx.send(snap({ feed })); await ctx.sleep(700); };
  const F = o => fresh({ id: ++id, t: Date.now() - 1000 - id, ...o });
  const state = () => ctx.js(`({big:[...document.querySelectorAll('.celeb')].map(e=>(e.querySelector('.cword')||e).textContent.replace(/\\s+/g,' ').trim()), toast:[...document.querySelectorAll('.celeb-toast')].map(e=>e.textContent.replace(/\\s+/g,' ').trim())})`);
  const clear = async () => { for (let i = 0; i < 6; i++) { const s = await state(); if (!s.big.length && !s.toast.length) break; await ctx.js(`(document.querySelector('.celeb')||document.querySelector('.celeb-toast'))&&(document.querySelector('.celeb')||document.querySelector('.celeb-toast')).click()`); await ctx.sleep(700); } };
  await ctx.send(snap({ feed: [] })); await ctx.sleep(400);
  const TD = 'J.Allen pass complete to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD.';

  // 1 the extra point never celebrates
  await push(F({ pos: 'K', n: 'T. Bass', d: 1, play: TD, kind: 'xp', playKey: 'P0' }));
  let s = await state(); ok(ctx, '1 kicker extra point (kind xp): nothing', !s.big.length && !s.toast.length, s); await clear();
  await push(F({ pos: 'K', n: 'T. Bass', d: 1, play: TD, td: true, playKey: 'P0b' }));
  s = await state(); ok(ctx, '1b kicker with td:true: nothing', !s.big.length, s); await clear();

  // 2 passer and scorer of one play, both mine: exactly one full-screen celebration, the scorer's, and no passer toast
  await push(F({ pos: 'QB', n: 'J. Allen', d: 4.4, play: TD, td: true, scorer: false, playKey: 'P1' }), F({ pos: 'WR', n: 'K. Shakir', d: 7.2, play: TD, td: true, scorer: true, playKey: 'P1' }));
  s = await state(); ok(ctx, '2 QB (passer) + WR (scorer): one big celebration', s.big.length === 1 && /TOUCH/.test(s.big[0]) && !s.toast.length, s);
  const who = await ctx.js(`(document.querySelector('.celeb .cfoot b')||{}).textContent`); ok(ctx, '2b it is the scorer', who === 'K. Shakir', who);
  await ctx.sleep(1500); s = await state(); ok(ctx, '2c still no second celebration queued', s.big.length === 1 && !s.toast.length, s); await clear();
  await ctx.sleep(500); s = await state(); ok(ctx, '2d nothing left after dismissing', !s.big.length && !s.toast.length, s);

  // 3 passer alone (the scorer is not one of my players): the small TD PASS toast, not a full-screen one
  await push(F({ pos: 'QB', n: 'J. Allen', d: 4.4, play: 'J.Allen pass complete to X.Other for 12 yards, TOUCHDOWN.', td: true, scorer: false, playKey: 'P2' }));
  s = await state(); ok(ctx, '3 passer without his scorer: small TD PASS toast only', !s.big.length && s.toast.length === 1 && /TD PASS/.test(s.toast[0]), s); await ctx.shot('03-td-pass-toast'); await clear();

  // 4 the same play and player posted in two updates: one celebration
  await push(F({ pos: 'RB', n: 'J. Cook', d: 6, play: TD, td: true, scorer: true, playKey: 'P3' }));
  s = await state(); ok(ctx, '4 scorer first update: celebrates', s.big.length === 1, s); await clear();
  await push(F({ pos: 'RB', n: 'J. Cook', d: 0.5, play: TD, td: true, scorer: true, playKey: 'P3' }));
  s = await state(); ok(ctx, '4b second item of the same play and player: no second celebration', !s.big.length && !s.toast.length, s); await clear();

  // 5 two different players claim one play: still one full-screen
  await push(F({ pos: 'WR', n: 'P One', d: 6, play: TD, td: true, scorer: true, playKey: 'P4' }), F({ pos: 'WR', n: 'P Two', d: 6, play: TD, td: true, scorer: true, playKey: 'P4' }));
  s = await state(); await ctx.sleep(1200); const s5 = await state(); ok(ctx, '5 two scorers for one playKey: one big celebration', s.big.length === 1 && s5.big.length === 1 && !s5.toast.length, [s, s5]); await clear(); await clear();

  // 6 unmatched and corrections never celebrate
  await push(F({ pos: 'WR', n: 'Unm', d: 8.5, play: '', unmatched: true }), F({ pos: 'WR', n: 'Cor', d: 8.5, play: '', corr: true }));
  s = await state(); ok(ctx, '6 unmatched and corr: nothing', !s.big.length && !s.toast.length, s); await clear();

  // 7 old behaviour kept: a matched TD with no playKey, mine only mode, big play, age
  await push(F({ pos: 'RB', n: 'No Key', d: 6, play: 'No.Key 5 yard run, TOUCHDOWN', td: true }));
  s = await state(); ok(ctx, '7 matched TD without playKey (older snapshot): celebrates', s.big.length === 1, s); await clear();
  await push(F({ pos: 'WR', n: 'Big', d: 4.6, play: 'Big 40 yard reception' }));
  s = await state(); ok(ctx, '7b big play: celebrates', s.big.length === 1 && /BIG ?PLAY/.test(s.big[0]), s); await clear();
  await push(F({ pos: 'WR', n: 'Old', d: 6, play: 'Old TOUCHDOWN', td: true, playKey: 'P9', t: Date.now() - 90000 }));
  s = await state(); ok(ctx, '7c 90 s old: nothing', !s.big.length, s); await clear();
  await ctx.js(`localStorage.setItem('fl.celeb','mine')`);
  await push(F({ pos: 'WR', n: 'Opp TD', d: 6, play: 'Opp TOUCHDOWN', td: true, playKey: 'P10', mine: false, opp: true }));
  s = await state(); ok(ctx, '7d mode mine: opponent TD ignored', !s.big.length, s); await clear();
  await ctx.js(`localStorage.removeItem('fl.celeb')`);
  done(ctx);
};
