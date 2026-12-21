// Screenshots of the painted sunset celebration: a touchdown at its three frames, a few teams (ALL=1: all 32), a field goal, a defense
// and the opponent's card. IMGS=<folder> holds stand-ins for ESPN's images, for machines that cannot reach a.espncdn.com:
// <team abbreviation, lower case>.png for a logo and <ESPN player id>.png for a headshot.
const fs = require('fs'), path = require('path');
const { mk } = require('../build-u2/lib');
module.exports = async ctx => {
  const { snap, fresh, done } = mk(ctx);
  const dir = process.env.IMGS || '';
  const data = f => { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f + '.png')).toString('base64'); } catch { return ''; } };
  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  // swap an ESPN image for its stand-in the moment the card is added
  const local = {}; if (dir) for (const f of fs.readdirSync(dir)) if (f.endsWith('.png')) local[f.slice(0, -4)] = data(f.slice(0, -4));
  await ctx.js(`(window.__imgs = ${JSON.stringify(local)}, new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.querySelectorAll) for (const i of n.querySelectorAll('.clogo, .chead')) { const k = (i.src.match(/([a-z0-9]+)\\.png$/i) || [])[1]; if (k && window.__imgs[k.toLowerCase()]) i.src = window.__imgs[k.toLowerCase()]; } }).observe(document.body, { childList: true }), true)`);
  let feed = [], id = 100;
  const head = pid => pid ? `https://a.espncdn.com/i/headshots/nfl/players/full/${pid}.png` : '';
  const push = async o => { feed = [fresh({ id: ++id, t: Date.now() - 1000, jersey: '1', d: 6.4, td: true, play: 'Pass short right to the scorer for 14 yards, TOUCHDOWN.', ...o, head: head(o.pid) }), ...feed]; await ctx.send(snap({ feed })); };
  const dismiss = async () => { await ctx.click('.celeb'); await ctx.sleep(700); };
  await ctx.send(snap({ feed: [] })); await ctx.sleep(400);
  if (process.env.ALL) {
    const { TEAMS } = await ctx.js("import('./src/renderer/jerseys.js').then(m => ({ TEAMS: m.TEAMS }))");
    for (const ab of TEAMS.slice(0, 32)) { await push({ ab, n: 'Test Back' }); await ctx.sleep(1100); await ctx.shot('all-' + ab.toLowerCase()); await dismiss(); }
    return done();
  }
  await push({ ab: 'KC', n: 'P. Mahomes', pos: 'QB', pid: 3139477 });
  await ctx.sleep(350); await ctx.shot('td-kc-1'); await ctx.sleep(600); await ctx.shot('td-kc-2'); await ctx.sleep(1500); await ctx.shot('td-kc-3'); await dismiss();
  for (const [ab, n, pid] of [['PHI', 'J. Hurts', 4040715], ['BUF', 'J. Allen', 3918298], ['DAL', 'C. Lamb', 4241389]]) { await push({ ab, n, pid }); await ctx.sleep(2600); await ctx.shot('td-' + ab.toLowerCase()); await dismiss(); }
  await push({ ab: 'DAL', n: 'Test Kicker', pos: 'K', td: false, d: 4, play: 'T.Kicker 52 yard field goal is GOOD.' }); await ctx.sleep(2600); await ctx.shot('fg-dal'); await dismiss();
  await push({ ab: 'PHI', n: 'Eagles D/ST', pos: 'D/ST' }); await ctx.sleep(2600); await ctx.shot('dst-phi'); await dismiss();
  await push({ ab: 'BUF', n: 'Other Back', mine: false, opp: true, pid: 3918298 }); await ctx.sleep(2600); await ctx.shot('opp-buf'); await dismiss();
  done();
};
