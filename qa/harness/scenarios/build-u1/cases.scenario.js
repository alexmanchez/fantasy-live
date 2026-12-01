// Display cases for package U1: every assertion goes through the DOM. Run with run.js (see qa/harness/README.md).
const L = require('./lib');
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
module.exports = async ctx => {
  const T = async (mut, fn, o = {}) => {
    const s = L.liveSnap(ctx); if (mut) mut(s); await ctx.send(s); await ctx.sleep(350);
    if (o.view) { await ctx.click(o.view); await ctx.sleep(300); }
    await fn(s);
  };
  const shots = async n => { for (const th of ['dark', 'light']) { const cur = await ctx.js("document.documentElement.dataset.theme||'dark'"); if (cur !== th) { await ctx.click('#thFlip'); await ctx.sleep(300); } ctx.log('  shot', await ctx.shot(n + '-' + th)); } };
  const txt = sel => ctx.text(sel).then(t => (t || '').replace(/\s+/g, ' '));
  const all = (sel, f) => ctx.js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e=>${f})`);
  const pl = s => L.firstWithProps(s);
  const setRung = (s, pid, ser, i, o) => { const it = s.propsById[pid].find(x => x.ser === ser); Object.assign(it.ladder[i], o); return it; };
  const openPlayer = async id => { await ctx.click('#nPlayers'); await ctx.sleep(250); await ctx.js(`document.querySelector('.pcard[data-pid="${id}"]').click()`); await ctx.sleep(500); };
  const mtab = () => ctx.js(`(()=>{const t=[...document.querySelectorAll('#market table')].find(x=>/Yes ask/.test(x.innerText)); return t?t.innerText.replace(/\\s+/g,' '):''})()`);
  const noRes = { chg: null, vol: 100 };

  // 1 ladder: stale last, wide rung, empty book
  await T(s => {
    const id = pl(s).id;
    setRung(s, id, 'KXNFLRECYDS', 6, { bid: 0, ask: 0.3, last: 0.21, p: 0.21, src: 'last', ...noRes });
    setRung(s, id, 'KXNFLRECYDS', 7, { bid: 0.4, ask: 0.6, p: 0.5, src: 'mid', wide: true });
    setRung(s, id, 'KXNFLRECYDS', 8, { bid: null, ask: null, last: null, p: null, src: null });
    setRung(s, id, 'KXNFLRECYDS', 9, { bid: 0, ask: 1, last: null, p: null, src: null });
    const it = s.propsById[id].find(x => x.ser === 'KXNFLRECYDS'); it.main = { ...it.ladder[6] };
    s.__pid = id;
  }, async s => {
    await openPlayer(s.__pid);
    const t = await txt('#vPlayers');
    ok(await ctx.exists('#vPlayers .mkp.mlast'), 'stale last rung is muted (mlast)');
    ok(await ctx.js(`!!document.querySelector('#vPlayers .mtag[title^="Last trade; no two-sided"]')`), 'last tag with title');
    ok(await ctx.js(`!!document.querySelector('#vPlayers .mtag.mwide[title="Bid and ask are more than 10¢ apart"]')`), 'wide tag with title');
    ok(!/No 100¢/.test(t), 'never "No 100¢"');
    ok(!/\$\d/.test(await txt('#vPlayers .lad')), 'no $ in ladders');
    const rows = await all('#vPlayers tr[data-tk]', '[...e.children].map(c=>c.innerText.trim()).join("|")');
    ok(rows.some(r => /^\S+\|–\|–\|–\|–\|/.test(r)), 'empty book rung shows – (chance, Yes ask, No ask): ' + JSON.stringify(rows.filter(r => /–|–/.test(r)).slice(0, 3)));
    ok(await ctx.js(`!!document.querySelector('#vPlayers .lad th[title*="yesterday"]')`), 'change column header names its baseline');
    await shots('u1-ladder');
  });

  // 2 Sleeper
  await T(s => { const id = pl(s).id; const it = s.propsById[id].find(x => x.scoring === 'sleeper-ppr'); it.ladder.forEach(r => { r.hit = true; }); it.hit = '10+'; s.__pid = id; }, async s => {
    const t = await txt('#props');
    ok(/Kalshi pts \(Sleeper PPR\)/.test(t), 'Sleeper label on matchup chip');
    ok(!(await all('#props .prop', 'e.innerText')).some(x => /Sleeper/.test(x) && /✓/.test(x)), 'no tick on a Sleeper chip even if hit is flagged');
    ok(await ctx.js(`!!document.querySelector('#props [title="Kalshi settles this on Sleeper full-PPR scoring, not your league\\'s"]')`), 'Sleeper title');
    await openPlayer(s.__pid);
    ok(await ctx.js(`!!document.querySelector('#vPlayers .lad.sleeper')`) && !(await ctx.js(`!!document.querySelector('#vPlayers .lad.sleeper .hitrow, #vPlayers .lad.sleeper .pbar')`)), 'Sleeper ladder: no hit row, no progress bar');
    await shots('u1-sleeper');
  });

  // 3 Polymarket rung + null Polymarket rows
  await T(s => {
    const id = pl(s).id; const it = s.propsById[id].find(x => x.ser === 'KXNFLTD');
    it.ladder.push({ line: '1+', strike: 0.5, bid: 0.3, ask: 0.34, last: null, prev: null, status: 'active', hit: false, miss: false, ticker: null, venue: 'Polymarket', p: 0.32, src: 'mid', wide: false, chg: null, chgBase: '1h', vol: 5000, volUnit: 'usd' });
    s.__pid = id; const g = L.liveGame(s); g.pm.spread = null; g.pm.total = null;
  }, async s => {
    await openPlayer(s.__pid);
    ok(await ctx.js(`[...document.querySelectorAll('#vPlayers tr')].some(r=>/Polymarket/.test(r.innerText)&&!r.hasAttribute('data-tk'))`), 'Polymarket rung labelled and has no data-tk');
    await ctx.click('#nMatch'); await ctx.sleep(300);
    const t = await mtab();
    ok(!/O\/U 60\.5/.test(t) && !/Raiders \(-20/.test(t), 'null Polymarket spread/total rows are not rendered');
    ok(/23\.1M contracts/.test(t) && !/\$23/.test(t), 'Kalshi volume in contracts, not dollars: ' + '');
  });
  await T(s => { const g = L.liveGame(s); g.pm.spread = { ...g.pm.spread }; }, async () => {
    ok(await ctx.js(`[...document.querySelectorAll('#market table tr')].some(r=>/Polymarket/.test(r.innerText)&&/Spread/.test(r.innerText))`), 'Polymarket spread row is labelled Polymarket');
  });

  // 4 change baselines
  await T(s => { const g = L.liveGame(s); g.pm.closed = true; g.pm.chg = null; }, async () => {
    ok((await all('#market table .chg', 'e.title')).some(x => /yesterday's close/.test(x)), "Kalshi arrow title says yesterday's close");
    ok(await ctx.js(`!!document.querySelector('#market table i.mtag[title*="closed"]')`) && !(await all('#market table td:nth-child(6) .chg', 'e.title')).length, 'closed Polymarket: closed tag and no arrows');
    ok((await all('.gwrap .chg', 'e.title')).some(x => /yesterday's close/.test(x)), 'game card arrow carries its baseline in a title');
    ok(await ctx.js(`!!document.querySelector('.gwrap .chg .cb')`), 'game card arrow has a tiny suffix');
  });
  await T(s => { const g = L.liveGame(s); g.pm.closed = false; g.pm.chg = 0.05; }, async () => {
    ok((await all('#market table td:nth-child(6) .chg', 'e.title')).some(x => /1 hour ago/.test(x)), 'Polymarket arrow says 1 hour ago');
    ok(/vs close/i.test(await ctx.js(`[...document.querySelectorAll('#market table')].find(x=>/Yes ask/.test(x.innerText)).tHead.innerText`)), 'market table header names the baseline');
  });

  // 5 implied lines
  await T(null, async () => {
    const card = await txt('.gwrap:first-child');
    ok(/IMPLIED SPREAD/.test(card) && /IMPLIED FINAL/.test(card), 'implied labels on a live card');
    ok(/Kalshi median/.test(card) && !/m old/.test(card), 'fresh lines: caption, no age');
  });
  await T(s => { L.liveGame(s).kalshi.lines.asOf = s.t - 6 * 60000; }, async () => { ok(/6m old/.test(await txt('.gwrap:first-child')), 'stale lines show a muted age'); await shots('u1-implied'); });
  await T(s => { L.liveGame(s).kalshi.lines = null; }, async () => { ok(!/IMPLIED|Kalshi median/.test(await txt('.gwrap:first-child')), 'null lines: nothing rendered'); });

  // 6 thin quality, coverage, close values
  await T(s => {
    for (const side of [s.me, s.op]) for (const p of [...side.S, ...side.bn]) if (p.mkt) { p.mkt.p10 = p.mkt.floor; p.mkt.p90 = p.mkt.ceil; p.mkt.quality = 'thin'; p.mkt.coverage = [{ key: 'recYds', label: 'Rec yds', src: 'market', n: 3, nWide: 0 }, { key: 'rec', label: 'Catches', src: 'market', n: 2, nWide: 0 }, { key: 'td', label: 'TD', src: 'espn', n: 0, nWide: 0, reason: 'no quotes' }]; }
  }, async () => {
    const t = await txt('#vMarket');
    ok(/thin market/i.test(t), 'thin market tag');
    ok(/From markets: Rec yds, Catches · From ESPN: TD/.test(t), 'coverage summary line');
    ok(/P10–P90/.test(t) && !/Floor \(10%\)/.test(t), 'band labelled P10–P90');
    ok(!/our model/.test(t), 'no "our model" comparison for the Sleeper line');
    await shots('u1-thin');
  }, { view: '#nMarket' });
  await T(s => {
    for (const side of [s.me, s.op]) for (const p of [...side.S, ...side.bn]) if (p.mkt) { p.mkt.floor = p.mkt.p10 = 12.0; p.mkt.mean = 12.4; p.mkt.ceil = p.mkt.p90 = 12.7; p.live = 12.3; p.proj = 12.3; }
    ctx.mock.gamelog = () => ({ pos: 'WR', total: 120, avg: 12.5, owned: 90, rows: Array.from({ length: 10 }, (_, i) => ({ wk: i + 1, opp: 'DAL', played: true, fpts: 12.5, proj: 12 })) });
  }, async () => {
    await ctx.sleep(900);
    const r = await ctx.js(`[...document.querySelectorAll('.mband .mlab')].map(e=>{const b=e.getBoundingClientRect();return [e.innerText,b.left,b.right,b.top,b.bottom]})`);
    let over = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i][1] < r[j][2] && r[j][1] < r[i][2] && r[i][3] < r[j][4] && r[j][3] < r[i][4]) over++;
    ok(r.length >= 4 && over === 0, 'close values: ' + r.length + ' labels, ' + over + ' overlaps ' + JSON.stringify(r.map(x => x[0])));
    await shots('u1-close');
  }, { view: '#nMarket' });
  await ctx.click('#nMatch');

  // 7 Kalshi live fresh / stale / behind / absent
  await T(null, async () => { ok(await ctx.js(`document.querySelector('.gwrap:first-child .clk').dataset.clk`) === 'kalshi' && /KALSHI LIVE/.test(await txt('.gwrap:first-child')), 'fresh Kalshi: its values and the tag'); });
  await T(s => { const g = L.liveGame(s); g.klive.upd = s.t - 60000; g.klive.lastTs = s.t - 60000; g.klive.away = 99; g.clock = '3:50'; g.detail = '3:50 - 3rd'; g.clockSec = 230; }, async () => {
    const c = await txt('.gwrap:first-child');
    ok(await ctx.js(`document.querySelector('.gwrap:first-child .clk').dataset.clk`) === 'espn' && !/KALSHI LIVE/.test(c) && /3:50/.test(c) && !/\b99\b/.test(c), 'stale Kalshi: ESPN score and clock, no tag');
  });
  await T(s => { const g = L.liveGame(s); g.klive.clock = '4:30'; g.clockSec = 237; }, async () => { ok(!/KALSHI LIVE/.test(await txt('.gwrap:first-child')), 'fresh Kalshi but behind ESPN clock: ESPN used, no tag'); });
  await T(s => { delete L.liveGame(s).klive; }, async () => { const c = await txt('.gwrap:first-child'); ok(!/KALSHI LIVE/.test(c) && /3:57/.test(c), 'no Kalshi: ESPN, no tag'); });
  await T(s => { const g = L.liveGame(s); delete g.klive; g.sit.possText = ''; g.sit.dd = ''; g.sit.poss = '5'; g.drive = { ...g.drive, live: true, plays: [{ s: 60, e: 49, y: 11, t: 'x', ty: 'Pass', dd: '' }] }; }, async () => {
    const h = await ctx.js(`document.querySelector('.gwrap:first-child .gcfx') ? 'canvas' : 'none'`);
    ok(h === 'canvas' && !ctx.errors.length, 'drive-based ball position fallback renders without errors');
  });

  // 8 NaN
  await T(s => { const g = L.liveGame(s); g.kalshi.away.p = NaN; g.kalshi.away.last = NaN; g.pm.away = NaN; g.pm.fair.away.p = NaN; }, async () => {
    ok(!/NaN/.test(await txt('body')), 'no NaN text on the page');
    ctx.mock.history = () => ({ kalshi: { away: [[Date.now() - 6e5, NaN], [Date.now() - 3e5, null]], home: [] }, pm: { away: [], home: [] } });
    await ctx.js(`document.querySelector('.seg.rg')&&document.querySelector('.seg.rg').click()`); await ctx.sleep(300);
    ok(!/NaN/.test(await ctx.js(`document.getElementById('cv').innerHTML`)), 'no NaN in chart paths');
  });

  // 9 modal: ladder by keyboard, race
  await T(null, async () => {
    const now = Date.now();
    ctx.mock.mhist = async t => { if (/KXNFLTD/.test(t)) { await ctx.sleep(1200); return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.15 + i / 200, 0.14, 0.16, 5]); } return Array.from({ length: 30 }, (_, i) => [now - (30 - i) * 60000, 0.85 - i / 200, 0.8, 0.9, 5]); };
    ok(await ctx.js(`[...document.querySelectorAll('#props .prop[data-tk]')].every(e=>e.getAttribute('role')==='button'&&e.tabIndex===0)`), 'chips are role=button tabindex=0');
    await ctx.js(`(()=>{const e=[...document.querySelectorAll('#props .prop[data-tk]')].find(e=>!/KXNFLTD/.test(e.dataset.tk)); e.focus(); e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));})()`); await ctx.sleep(600);
    ok(await ctx.exists('#modal .mlad .ladt'), 'Enter on a chip opens the modal with the ladder table');
    const rows = await ctx.count('#modal .ladt tbody tr'); ok(rows >= 2, 'ladder rows: ' + rows);
    ok(/Yes ask/.test(await txt('#modal .ladt')) && /No ask/.test(await txt('#modal .ladt')) && /Venue/.test(await txt('#modal .ladt')), 'ladder columns: line, chance, yes ask, no ask, venue');
    ok(/since/.test(await txt('#modal .leg')), 'chart modal says "since <time>"');
    await shots('u1-modal');
    await ctx.js(`document.getElementById('mClose').click()`);
    await ctx.js(`(()=>{const a=[...document.querySelectorAll('#props .prop[data-tk]')].find(e=>/KXNFLTD/.test(e.dataset.tk)); a.click();})()`); await ctx.sleep(100);
    await ctx.js(`document.getElementById('mClose').click()`); await ctx.sleep(50);
    await ctx.js(`(()=>{const b=[...document.querySelectorAll('#props .prop[data-tk]')].find(e=>!/KXNFLTD/.test(e.dataset.tk)); window.__B=b.dataset.lbl; b.click();})()`);
    await ctx.sleep(2000);
    const h2 = await txt('#modal h2'), lv = await txt('#modal .leg .v');
    ok(h2 === (await ctx.js('window.__B')) && Number((lv.match(/^\d+/) || [0])[0]) > 50, 'race: title ' + JSON.stringify(h2) + ' with its own chart (' + lv.slice(0, 6) + ')');
    await ctx.js(`document.getElementById('mClose').click()`);
    await ctx.js(`[...document.querySelectorAll('#props .prop[data-tk]')].find(e=>/KXNFLTD/.test(e.dataset.tk)).click()`); await ctx.sleep(80);
    await ctx.js(`document.getElementById('mClose').click()`); await ctx.sleep(1600);
    ok(!(await ctx.exists('#modal .dlg')), 'a closed modal stays closed when the late answer arrives');
  });

  // 10 failed then recovered bio and game log
  await T(s => { s.__pid = s.me.S.filter(x => x.id > 0)[3].id; }, async s => {
    let n = 0, m = 0;
    ctx.mock.gamelog = () => (n++ < 1 ? { error: 'boom', rows: [] } : { pos: 'WR', total: 50, avg: 10, owned: 50, rows: [{ wk: 1, opp: 'DAL', played: true, fpts: 10, proj: 9 }] });
    ctx.mock.player = id => (m++ < 1 ? { error: 'boom' } : { id, name: 'Recovered Name', pos: 'WR', team: 'X', teamAb: 'X', status: 'Active' });
    await openPlayer(s.__pid);
    ok(/Couldn't load the game log/.test(await txt('#glog')) && await ctx.exists('#glog .retry'), 'failed game log shows Retry');
    ok(await ctx.exists('#vPlayers .retry[data-retry="bio"]'), 'failed bio shows Retry');
    const c0 = ctx.calls.filter(c => c.ch === 'gamelog').length; await ctx.sleep(1500);
    ok(ctx.calls.filter(c => c.ch === 'gamelog').length === c0, 'no retry storm inside 15 s');
    await ctx.click('#glog .retry'); await ctx.sleep(600); await ctx.click('#vPlayers .retry[data-retry="bio"]'); await ctx.sleep(600);
    ok(!/Couldn't load/.test(await txt('#glog')) && /Recovered Name/.test(await txt('#vPlayers')), 'recovered after Retry');
  });

  // 11 dropped player, ordering
  await T(s => { s.__pid = pl(s).id; }, async s => {
    await openPlayer(s.__pid);
    const s2 = L.liveSnap(ctx); const id = s.__pid;
    for (const side of [s2.me, s2.op]) { side.S = side.S.filter(x => x.id !== id); side.bn = (side.bn || []).filter(x => x.id !== id); }
    for (const m of s2.league || []) for (const sd of [m.h, m.a]) { sd.S = (sd.S || []).filter(x => x.id !== id); sd.bn = (sd.bn || []).filter(x => x.id !== id); }
    await ctx.send(s2); await ctx.sleep(400);
    ok(/no longer on a roster/.test(await txt('#vPlayers')) && await ctx.exists('#pBack'), 'dropped player: message with a back button');
    await ctx.click('#pBack'); await ctx.sleep(300);
    ok(await ctx.exists('.pcard'), 'back returns to the list');
    const order = await ctx.js(`(()=>{const g=document.querySelector('#vPlayers .pgrid'); return [...g.querySelectorAll('.pcard')].map(c=>/\\d:\\d\\d - /.test(c.innerText)?'L':/final/i.test(c.innerText)?'F':'P').join('')})()`);
    ok(!/FL|FP|PL/.test(order), 'Players order Live, Upcoming, Final: ' + order);
    ok(!/No Kalshi props listed/.test(await txt('#vPlayers')), 'no repeated "No Kalshi props listed" on the list');
    ok(!/WR · WR|RB · RB|QB · QB|TE · TE/.test(await txt('#vPlayers')), 'no duplicated "WR · WR"');
    await shots('u1-players');
  });
  console.log(`SUMMARY: ${fails} failure(s), ${ctx.errors.length} console error(s)`);
};
