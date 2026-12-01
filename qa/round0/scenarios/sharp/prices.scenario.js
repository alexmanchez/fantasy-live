// The Sharp: price semantics. Builds edge cases from the newest real snapshot.
//  A) game card + market table: units (cents vs %), arrows with different baselines, volume "$" on contracts,
//     Polymarket spread/total rows picked from dead 50/50 markets, ch1h arrow on a settled market.
//  B) player ladder: last outside bid/ask, last>=0.99 on an active market treated as "Hit", finalized-no with last .99.
module.exports = async ctx => {
  const s = ctx.load('C:/Users/user/FantasyLive/qa/fixtures/live/snap-215950.json'); s.t = Date.now();
  const lv = s.games.find(g => g.id === '401873086');
  lv.mine = true;
  // Real PM payload shape for nfl-lv-cle-2026-11-29 fetched from gamma: moneyline .145/.855, dead spread (-8.5) .5/.5, dead total 54.5 .49/.51
  lv.pm = { away: 0.145, home: 0.855, slug: 'nfl-lv-cle-2026-11-29', closed: false, tokAway: 'x', tokHome: 'y', vol: 1139358, ch1h: -0.23,
    spread: { q: 'Spread: Raiders (-8.5)', px: [0.5, 0.5], outs: ['Raiders', 'Browns'] },
    total: { q: 'Raiders vs. Browns: O/U 54.5', px: [0.49, 0.51], outs: ['Over', 'Under'] } };
  // live gamma-matching Kalshi numbers fetched at test time (both sides last trades)
  lv.kalshi.away.last = 0.15; lv.kalshi.home.last = 0.86;
  const fin = s.games.find(g => g.id === '401873088'); fin.mine = true;
  await ctx.send(s); await ctx.sleep(800);
  ctx.log('market table text:', JSON.stringify(await ctx.js("[...document.querySelectorAll('#market table')].pop().innerText")));
  ctx.log('game card text:', JSON.stringify(await ctx.text('.gc[data-gid="401873086"] .mk')));
  ctx.log('legend:', JSON.stringify(await ctx.text('#market .leg')));
  await ctx.shot('01-market-lv-cle');
  // Final game with closed PM market and stale ch1h
  await ctx.js(`document.querySelectorAll('#market [data-g]').forEach(b=>{ if(/NYG/.test(b.textContent)) b.click(); })`);
  await ctx.sleep(500);
  ctx.log('final-game market row:', JSON.stringify(await ctx.js("[...document.querySelectorAll('#market table')].pop().innerText")));
  await ctx.shot('02-market-final-closed-pm');

  // B) ladder edge cases on Irving page
  const s2 = ctx.load('C:/Users/user/FantasyLive/qa/fixtures/live/snap-215950.json'); s2.t = Date.now();
  const it = s2.propsById['4596448'].find(x => x.label === 'Rec yds');
  it.ladder.push({ line: '5+', strike: 4.5, last: 0.99, prev: null, ask: 0.93, bid: 0.9, status: 'active', hit: true, miss: false, ticker: 'KXNFLRECYDS-26NOV30CARTB-TBBIRVING7-5' });
  it.ladder.sort((a, b) => a.strike - b.strike);
  await ctx.send(s2); await ctx.click('#nPlayers'); await ctx.sleep(400);
  await ctx.js(`[...document.querySelectorAll('.pcard')].find(c=>/Irving/.test(c.textContent)).click()`);
  await ctx.sleep(700);
  const lad = await ctx.js(`[...document.querySelectorAll('.lad')].map(c=>({h:c.querySelector('.h').textContent, rows:[...c.querySelectorAll('tbody tr')].map(r=>r.textContent.replace(/\\s+/g,' ').trim())}))`);
  ctx.log('ladders:', JSON.stringify(lad.filter(x => /Rec yds|TD|Catches/.test(x.h)), null, 1));
  await ctx.shot('03-irving-ladders', { full: true });
  ctx.log('errors', JSON.stringify(ctx.errors));
};
