'use strict';
// SW2-02 (Kalshi 429 vs props) and SW2-03/04 (touchdown feed items) independent checks.  Run: node qa/round3/sw.js
const L = require('./lib'); const { M, net, mode, ok, bad, sleep } = L;
const out = []; const rec = (name, pass, detail) => out.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + detail : ''}`);
const info = s => out.push('INFO  ' + s);
const row = (ser, name, strike) => ({ ticker: `${ser}-26NOV30MIABUF-BUFJCOOK4-${strike}`, yes_sub_title: `${name}: ${strike + 0.5}+`, floor_strike: strike, last_price_dollars: '0.5', yes_bid_dollars: '0.40', yes_ask_dollars: '0.45', status: 'active', volume_fp: '10' });
const NS = 7; // PROP_SERIES count (6 props + FFPTS)
const SER = ['KXNFLTD', 'KXNFLRECYDS', 'KXNFLRSHYDS', 'KXNFLPASSYDS', 'KXNFLREC', 'KXNFLPASSTDS'];
const hits = []; const plan = {};   // plan[ser] = status | 'empty' | undefined(ok)
mode.kalshi = url => {
  const ser = (/events\/(KXNFL[A-Z]+)-/.exec(url) || [])[1]; hits.push(ser);
  const p = plan[ser];
  if (typeof p === 'number') return bad(p, '30');
  if (p === 'empty') return ok({ event: { markets: [] } });
  return ok({ event: { markets: [row(ser, 'James Cook', 59)] } });
};
const reset = () => { net.reset(); hits.length = 0; for (const k in plan) delete plan[k]; };
const summ = c => c ? `t=${c.t ? 'set' : 0} rows=${c.v.length} series=[${Object.keys(c.series).map(k => k.replace('KXNFL', '')).join(',')}] retryIn=${c.retryAt ? Math.round((c.retryAt - Date.now()) / 1000) + 's' : 0}` : 'none';
(async () => {
  // a) first request of a never-fetched game is 429
  reset(); delete M.propCache.A; plan.KXNFLTD = 429;
  let v = await M.propsForGame('A', 0);
  info('a) first request 429, no cache: ' + summ(M.propCache.A) + ' requests=' + hits.length);
  rec('a1 returns an empty list, not a crash', Array.isArray(v) && v.length === 0);
  rec('a2 stops after the 429 (1 request, no hammering)', hits.length === 1, 'hits=' + hits.length);
  rec('a3 retryAt scheduled', M.propCache.A.retryAt > Date.now());
  const c0 = M.propCache.A; rec('a4 asOf/t is 0 (no time claimed)', c0.t === 0);
  // propsCached must not retry before the cooldown, must retry after
  hits.length = 0; delete plan.KXNFLTD; M.propsCached('A', true); await sleep(60);
  rec('a5 propsCached does not ask during the cooldown', hits.length === 0, 'hits=' + hits.length);
  M.propCache.A.retryAt = Date.now() - 1; M.propCache.A.tried = Date.now() - 20000; reset(); M.propsCached('A', true); await sleep(1200);
  info('a6 after cooldown: ' + summ(M.propCache.A));
  rec('a7 recovery fills all six series', Object.keys(M.propCache.A.series).length === NS && M.propCache.A.v.length === NS);

  // b) mid-series 429 with a full good cache
  reset(); delete M.propCache.B; await M.propsForGame('B', 0);
  const before = Object.fromEntries(Object.entries(M.propCache.B.series).map(([k, x]) => [k, x.t])); const goodRows = M.propCache.B.v.length;
  await sleep(40); reset(); plan.KXNFLRSHYDS = 429;
  v = await M.propsForGame('B', 0);
  const c = M.propCache.B; const after = Object.fromEntries(Object.entries(c.series).map(([k, x]) => [k, x.t]));
  info('b) mid-series 429 on 3rd series: ' + summ(c) + ' requests=' + hits.join(','));
  rec('b1 no rows lost', v.length === goodRows, v.length + ' vs ' + goodRows);
  rec('b2 series before the 429 refreshed; the 429 series and later ones keep their old time', after.KXNFLTD > before.KXNFLTD && after.KXNFLRECYDS > before.KXNFLRECYDS && ['KXNFLRSHYDS','KXNFLPASSYDS','KXNFLREC','KXNFLPASSTDS'].every(k => after[k] === before[k]));
  rec('b3 c.t is the oldest series time', c.t === Math.min(...Object.values(after)));
  const rowAges = Object.fromEntries(v.map(r => [r.ser.slice(5), r.asOf === after[r.ser] ? 'own series time' : 'WRONG']));
  rec('b3b every row carries its own series time', Object.values(rowAges).every(x => x === 'own series time'));
  hits.length = 0; v = await M.propsForGame('B', 0);
  rec('b4 asking again inside the cooldown keeps everything, no network', v.length === goodRows && M.propCache.B.t === c.t && hits.length === 0, 'hits=' + hits.length);
  for (let i = 0; i < 5; i++) { reset(); for (const s of SER) plan[s] = 429; await M.propsForGame('B', 0); }
  rec('b5 five rounds of all-429 keep all rows and times', M.propCache.B.v.length === goodRows && M.propCache.B.t === c.t);
  const tOld = c.t;
  // c) recovery
  reset(); v = await M.propsForGame('B', 0);
  rec('c1 recovery refreshes all and t moves forward', M.propCache.B.t > tOld && v.every(r => r.asOf > tOld), summ(M.propCache.B));
  // d) 500 on one series: others refresh, failed keeps rows
  await sleep(30); reset(); plan.KXNFLPASSYDS = 500; const t1 = M.propCache.B.series.KXNFLPASSYDS.t; v = await M.propsForGame('B', 0);
  rec('d1 500 on one series: keeps its rows with their own asOf, others refresh, loop continues past it', v.length === goodRows && v.find(r => r.ser === 'KXNFLPASSYDS').asOf === t1 && v.find(r => r.ser === 'KXNFLPASSTDS').asOf > t1 && hits.length === 7, 'hits=' + hits.length);
  rec('d2 a 500 schedules no cooldown (retries on the normal ttl)', M.propCache.B.retryAt === 0);
  // e) no cache + mid-series 429 (partial first load), then recovery
  reset(); delete M.propCache.E; plan.KXNFLRSHYDS = 429; v = await M.propsForGame('E', 0);
  info('e) first load, 429 on 3rd series: ' + summ(M.propCache.E));
  rec('e1 partial rows kept (2 series)', v.length === 2);
  // 429 hits again at the same series on the retry: does it ever reach series 4-6?
  M.propCache.E.retryAt = 0; reset(); plan.KXNFLRSHYDS = 429; await M.propsForGame('E', 0);
  info('e2 retry with the same series still 429: series stored=' + Object.keys(M.propCache.E.series).length + ' (the three later series are never reached while series 3 keeps failing)');
  // f) 200 with empty markets for a series after a good load
  reset(); delete M.propCache.F; await M.propsForGame('F', 0); await sleep(10); reset(); plan.KXNFLTD = 'empty'; v = await M.propsForGame('F', 0);
  info('f) a 200 with an empty market list for one series replaces its rows: TD rows now ' + v.filter(r => r.ser === 'KXNFLTD').length + ' (inferred: Kalshi returning an empty event transiently would blank that series; the 429 path itself is safe)');
  // g) 503 / backoff flag treated like 429
  reset(); delete M.propCache.G; await M.propsForGame('G', 0); const gt = M.propCache.G.t; await sleep(10); reset(); plan.KXNFLRECYDS = 503; v = await M.propsForGame('G', 0);
  rec('g1 503 behaves like 429 (no loss, cooldown)', v.length === M.propCache.G.v.length && v.length >= 6 && M.propCache.G.retryAt > Date.now() && M.propCache.G.t === gt);

  // ---------- touchdown feed ----------
  const BUF = { id: 'g1', home: { ab: 'BUF', name: 'Bills', loc: 'Buffalo' }, away: { ab: 'MIA', name: 'Dolphins', loc: 'Miami' } };
  const mk = (id, n, full, pos) => ({ id, n, full, pos, act: 0, head: '', g: { ab: pos === 'D/ST' ? 'MIA' : 'BUF' } });
  const COOK = mk(1, 'J. Cook', 'James Cook', 'RB'), BASS = mk(2, 'T. Bass', 'Tyler Bass', 'K'), ALLEN = mk(3, 'J. Allen', 'Josh Allen', 'QB'), SHAK = mk(4, 'K. Shakir', 'Khalil Shakir', 'WR'), DST = mk(5, 'Dolphins D/ST', 'Dolphins D/ST', 'D/ST'), COOK2 = mk(6, 'D. Cook', 'Dalvin Cook', 'RB');
  const C = { tid: 1, team: 'Team A', tot: 50, oppName: 'Team B', oppTot: 40, mine: true, opp: false };
  const clr = () => { M.feed.length = 0; for (const k in M.playRing) delete M.playRing[k]; };
  const T0 = 1e12;
  const f = () => M.feed.map(x => `${x.n}:d=${x.d}${x.td ? ' TD' + (x.scorer ? '(scorer)' : '(passer)') : ''}${x.kind ? ' ' + x.kind : ''}${x.corr ? ' CORR' : ''}${x.unmatched ? ' UNMATCHED' : ''}`).join(' | ');
  const RUN = 'J.Cook up the middle for 5 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
  const PASS = '(Shotgun) J.Allen pass short right to K.Shakir for 12 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.';
  const tds = () => M.feed.filter(x => x.td).length;
  // 1 rushing TD
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 8000); M.feedChange(BASS, 1, BUF, C, T0 + 8000);
  info('1 rushing TD + XP: ' + f()); rec('1 one TD item (scorer), kicker not td', tds() === 1 && M.feed.find(x => x.n === 'J. Cook').scorer === true && !M.feed.find(x => x.n === 'T. Bass').td);
  // 2 passing TD both mine
  clr(); M.ringAdd('g1', PASS, T0); M.feedChange(ALLEN, 4, BUF, C, T0 + 8000); M.feedChange(SHAK, 7.2, BUF, C, T0 + 8000); M.feedChange(BASS, 1, BUF, C, T0 + 8000);
  info('2 pass TD, QB + WR mine: ' + f()); rec('2 WR scorer td, QB td flagged passer(scorer:false), kicker none', tds() === 2 && M.feed.find(x => x.n === 'K. Shakir').scorer === true && M.feed.find(x => x.n === 'J. Allen').scorer === false);
  // 3 passing TD only passer mine
  clr(); M.ringAdd('g1', PASS, T0); M.feedChange(ALLEN, 4, BUF, C, T0 + 8000);
  info('3 pass TD, only QB mine: ' + f()); rec('3 passer item exists with td+scorer:false (small toast, not full celebration)', M.feed[0] && M.feed[0].td && M.feed[0].scorer === false);
  // 3b QB passing TD worth 6 pts in a 6-pt league
  clr(); M.ringAdd('g1', PASS, T0); M.feedChange(ALLEN, 6, BUF, C, T0 + 8000);
  info('3b 6-pt passing TD league, QB only: ' + f());
  // 3c QB with only 3.x points from a TD pass (4pt/TD league scoring + yards counted separately): d<4
  clr(); M.ringAdd('g1', PASS, T0); M.feedChange(ALLEN, 2.5, BUF, C, T0 + 8000);
  info('3c QB +2.5 on TD pass (yardage part only): ' + f());
  // 4 extra point alone / 2-pt
  clr(); M.ringAdd('g1', 'T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.', T0); M.feedChange(BASS, 1, BUF, C, T0 + 5000);
  info('4a extra point text alone: ' + f()); rec('4a XP alone not td', tds() === 0);
  clr(); M.ringAdd('g1', 'TWO-POINT CONVERSION ATTEMPT. J.Allen pass to K.Shakir is GOOD.', T0); M.feedChange(SHAK, 2, BUF, C, T0 + 5000); M.feedChange(ALLEN, 2, BUF, C, T0 + 5000);
  info('4b two-point conversion: ' + f()); rec('4b 2-pt conversion not td', tds() === 0);
  clr(); M.ringAdd('g1', 'J.Cook up the middle for 5 yards, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. J.Allen pass to K.Shakir is GOOD.', T0); M.feedChange(COOK, 6, BUF, C, T0 + 5000); M.feedChange(SHAK, 2, BUF, C, T0 + 5000);
  info('4c TD then 2-pt in one text: ' + f()); rec('4c only the scorer is td; 2-pt receiver not td', tds() === 1);
  // 5 defensive TD
  const PICK6 = '(Shotgun) J.Allen pass deep middle intended for K.Shakir INTERCEPTED by J.Poyer at MIA 30. J.Poyer for 30 yards, TOUCHDOWN.';
  const PICK6b = 'J.Allen pass deep middle intended for K.Shakir INTERCEPTED by J.Poyer (Dolphins) at MIA 30. J.Poyer for 30 yards, TOUCHDOWN.';
  const FUMB = 'J.Cook fumbles, recovered by M.Chubb at BUF 20. M.Chubb for 20 yards, TOUCHDOWN.';
  const PUNT = 'Z.Mann punt for 41 yards, returned by J.Waddle for 62 yards, TOUCHDOWN.';
  for (const [nm, t] of [['pick-six (typical ESPN text, no team name)', PICK6], ['pick-six text naming the team', PICK6b], ['fumble return TD (no team name)', FUMB], ['punt return TD by a MIA player (no team name)', PUNT]]) {
    clr(); M.ringAdd('g1', t, T0); M.feedChange(DST, 6, BUF, C, T0 + 8000);
    info('5 D/ST ' + nm + ': ' + f()); rec('5 D/ST TD celebrates: ' + nm, tds() === 1);
  }
  // 5b D/ST sack plays should not be td
  clr(); M.ringAdd('g1', 'J.Allen sacked at BUF 20 for -8 yards (C.Wilkins).', T0); M.feedChange(DST, 1, BUF, C, T0 + 3000); info('5b D/ST sack: ' + f());
  // 6 overturned TD
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 8000); M.feedChange(COOK, -6, BUF, C, T0 + 70000);
  info('6 TD +6 then overturned -6 at +62 s: ' + (f() || '(item removed)')); rec('6 net-zero item removed from the feed', M.feed.length === 0);
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 8000); M.feedChange(COOK, -6, BUF, C, T0 + 90000);
  info('6b overturned 82 s after (flip window is 60 s): ' + f()); rec('6b still folds when review takes > 60 s', M.feed.length === 0, 'items=' + M.feed.length);
  // 7 text replaced before points arrive
  clr(); M.ringAdd('g1', RUN, T0); M.ringAdd('g1', 'Kickoff', T0 + 15000); M.ringAdd('g1', 'J.Allen pass incomplete', T0 + 45000);
  M.feedChange(COOK, 6, BUF, C, T0 + 100000); info('7a +100 s, two plays later: ' + f()); rec('7a matched', tds() === 1);
  clr(); M.ringAdd('g1', RUN, T0); for (let i = 0; i < 13; i++) M.ringAdd('g1', 'play ' + i, T0 + 1000 * (i + 1));
  M.feedChange(COOK, 6, BUF, C, T0 + 60000); info('7b 13 plays later inside 3 min (ring holds 12): ' + f()); rec('7b matched even after 13 plays (ring size)', tds() === 1);
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 200000); info('7c points land 200 s later: ' + f()); rec('7c late (>3 min) is not a false stat correction', !M.feed[0].corr, 'corr=' + !!M.feed[0].corr + ' unmatched=' + !!M.feed[0].unmatched);
  // 7d points arrive BEFORE the text is in the ring
  clr(); M.feedChange(COOK, 6, BUF, C, T0 + 1000); M.ringAdd('g1', RUN, T0 + 6000);
  info('7d ESPN points before the play text reaches the app: ' + f()); rec('7d never celebrates, never says correction', !M.feed[0].td && !M.feed[0].corr && M.feed[0].unmatched);
  // 8 two steps
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 0.5, BUF, C, T0 + 5000); M.feedChange(COOK, 6, BUF, C, T0 + 35000);
  info('8a +0.5 then +6: ' + f()); rec('8a one td item', tds() === 1);
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 5000); M.feedChange(COOK, 0.5, BUF, C, T0 + 35000);
  info('8b +6 then +0.5: ' + f()); rec('8b one item', M.feed.length === 1 && tds() === 1);
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 2, BUF, C, T0 + 5000); M.feedChange(COOK, 4, BUF, C, T0 + 35000); M.feedChange(COOK, 0.5, BUF, C, T0 + 65000);
  info('8c +2 then +4 then +0.5: ' + f()); rec('8c exactly one TD flag', tds() === 1);
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 3.5, BUF, C, T0 + 5000); M.feedChange(COOK, 2.5, BUF, C, T0 + 35000);
  info('8d +3.5 then +2.5 (no step reaches 4): ' + f()); rec('8d TD flagged once the TD arrives', tds() === 1, 'never celebrates if no single step >= 4');
  // 9 same-surname players
  clr(); M.ringAdd('g1', RUN, T0); M.feedChange(COOK, 6, BUF, C, T0 + 8000); M.feedChange(COOK2, 6, BUF, C, T0 + 8000);
  info('9 two Cooks on my roster, one text: ' + f()); rec('9 only the right Cook is td', tds() === 1);
  // 10 two TDs same player same game within 3 min
  clr(); M.ringAdd('g1', RUN, T0); M.ringAdd('g1', 'J.Cook up the middle for 2 yards, TOUCHDOWN.', T0 + 100000); M.feedChange(COOK, 6, BUF, C, T0 + 105000); M.feedChange(COOK, 6, BUF, C, T0 + 165000);
  info('10 two different TDs by one player within 3 min: ' + f()); rec('10 second TD gets its own item (newest text wins; distinct play text)', tds() === 2, 'tds=' + tds());
  console.log(out.join('\n')); process.exit(0);
})().catch(e => { console.log(out.join('\n')); console.log('CRASH', e); process.exit(1); });
