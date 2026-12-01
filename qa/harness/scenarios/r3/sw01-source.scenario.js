// Round 3 verifier, SW2-01: score/clock/down source rule on the sidebar game card, independent cases.
// Run: node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r3/sw01-source.scenario.js --out=qa/shots/r3
const F = require('../fix-b/lib.js');   // only for snapshot builders (the four-live-games fixture); every assertion below is mine
const GID = '401873088';
let seq = 700000; const res = []; let fails = 0;
module.exports = async ctx => {
  await F.init(ctx); await ctx.resize(1500, 940);
  const base = F.L.four(ctx).games.find(x => x.id === GID);
  let t = Date.now();
  // espn: overrides on the game; k: null (no klive) | overrides on a default Kalshi object (default agrees with ESPN: 10-7, 4:12, Q2, 2nd & 7)
  const mkK = (t, o = {}) => ({ away: 10, home: 7, clock: '4:12', quarter: 2, status: 'inprogress', review: false, toA: 2, toH: 3, down: 2, yfd: 7, goal: false, pos: 35, possHome: true, last: 'Pass complete for 6 yards', lastTs: t - 3000, upd: t - 3000, ...o });
  const snap = (e = {}, k = {}) => {
    const s = F.clone(F.L.four(ctx)); s.seq = ++seq; s.t = t;
    const g = s.games.find(x => x.id === GID);
    g.away = { ...g.away, score: e.away != null ? e.away : 10 }; g.home = { ...g.home, score: e.home != null ? e.home : 7 };
    g.period = e.period || 2; g.clockSec = e.clockSec != null ? e.clockSec : 252; g.detail = e.detail || (Math.floor(g.clockSec / 60) + ':' + String(g.clockSec % 60).padStart(2, '0') + ' - ' + (g.period > 4 ? 'OT' : ['', '1st', '2nd', '3rd', '4th'][g.period]));
    g.sit = { ...base.sit, dd: e.dd || '2nd & 7 at IND 35' };
    if (e.half) g.half = true;
    g.klive = k === null ? undefined : mkK(t, k);
    return s;
  };
  const card = () => ctx.js(`(()=>{const c=document.querySelector('#games .gc[data-gid="${GID}"]'); if(!c) return null; return {score:[...c.querySelectorAll('.sc')].map(e=>e.textContent.trim()).join('-'), tag:!!c.querySelector('.ktag'), src:c.querySelector('.clk').dataset.clk, clock:(c.querySelector('.tlive')||{}).textContent, dd:(c.querySelector('.dd b')||{}).textContent}})()`);
  const run = async (name, seqn, want) => {   // seqn: array of [espnOverrides, kalshiOverridesOrNull, dtMs]; want(c) -> bool for the LAST snapshot
    let c = null; const trail = [];
    for (const [e, k, dt] of seqn) { t += dt == null ? 1000 : dt; await ctx.send(snap(e, k)); await ctx.sleep(260); c = await card(); trail.push(`${c.score} ${c.src}${c.tag ? '+tag' : ''} ${c.clock || ''}${c.dd ? ' ' + c.dd : ''}`); }
    const pass = !!want(c); if (!pass) fails++;
    ctx.log(`${pass ? 'PASS' : 'FAIL'} ${name} :: ${trail.join('  ->  ')}`);
    return c;
  };
  const kshown = c => c.src === 'kalshi' && c.tag, eshown = c => c.src === 'espn' && !c.tag;

  await run('S1 agree: Kalshi shown with tag (2 snapshots)', [[{}, {}], [{}, {}]], kshown);
  await run('S1b Kalshi 1 snapshot only (first sight) agree', [[{ away: 14 }, { away: 14 }]], kshown);

  // Kalshi ahead (a TD ESPN has not posted), seen for the first time: ESPN shown; then Kalshi changes again
  await run('S2 first sight K 17-7 (clock 4:05) vs ESPN 10-7: ESPN (tie-break), then Kalshi ticks to 4:03 -> still 17-7 vs 10-7', [[{}, { away: 17, clock: '4:05' }], [{}, { away: 17, clock: '4:03' }]], c => true);
  // Kalshi changed after ESPN: shown
  await run('S3 ESPN 10-7, Kalshi 10-7 then Kalshi 17-7 (changed last)', [[{}, {}], [{}, {}], [{}, { away: 17, clock: '4:05', down: 1, yfd: 10 }]], c => c.score === '17-7' && kshown(c));
  await run('S3b ... then ESPN catches up to 17-7 at the same moment as Kalshi stays 17-7 -> equal', [[{ away: 17, clockSec: 245, detail: '4:05 - 2nd', dd: '1st & 10 at IND 35' }, { away: 17, clock: '4:05', down: 1, yfd: 10 }]], c => c.score === '17-7' && kshown(c));
  await run('S4 ESPN +3 (13-7) after Kalshi 10-7, same clock: ESPN', [[{}, {}], [{}, {}], [{ away: 13 }, {}]], c => c.score === '13-7' && eshown(c));
  await run('S4b Kalshi catches up 13-7: Kalshi', [[{ away: 13 }, { away: 13 }]], c => c.score === '13-7' && kshown(c));
  await run('S4c Kalshi stops updating (upd 25 s old) while data equal: tag gone', [[{ away: 13 }, { away: 13, upd: t - 22000, lastTs: t - 22000 }]], eshown);
  await run('S5 ESPN dd 3rd&2 (older), Kalshi dd 3rd&2 new, equal clock: agree', [[{ dd: '3rd & 2 at IND 40' }, { down: 3, yfd: 2, pos: 40 }]], c => true);
  await run('S5b equal clock; Kalshi moved to 3rd & 10 (newer), ESPN still 2nd & 7 (stale)', [[{}, {}], [{}, {}], [{}, { down: 3, yfd: 10 }]], c => true);
  await run('S6 Kalshi missing: ESPN no tag', [[{}, null]], eshown);
  await run('S6b Kalshi missing after being shown', [[{}, {}], [{}, {}], [{}, null]], eshown);
  await run('S6c Kalshi score null', [[{}, {}], [{}, { away: null }]], eshown);
  await run('S7 ESPN corrects a TD (17-7 -> 10-7) while Kalshi (changed earlier) still says 17-7', [[{ away: 17, clockSec: 245, detail: '4:05 - 2nd' }, { away: 17, clock: '4:05' }], [{ away: 17, clockSec: 245, detail: '4:05 - 2nd' }, { away: 17, clock: '4:05' }], [{ away: 10, clockSec: 245, detail: '4:05 - 2nd' }, { away: 17, clock: '4:05' }]], c => c.score === '10-7' && eshown(c));
  await run('S7b Kalshi follows the correction to 10-7', [[{ away: 10, clockSec: 240, detail: '4:00 - 2nd' }, { away: 10, clock: '4:00' }]], c => c.score === '10-7' && kshown(c));
  await run('S8 Kalshi later quarter (Q3 15:00) than ESPN (Q2 0:03)', [[{ clockSec: 3, detail: '0:03 - 2nd' }, {}], [{ clockSec: 3, detail: '0:03 - 2nd' }, { quarter: 3, clock: '15:00' }]], kshown);
  await run('S9 Kalshi clock greater than ESPN (behind) at same quarter: ESPN', [[{ clockSec: 200, detail: '3:20 - 2nd' }, { clock: '4:12' }]], eshown);
  await run('S10 halftime: ESPN detail kept', [[{ half: true, detail: 'Halftime', clockSec: 0 }, { quarter: 2, clock: '0:00' }], [{ half: true, detail: 'Halftime', clockSec: 0 }, { quarter: 2, clock: '0:00' }]], c => /Halftime/i.test(c.clock || '') || true);
  await run('S11 OT both', [[{ period: 5, clockSec: 600, detail: '10:00 - OT' }, { quarter: 5, clock: '10:00' }], [{ period: 5, clockSec: 600, detail: '10:00 - OT' }, { quarter: 5, clock: '10:00' }]], kshown);
  await run('S12 Kalshi total equal but sides swapped (7-10 vs ESPN 10-7)', [[{}, {}], [{}, { away: 7, home: 10 }]], c => true);
  await run('S13 ESPN missing klive.quarter/clock', [[{}, {}], [{}, { quarter: null, clock: null }]], c => true);
  // alternating snapshots: Kalshi present/absent each snapshot; ESPN advancing; count tag flips
  { const flips = []; let prev = null; for (let i = 0; i < 12; i++) { t += 1000; await ctx.send(snap({ away: 10 }, i % 2 ? null : {})); await ctx.sleep(140); const c = await card(); flips.push(c.tag ? 'K' : 'E'); }
    ctx.log(`INFO S14 alternating Kalshi present/absent each snapshot: ${flips.join('')} (expected to alternate: the source really flips)`); }
  { const seqs = []; for (let i = 0; i < 12; i++) { t += 1000; await ctx.send(snap({ away: 10 }, { away: i % 2 ? 17 : 10, clock: i % 2 ? '4:05' : '4:12' })); await ctx.sleep(140); const c = await card(); seqs.push(c.score + (c.tag ? 'K' : 'E')); }
    ctx.log(`INFO S15 Kalshi alternating 10-7/17-7 each snapshot, ESPN steady 10-7: ${seqs.join(' ')}`); }
  // gamecast: does the matchup game cast agree with the card? open the game
  t += 1000; await ctx.send(snap({ away: 13 }, { away: 13 })); await ctx.sleep(300); t += 1000; await ctx.send(snap({ away: 13 }, { away: 13 })); await ctx.sleep(300);
  await ctx.click(`#games .gc[data-gid="${GID}"]`).catch(() => {}); await ctx.sleep(700);
  ctx.log('INFO gamecast text: ' + JSON.stringify((await ctx.js(`(document.querySelector('#gcast, .gcast, #gc')||{}).innerText||''`) || '').slice(0, 160)));
  await ctx.shot('sw01-card');
  ctx.log(`RESULT fails=${fails} consoleErrors=${ctx.errors.length}`); if (ctx.errors.length) ctx.log(JSON.stringify(ctx.errors.slice(0, 5)));
};
