// R2 Commissioner: viewing another matchup, bye, Season tab for several league shapes, standings widget, K / DST game log.
// node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r2-commissioner/02-viewing-season.scenario.js --out=qa/shots/r2-commissioner
const fs = require('fs'), path = require('path');
const J = x => JSON.stringify(x);
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SIM = require(path.join(ROOT, 'seasonsim.js'));
module.exports = async ctx => {
  const dir = path.join(ROOT, 'qa/fixtures/new');
  const base = ctx.load(path.join(dir, fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().pop()));
  const clone = o => JSON.parse(JSON.stringify(o));
  const map = Object.fromEntries((base.teams || []).map((t, i) => [t.id, 'Team ' + String.fromCharCode(65 + i)]));
  const scrub = s => {
    const fix = x => { if (x && typeof x === 'object') { if (typeof x.id === 'number' && x.id < 100 && map[x.id] && typeof x.name === 'string' && !x.pos && !x.slotName) { x.name = map[x.id]; if ('logo' in x) x.logo = ''; } for (const k in x) fix(x[k]); } };
    fix(s); s.leagueName = 'Test League';
    for (const f of s.feed || []) { f.team = map[f.tid] || 'Team'; f.oppName = 'Opponent'; }
    if (s.season) { s.season.names = Object.fromEntries(Object.keys(s.season.names).map(k => [k, map[k] || 'Team ' + k])); s.season.logos = {}; for (const r of s.season.standings) { r.name = map[r.id]; r.logo = ''; } }
    return s;
  };
  const ok = scrub(clone(base)); let seq = 100; ok.seq = ++seq;
  const mine = ok.myId;
  const send = async s => { s.seq = ++seq; s.t = Date.now(); await ctx.send(s); await ctx.sleep(450); };
  const page = async () => (await ctx.js("document.body.innerText")).split('\n').map(x => x.trim()).filter(Boolean);
  const hero = async () => ((await ctx.text('#hero')) || '').replace(/\s+/g, ' ').slice(0, 200);

  await ctx.js("localStorage.setItem('fl.tour','1')"); await ctx.reload();
  // ---- A. my matchup baseline ----
  await send(clone(ok));
  const mineLines = (await page()).filter(l => /\b(you|your|yours|them|their)\b/i.test(l));
  ctx.log('A baseline "you/your" lines:', mineLines.length);

  // ---- B. viewing another matchup (owner has a team) ----
  const other = ok.league.find(m => m.h.id !== mine && m.a.id !== mine);
  const viewing = clone(ok); viewing.focusId = other.h.id;
  const pk = (s, side) => ({ ...side, rec: side.rec, streak: '', leftN: 0, liveN: 0, doneN: 0, sd: 0, S: side.S, bn: side.bn, winProb: side.winProb, espn: side.espn });
  viewing.me = pk(viewing, clone(other.h)); viewing.op = pk(viewing, clone(other.a)); viewing.wp = other.wp;
  // lineup advice that main would build for the focused team, to prove the renderer hides it
  viewing.alerts = [{ lvl: 'red', html: '<b>P. Player</b> (QB) is on bye and in your lineup. Swap him before kickoff.' }, { lvl: 'warn', html: 'Start <b>A. Bench</b> (12.0) over <b>B. Starter</b> (4.0) at WR: +8.0. Neither has kicked off.' }];
  viewing.swings = ok.swings; viewing.byGame = ok.byGame; viewing.hist = []; viewing.props = ok.props; viewing.propsById = ok.propsById;
  await send(viewing);
  ctx.log('B viewing bar:', J(((await ctx.text('#viewing')) || '').replace(/\s+/g, ' ')), ' back button:', await ctx.exists('#viewing [data-mu]'));
  ctx.log('B hero:', await hero()); ctx.log('B games title:', J(await ctx.text('#gTitle')), ' insights:', J((((await ctx.text('#insights')) || '').replace(/\s+/g, ' ')).slice(0, 150)));
  ctx.log('B advice hidden (alerts rendered):', await ctx.count('#insights .al.red, #insights .al.warn'), '  alerts text anywhere:', (await page()).some(l => /Swap him before kickoff|Start A\. Bench/.test(l)));
  const vl = (await page()).filter(l => /\b(you|your|yours)\b/i.test(l) && !/^(YOU|YOUR PLAYER)$/.test(l));
  ctx.log('B lines still saying you/your while viewing:', J(vl.slice(0, 14)));
  ctx.log('B feed tabs/feed items tagged mine:', await ctx.count('#feed .mine, #feed [class*="mine"]'), ' ticker YOUR PLAYER tags:', await ctx.js("document.getElementById('ticker2').innerText.includes('YOUR PLAYER')"));
  ctx.log('B shot', await ctx.shot('g-viewing-other'));
  ctx.log('B hero chip:', J(await ctx.text('#youChip')));
  const n = ctx.calls.length; await ctx.click('#viewing [data-mu]'); ctx.log('B Back click ->', J(ctx.calls.slice(n).map(c => c.ch + ' ' + J(c.args))), ' expected focus', mine);
  await ctx.click('#league [data-mu]'); ctx.log('B scoreboard row click ->', J(ctx.calls.slice(-1).map(c => c.ch + ' ' + J(c.args))));

  // ---- C. my team on bye ----
  const bye = clone(ok); bye.bye = true; delete bye.me; delete bye.op; delete bye.alerts; delete bye.swings; delete bye.byGame; delete bye.hist; delete bye.wp; delete bye.props; delete bye.propsById; bye.league = bye.league.filter(m => m.h.id !== mine && m.a.id !== mine); bye.focusId = mine;
  await send(bye);
  ctx.log('C bye hero:', await hero(), '| banner', J(((await ctx.text('#banner')) || '').trim()), '| chip', J(await ctx.text('#youChip')));
  for (const tab of ['#nPlayers', '#nMarket', '#nSeason']) { await ctx.click(tab); await ctx.sleep(150); ctx.log('C', tab, J((((await ctx.text('.pview:not(.hid)')) || '').replace(/\s+/g, ' ')).slice(0, 150))); }
  await ctx.click('#nMatch');
  ctx.log('C shot', await ctx.shot('h-bye'));
  // bye + viewing another
  const byeV = clone(viewing); byeV.bye = true; await send(byeV);
  ctx.log('C2 bye + viewing: bar', J(((await ctx.text('#viewing')) || '').replace(/\s+/g, ' ')), 'back', await ctx.exists('#viewing [data-mu]'));

  // ---- D. standings widget ----
  const st = clone(ok); st.standings = st.standings.map((r, i) => ({ ...r, t: i === 0 ? 1 : 0, pt: i === 0 ? (r.pt || 0) + 1 : r.pt })); await send(st);
  const stTxt = await ctx.text('#standings'); ctx.log('D standings head:', J(((stTxt || '').split('\n').slice(0, 4).join(' | '))), ' row0:', J(((await ctx.js("document.querySelector('#standings tbody tr').innerText")) || '').replace(/\s+/g, ' ')));
  const off = clone(ok); off.standingsOff = true; await send(off); ctx.log('D standingsOff text:', J(((await ctx.text('#standings')) || '').replace(/\s+/g, ' ')));
  const off2 = clone(ok); off2.week = 15; off2.season = null; await send(off2); ctx.log('D playoff week 15, season cache not ready (standingsOff false): standings rows =', await ctx.count('#standings tbody tr'), 'head', J(((await ctx.text('#standings')) || '').split('\n')[0]));

  // ---- E. Season tab for several league shapes (real seasonsim output) ----
  const proMap = {}; for (let t = 1; t <= 34; t++) { proMap[t] = { ab: 'T' + t, games: {} }; for (let w = 1; w <= 18; w++) if (w !== 5 + (t % 8)) proMap[t].games[w] = [{ homeProTeamId: t, awayProTeamId: t % 30 + 1, date: 0 }]; }
  function mk({ n = 12, regN = 14, cur = 10, nPO = 6, post = false, ties = false, rule, long = false, slots }) {
    const teams = [], sched = [];
    for (let i = 1; i <= n; i++) {
      const roster = [], add = (pos, k, ros) => roster.push({ lineupSlotId: pos === 5 ? 17 : 20, playerPoolEntry: { player: { id: i * 100 + k, defaultPositionId: pos, proTeamId: 1 + ((i + k) % 30), injuryStatus: 'ACTIVE', stats: [{ seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, appliedTotal: ros * (18 - cur + 1) }] } } });
      add(1, 0, 18 + i); add(2, 2, 14); add(2, 3, 11); add(3, 5, 13); add(3, 6, 12); add(4, 8, 8); add(5, 9, 7); add(16, 10, 7);
      const gp = cur - 1, w = Math.round(gp * i / (n + 1)), t = ties && i % 3 === 0 ? 1 : 0;
      teams.push({ id: i, name: long && i === 2 ? 'Team ' + 'W'.repeat(60) : long && i === 3 ? 'A Very Long Fantasy Team Name That Keeps Going On' : 'Team ' + String.fromCharCode(64 + i), logo: '', playoffSeed: post ? i : 0, record: { overall: { wins: w, losses: gp - w - t, ties: t, pointsFor: 100 * gp + i * 7.5, pointsAgainst: 90 * gp, gamesBack: i, streakType: 'WIN', streakLength: 1 } }, roster: { entries: roster } });
    }
    for (let wk = 1; wk <= regN; wk++) for (let j = 1; j + 1 <= n; j += 2) sched.push({ matchupPeriodId: wk, home: { teamId: j, totalPoints: wk < cur ? 100 + (j * 3 + wk) % 40 : 0, winProbability: .5 }, away: { teamId: j + 1, totalPoints: wk < cur ? 100 + (j * 5 + wk) % 40 : 0 } });
    if (post) for (const [h, a, w] of [[3, 6, 'HOME'], [4, 5, 'AWAY']]) sched.push({ matchupPeriodId: regN + 1, playoffTierType: 'WINNERS_BRACKET', home: { teamId: h, totalPoints: 120 }, away: { teamId: a, totalPoints: 110 }, winner: w });
    return { seasonId: 2026, scoringPeriodId: cur, status: { currentMatchupPeriod: cur, finalScoringPeriod: 18 }, settings: { scheduleSettings: { matchupPeriodCount: regN, playoffTeamCount: nPO, playoffSeedingRule: rule, matchupPeriods: { [regN + 1]: [regN + 1 - 0] } }, rosterSettings: { lineupSlotCounts: slots || { 0: 1, 2: 2, 4: 2, 6: 1, 16: 1, 17: 1, 23: 1 } } }, teams, schedule: sched };
  }
  const shapes = { '12t-6po': {}, '12t-8po': { nPO: 8 }, '10t-4po': { n: 10, nPO: 4 }, '12t-12po': { nPO: 12 }, '12t-2po': { nPO: 2 }, '12t-3po': { nPO: 3 }, '14t-long-names-ties': { n: 14, long: true, ties: true }, 'playoffs-phase': { cur: 15, post: true }, 'h2h-rule': { rule: 'H2H_RECORD' } };
  for (const [name, o] of Object.entries(shapes)) {
    const d = mk(o), z = SIM.simulate({ d, liveMs: [], proMap, log: () => {} });
    const s = clone(ok); s.season = z; s.myId = 3; s.standings = ok.standings; s.playoff = z.nPO; await send(s);
    await ctx.click('#nSeason'); await ctx.sleep(400);
    const txt = ((await ctx.text('#vSeason')) || '').replace(/\s+/g, ' ');
    const w = await ctx.js("[document.documentElement.scrollWidth, document.documentElement.clientWidth]");
    const wrapped = await ctx.js("[...document.querySelectorAll('#vSeason td.nw')].filter(e=>e.getBoundingClientRect().height>26).length");
    ctx.log(`E ${name}: nPO=${z.nPO} bracket=${!!z.bracket} rounds=${z.bracket ? z.bracket.rounds.length : 0} byes=${z.bracket ? z.bracket.byes.length : 0} horizontalScroll=${w[0] > w[1]} (${w[0]}/${w[1]}) wrappedRecordCells=${wrapped} notes=${J((txt.match(/This league seeds by[^.]*\./) || [''])[0])}`);
    if (['12t-8po', '14t-long-names-ties', 'playoffs-phase', '12t-3po'].includes(name)) ctx.log('E shot', await ctx.shot('s-' + name, { full: true }));
    if (name === 'playoffs-phase') ctx.log('E playoffs-phase headings:', J(await ctx.js("[...document.querySelectorAll('#vSeason .h span:first-child')].map(e=>e.innerText)")), ' bracket headers:', J(await ctx.js("[...document.querySelectorAll('#vSeason .bh')].map(e=>e.innerText)")));
    if (name === '14t-long-names-ties') ctx.log('E ties row texts:', J(await ctx.js("[...document.querySelectorAll('#vSeason .stbl')[0].querySelectorAll('tbody tr')].slice(0,4).map(r=>r.innerText.replace(/\\s+/g,' '))")));
    await ctx.click('#nMatch');
  }
  // degraded + zero sims
  { const d = mk({}); const z = SIM.simulate({ d, liveMs: [], proMap: {}, log: () => {} }); const s = clone(ok); s.season = z; await send(s); await ctx.click('#nSeason'); await ctx.sleep(300); ctx.log('E degraded (no schedule):', J((((await ctx.text('#vSeason')) || '').replace(/\s+/g, ' ')).slice(0, 260))); ctx.log('E shot', await ctx.shot('s-degraded')); await ctx.click('#nMatch'); }
  // viewport 980x640 for the season tab
  { const d = mk({ n: 14, long: true }); const z = SIM.simulate({ d, liveMs: [], proMap, log: () => {} }); const s = clone(ok); s.season = z; await send(s); await ctx.click('#nSeason'); await ctx.resize(980, 640); await ctx.sleep(400); const w = await ctx.js("[document.documentElement.scrollWidth, document.documentElement.clientWidth]"); ctx.log('E 980x640 14 teams long names: scrollWidth/clientWidth', J(w)); ctx.log('E shot', await ctx.shot('s-980')); await ctx.resize(1500, 940); await ctx.click('#nMatch'); }

  // ---- F. game log for K / D-ST, from the mock the way main.gameLog builds rows ----
  const rows = Array.from({ length: 18 }, (_, i) => ({ wk: i + 1, opp: i === 6 ? 'BYE' : i === 2 ? 'DNP' : (i % 2 ? '@' : '') + 'DAL', played: i < 10 && i !== 2 && i !== 6, fpts: i < 10 && i !== 2 && i !== 6 ? 8 + i : null, proj: 8, cmp: null, att: null, passYds: null, passTd: null, int: null, car: null, rushYds: null, rushTd: null, rec: null, recYds: null, recTd: null, tgt: null }));
  ctx.mock.gamelog = () => ({ pos: 'K', total: 99, avg: 9.9, owned: 80, rows });
  await send(clone(ok)); await ctx.click('#nPlayers'); await ctx.sleep(300);
  const kBtn = await ctx.js("(()=>{const c=[...document.querySelectorAll('[data-pid]')];return c.length})()");
  const idK = ok.me.S.find(p => p.pos === 'K') ? ok.me.S.find(p => p.pos === 'K').id : ok.me.S[0].id;
  await ctx.js(`document.querySelector('[data-pid="${idK}"]').click()`); await ctx.sleep(600);
  ctx.log('F K game log header:', J(await ctx.js("[...document.querySelectorAll('table.glog th')].map(e=>e.innerText)")), ' rows', await ctx.count('table.glog tbody tr'), ' first rows:', J(await ctx.js("[...document.querySelectorAll('table.glog tbody tr')].slice(0,4).map(r=>r.innerText.replace(/\\s+/g,' '))")));
  ctx.log('F real logRows() K row keys include brk?', 'brk' in SIM.logRows({ stats: [{ seasonId: 2026, scoringPeriodId: 1, statSourceId: 0, statSplitTypeId: 1, appliedTotal: 10, stats: { 83: 2 }, appliedStats: { 77: 4 } }], season: 2026, proId: 1, proMap, sp: 5 })[0]);
  ctx.log('F shot', await ctx.shot('k-gamelog', { full: true }));
};
