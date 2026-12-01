// Season tab for 4, 6 and 8 playoff teams, after the regular season, a no-schedule stub and a signed-in-without-team view, both themes.
const SIM = require('../../../../seasonsim');
const { league, proMap } = require('../../../../test/fixtures/s-league');
const mk = (o, ties) => SIM.simulate({ d: league({ ...o, ties }), proMap: proMap(), sims: 3000 });
const po = (a, b, win) => ({ matchupPeriodId: 11, playoffTierType: 'WINNERS_BRACKET', winner: win, home: { teamId: a, totalPoints: 121.4 }, away: { teamId: b, totalPoints: 98.2 } });
const cases = {
  n4: mk({ nPO: 4, cur: 7, regN: 10 }, { 2: 1 }),
  n6: mk({ nPO: 6, cur: 7, regN: 10, rule: 'H2H_RECORD', roundLen: 2 }, { 1: 1, 3: 2 }),
  n8: mk({ nPO: 8, cur: 7, regN: 10 }),
  post: mk({ nPO: 6, cur: 11, regN: 10, playoff: [po(3, 6, 'HOME'), po(5, 4, 'AWAY')] }),
  stub: SIM.simulate({ d: league({ cur: 7 }), proMap: {} })
};
module.exports = async ctx => {
  const b = ctx.base(); b.t = Date.now();
  for (const [k, Z] of Object.entries(cases)) {
    for (const theme of ['dark', 'light']) {
      const want = theme === 'light';
      const isLight = await ctx.js(`document.documentElement.dataset.theme === 'light'`);
      if (isLight !== want) await ctx.click('#thFlip');
      const s = JSON.parse(JSON.stringify(b)); s.season = Z; s.myId = k === 'n8' ? null : 3; s.playoff = Z.nPO;
      await ctx.send(s); await ctx.click('#nSeason'); await ctx.sleep(500);
      ctx.log(k, theme, ctx.W, 'overflow', await ctx.js(`document.documentElement.scrollWidth + ' / ' + document.documentElement.clientWidth`), 'wrapped W-L-T cells', await ctx.js(`[...document.querySelectorAll('#vSeason td.r b')].filter(e => e.getClientRects().length > 1).length`));
      await ctx.shot(`${k}-${theme}`, { full: true });
    }
  }
  ctx.log('errors', JSON.stringify(ctx.errors));
};
