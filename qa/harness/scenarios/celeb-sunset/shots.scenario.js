// Screenshots of the sunset celebration: a touchdown at three moments, a few jerseys (ALL=1: all 32), a defense (helmet) and the opponent's card.
// HEAD=<file holding a data URL> stands in for the ESPN headshot (a.espncdn.com is not reachable from every test machine).
const fs = require('fs');
const { mk } = require('../build-u2/lib');
module.exports = async ctx => {
  const { snap, fresh, done } = mk(ctx);
  const head = process.env.HEAD ? fs.readFileSync(process.env.HEAD, 'utf8') : '';
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  let feed = [], id = 100;
  const push = async o => { feed = [fresh({ id: ++id, t: Date.now() - 1000, head, jersey: '1', d: 6.4, td: true, play: 'J.Hurts pass short right to A.Brown for 14 yards, TOUCHDOWN.', ...o }), ...feed]; await ctx.send(snap({ feed })); };
  const dismiss = async () => { await ctx.click('.celeb'); await ctx.sleep(700); };
  await ctx.send(snap({ feed: [] })); await ctx.sleep(400);
  if (process.env.ALL) {   // ALL=1: one shot per team
    const { TEAMS } = await ctx.js("import('./src/renderer/jerseys.js').then(m => ({ TEAMS: m.TEAMS }))");
    for (const ab of TEAMS.slice(0, 32)) { await push({ ab, n: 'Test Back', jersey: String(1 + (id * 7) % 98) }); await ctx.sleep(2300); await ctx.shot('all-' + ab.toLowerCase()); await dismiss(); }
    return done();
  }
  await push({ ab: 'PHI', n: 'A. Brown', pos: 'WR', jersey: '11' });
  await ctx.sleep(380); await ctx.shot('td-phi-1-silhouette'); await ctx.sleep(450); await ctx.shot('td-phi-2-arms'); await ctx.sleep(1700); await ctx.shot('td-phi-3-word'); await dismiss();
  for (const [ab, num] of [['KC', '15'], ['MIA', '10'], ['LV', '28'], ['GB', '4'], ['WSH', '5'], ['DEN', '10']]) { await push({ ab, n: 'Test Back', jersey: num }); await ctx.sleep(2600); await ctx.shot('td-' + ab.toLowerCase()); await dismiss(); }
  await push({ ab: 'PIT', n: 'Steelers D/ST', pos: 'D/ST', head: '', jersey: '' }); await ctx.sleep(2600); await ctx.shot('dst-pit'); await dismiss();
  await push({ ab: 'DAL', n: 'Test Kicker', pos: 'K', td: false, d: 4, jersey: '17', play: 'T.Kicker 52 yard field goal is GOOD.' }); await ctx.sleep(2600); await ctx.shot('fg-dal'); await dismiss();
  await push({ ab: 'BUF', n: 'Other Back', mine: false, opp: true, jersey: '17' }); await ctx.sleep(2600); await ctx.shot('opp-buf'); await dismiss();
  done();
};
