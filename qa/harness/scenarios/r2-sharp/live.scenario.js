// A live CAR @ TB with real ladders: implied lines clamp to the score, age label, Polymarket 6-point check, hit tick from the box score.
const L = require('./lib');
module.exports = async ctx => {
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  const { s, g } = L.base(ctx), M = L.M;
  g.state = 'in'; g.detail = '5:00 - 3rd'; g.period = 3; g.clock = '5:00'; g.clockSec = 300; g.away.score = 24; g.home.score = 28;
  g.kalshi.lines = { ...M.applyScore({ ...g.kalshi.lines }, g), asOf: s.t - 7 * 60000 };
  g.pm = M.pmGame(L.j('pm_event_utc.json')[0], g, g.kalshi.lines);
  const T = sel => ctx.text(sel).then(t => (t || '').replace(/\s+/g, ' '));
  const rows = L.realRows();
  const items = M.pickProps(rows, { full: 'Darren Waller', pos: 'TE', g: { ab: 'CAR', state: 'LIVE' }, box: { recYds: 34, rec: 4, td: 1 } });
  const p = L.putStarter(s, g, items); p.g.state = 'LIVE'; s.props.me[0].state = 'LIVE'; s.props.me[0].box = { recYds: 34, rec: 4, td: 1, line: '4 REC, 34 YDS, 1 TD' }; p.box = s.props.me[0].box;
  await ctx.send(s); await ctx.sleep(1500);
  ctx.log('node lines:', JSON.stringify(g.kalshi.lines));
  ctx.log('GAME CARD:', await T('#games [data-gid="401873094"]'));
  ctx.log('PROPS:', await T('#props'));
  await ctx.js(`document.querySelector('#games [data-gid="401873094"]').click()`); await ctx.sleep(1200);
  ctx.log('MARKET TABLE:', await ctx.js(`[...document.querySelectorAll('#market table')].pop().innerText.split(String.fromCharCode(10)).join(' // ')`));
  ctx.log('shot', await ctx.shot('live-market', { full: true }));
  ctx.log('errors', JSON.stringify(ctx.errors));
};
