'use strict';
// A synthetic game-day world for the main process (RL-05, RL-06): main.js runs under plain node with `electron` mocked and `fetch`
// answered from invented data in the raw shapes ESPN, Kalshi and Polymarket send. buildFull() returns the snapshot buildSnapshot then
// emits: one live game (with drives, box score, Kalshi live data, spread/total ladders, props, Polymarket), one game before kickoff (with
// team-total and D/ST-touchdown markets for the D/ST model), one final game and one team on bye; a 12-team league "Team A".."Team L"
// with invented player names, a point feed, lineup alerts, the season simulation, free agents and an open free agent's page.
// Used by test/fixtures/make-full.js (writes snapshot-full.json) and test/fixture-shape.test.js (the fixture keeps the build's shape).
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const SL = require('./s-league');

const ROOT = path.join(__dirname, '..', '..');
const SWID = '{F00D-0001}';
const SP = 14;
const LETTERS = 'ABCDEFGHIJKL';
const FIRST = ['Avery', 'Blake', 'Corin', 'Dorian', 'Ellis', 'Finley', 'Gray', 'Harlan', 'Idris', 'Jules', 'Kellan', 'Lennox', 'Marlo', 'Nash', 'Orrin', 'Pax', 'Quill', 'Rowan', 'Soren', 'Tobin', 'Ulric', 'Vance', 'Wynn', 'Xander'];
const LAST = ['Ashgrove', 'Brightwater', 'Coldbrook', 'Dunmore', 'Everhart', 'Fairweather', 'Galloway', 'Hollins', 'Ironwood', 'Juniper', 'Kingsley', 'Larkspur', 'Merriweather', 'Northcott', 'Oakhurst', 'Pennywhistle', 'Quarry', 'Redfern', 'Stonebridge', 'Thistlewood', 'Underhill', 'Valemont', 'Westbrook', 'Yarrow'];

// NFL teams in play (ESPN pro team ids). GB plays no game this week: its players are on bye.
const PRO = { BUF: 2, MIA: 15, KC: 12, DEN: 7, PHI: 21, DAL: 6, GB: 9, SF: 25, HOU: 34, NYG: 19, DET: 8 };
const PRONAME = { BUF: ['Buffalo', 'Bills'], MIA: ['Miami', 'Dolphins'], KC: ['Kansas City', 'Chiefs'], DEN: ['Denver', 'Broncos'], PHI: ['Philadelphia', 'Eagles'], DAL: ['Dallas', 'Cowboys'], GB: ['Green Bay', 'Packers'],
  SF: ['San Francisco', '49ers'], HOU: ['Houston', 'Texans'], NYG: ['New York', 'Giants'], DET: ['Detroit', 'Lions'] };
const AB_OF = Object.fromEntries(Object.entries(PRO).map(([a, id]) => [id, a]));

function world(now) {
  const H = 3600000;
  const games = [
    { id: '401990001', away: 'BUF', home: 'MIA', state: 'in', date: new Date(now - 1.6 * H).toISOString(), as: 17, hs: 14 },
    { id: '401990002', away: 'KC', home: 'DEN', state: 'pre', date: new Date(now + 3 * H).toISOString(), as: 0, hs: 0 },
    { id: '401990003', away: 'PHI', home: 'DAL', state: 'post', date: new Date(now - 26 * H).toISOString(), as: 27, hs: 20 },
    // TQ-04: the live states that broke on real game days. A fourth game late in the 4th quarter at a stoppage (Kalshi's live data has no
    // down or distance), under a retractable roof, with no Polymarket event and a settled touchdown rung; a fifth before kickoff in a dome.
    { id: '401990004', away: 'SF', home: 'HOU', state: 'in', date: new Date(now - 2.9 * H).toISOString(), as: 20, hs: 23, q: 4, clk: '2:11' },
    { id: '401990005', away: 'NYG', home: 'DET', state: 'pre', date: new Date(now + 6 * H).toISOString(), as: 0, hs: 0 }
  ];
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const etDay = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));
  const kc = ab => ({ JAX: 'JAC', WSH: 'WAS' }[ab] || ab);
  for (const g of games) { const [y, m, d] = etDay(g.date).split('-'); g.suffix = `${y.slice(2)}${MON[Number(m) - 1]}${d}${kc(g.away)}${kc(g.home)}`; g.day = `${y}-${m}-${d}`; }
  const gameOfAb = ab => games.find(g => g.away === ab || g.home === ab);

  // ---------- players ----------
  let pid = 5001, ni = 0;
  const name = () => { const n = `${FIRST[ni % 24]} ${LAST[(5 * (ni % 24) + Math.floor(ni / 24)) % 24]}`; ni++; return n; };   // unique for the first 576
  const used = new Set();
  const uniqueName = () => { let n; do n = name(); while (used.has(n)); used.add(n); return n; };
  const POSID = { QB: 1, RB: 2, WR: 3, TE: 4, K: 5, 'D/ST': 16 };
  const statsFor = (pos, ab, scale) => {   // ESPN stat ids: 3 pass yds, 4 pass TD, 24 rush yds, 25 rush TD, 42 rec yds, 43 rec TD, 53 receptions, 58 targets
    const g = gameOfAb(ab), played = g && g.state !== 'pre' ? (g.state === 'post' ? 1 : 0.55) : 0;
    const proj = pos === 'QB' ? { 3: 245 * scale, 4: 1.7 * scale, 24: 14 } : pos === 'RB' ? { 24: 68 * scale, 25: 0.5 * scale, 42: 22, 53: 2.8 } : pos === 'WR' || pos === 'TE' ? { 42: 64 * scale, 43: 0.45 * scale, 53: 5.1 * scale, 58: 7.4 } : pos === 'K' ? { 80: 1.6, 86: 2.4 } : { 99: 2.4, 95: 0.8, 120: 21, 127: 330 };
    const ptsOf = s => Math.round(((s[3] || 0) * 0.04 + (s[4] || 0) * 4 + (s[24] || 0) * 0.1 + (s[25] || 0) * 6 + (s[42] || 0) * 0.1 + (s[43] || 0) * 6 + (s[53] || 0) + (s[80] || 0) * 3 + (s[86] || 0) + (s[99] || 0) + (s[95] || 0) * 2) * 10) / 10;
    const out = [{ seasonId: 2026, scoringPeriodId: SP, statSourceId: 1, statSplitTypeId: 1, appliedTotal: pos === 'D/ST' ? 7.5 : ptsOf(proj), stats: proj }];
    if (played) {
      const act = Object.fromEntries(Object.entries(proj).map(([k, v]) => [k, Math.round(v * played * (k === '120' ? 1 : 1.1))]));
      out.push({ seasonId: 2026, scoringPeriodId: SP, statSourceId: 0, statSplitTypeId: 1, appliedTotal: pos === 'D/ST' ? 4 : ptsOf(act), stats: act, appliedStats: pos === 'K' ? { 80: 3, 86: 2 } : pos === 'D/ST' ? { 99: 2, 95: 2 } : null });
    }
    out.push({ seasonId: 2026, scoringPeriodId: 0, statSourceId: 0, statSplitTypeId: 0, appliedTotal: 150 * scale, appliedAverage: 11.5 * scale });
    return out;
  };
  const mkPlayer = (pos, ab, scale = 1, extra = {}) => {
    const dst = pos === 'D/ST', full = dst ? `${PRONAME[ab][1]} D/ST` : uniqueName();
    const id = dst ? -16000 - PRO[ab] : pid++;
    return { id, fullName: full, defaultPositionId: POSID[pos], proTeamId: PRO[ab], injuryStatus: 'ACTIVE', stats: statsFor(pos, ab, scale), ownership: { percentOwned: 50 + (id % 40), percentChange: (id % 7) - 3 }, ...extra };
  };
  // lineup slot ids: 0 QB, 2 RB, 4 WR, 6 TE, 23 FLEX, 16 D/ST, 17 K, 20 bench, 21 IR
  const ABS = ['BUF', 'MIA', 'KC', 'DEN', 'PHI', 'DAL'], DSTS = ['KC', 'DEN', 'PHI', 'DAL', 'BUF', 'MIA'];
  const teams = [];
  for (let t = 1; t <= 12; t++) {
    const a = i => ABS[(t + i) % ABS.length];
    const ros = [
      [0, mkPlayer('QB', t === 1 ? 'BUF' : a(0), 1.05 - t * 0.01)], [2, mkPlayer('RB', t === 1 ? 'MIA' : a(1))], [2, mkPlayer('RB', t === 1 ? 'GB' : a(2), 0.9)],
      [4, mkPlayer('WR', t === 1 ? 'BUF' : a(3))], [4, mkPlayer('WR', t === 1 ? 'KC' : a(4), 0.95, t === 1 ? { injuryStatus: 'QUESTIONABLE' } : {})], [6, mkPlayer('TE', t === 1 ? 'DEN' : a(5))],
      [23, mkPlayer('WR', t === 1 ? 'PHI' : a(2), 0.6)], [16, mkPlayer('D/ST', DSTS[(t - 1) % DSTS.length])], [17, mkPlayer('K', t === 1 ? 'MIA' : a(1))],
      [20, mkPlayer('WR', t === 1 ? 'DEN' : a(0), 1.3, t === 3 ? { injuryStatus: 'INJURY_RESERVE' } : {})], [20, mkPlayer('RB', t === 1 ? 'KC' : a(3), 1, t === 3 ? { injuryStatus: 'OUT' } : {})], [21, mkPlayer('TE', a(4), 0.5, { injuryStatus: 'OUT' })]
    ];
    if (t <= 6) ros.find(r => r[1].defaultPositionId === 16)[1] = mkPlayer('D/ST', DSTS[t - 1]);
    if (t === 2) ros.find(r => r[0] === 23)[0] = 20;   // MC-04: the opponent's FLEX slot is empty (its player sits on the bench)
    teams.push({ id: t, name: 'Team ' + LETTERS[t - 1], abbrev: 'T' + LETTERS[t - 1], logo: '', owners: [t === 1 ? SWID : `{OWNER-${t}}`], ros,
      record: { overall: { wins: 13 - t, losses: t, ties: t === 6 ? 1 : 0, pointsFor: 1500 - t * 20, pointsAgainst: 1400 + t * 5, streakType: t % 2 ? 'WIN' : 'LOSS', streakLength: 1 + (t % 3) } } });
  }
  const scoringItems = [[3, 0.04], [4, 4], [20, -2], [24, 0.1], [25, 6], [42, 0.1], [43, 6], [53, 1], [72, -2], [80, 3], [86, 1], [99, 1], [95, 2], [96, 2], [98, 2], [101, 6], [89, 5], [90, 4], [91, 3], [92, 1], [121, 0], [122, -1], [123, -3], [124, -4], [125, -5]].map(([statId, points]) => ({ statId, points }));
  const lineupSlotCounts = { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 6, 21: 1 };
  const settings = { name: 'Test League', scheduleSettings: { playoffTeamCount: 6, matchupPeriodCount: 14 }, scoringSettings: { scoringItems }, rosterSettings: { lineupSlotCounts } };
  const status = { scoringPeriodId: SP, seasonId: 2026, status: { currentMatchupPeriod: SP }, settings, teams: teams.map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev, logo: t.logo, owners: t.owners, record: t.record })) };
  const bump = {};   // extra points per player id (the feed's score changes)
  const side = t => ({ teamId: t.id, totalProjectedPointsLive: 110 + t.id, winProbability: 0.5 + (t.id % 2 ? 0.08 : -0.08),
    rosterForCurrentScoringPeriod: { entries: t.ros.map(([slot, p]) => {
      const st = p.stats.map(s => (s.statSourceId === 0 && s.scoringPeriodId === SP && bump[p.id] ? { ...s, appliedTotal: Math.round((s.appliedTotal + bump[p.id]) * 10) / 10 } : s));
      return { lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 0, player: { ...p, stats: st } } };
    }) } });
  const score = () => ({ schedule: [1, 2, 3, 4, 5, 6].map(i => ({ matchupPeriodId: SP, home: side(teams[i * 2 - 2]), away: side(teams[i * 2 - 1]) })) });
  const proTeams = Object.entries(PRO).map(([ab, id]) => {
    const g = gameOfAb(ab);
    return { id, abbrev: ab, proGamesByScoringPeriod: g ? { [SP]: [{ date: Date.parse(g.date), homeProTeamId: PRO[g.home], awayProTeamId: PRO[g.away] }] } : {} };
  });
  // the season simulation's league (mMatchup view): the synthetic league of the season tests, named like this one
  const season = SL.league({ n: 12, nPO: 6, regN: 14, cur: SP });
  for (const t of season.teams) { t.name = 'Team ' + LETTERS[t.id - 1]; t.abbrev = 'T' + LETTERS[t.id - 1]; }
  season.settings = { ...season.settings, name: 'Test League', scoringSettings: { scoringItems } };
  // free agents (kona_player_info): available players in the open games, a kicker, and every D/ST (one rostered)
  // (TQ-04: one on waivers, injured ones, one in the final game, one in the stoppage game; a D/ST on waivers)
  const fas = [mkPlayer('WR', 'BUF', 0.8), mkPlayer('RB', 'DEN', 0.85), mkPlayer('TE', 'KC', 0.7), mkPlayer('QB', 'MIA', 0.9), mkPlayer('K', 'KC'), mkPlayer('WR', 'GB', 0.7),
    // (the players added for TQ-04 get surnames of their own, so a search for one of the names above still finds one player)
    mkPlayer('WR', 'PHI', 0.75, { injuryStatus: 'QUESTIONABLE', fullName: 'Ansel Wexford' }), mkPlayer('RB', 'SF', 0.8, { fullName: 'Bram Calloway' }), mkPlayer('TE', 'DEN', 0.6, { injuryStatus: 'INJURY_RESERVE', fullName: 'Cass Brindlemoor' }),
    mkPlayer('RB', 'NYG', 0.8, { fullName: 'Dane Ferncastle' }), mkPlayer('K', 'SF', 1, { fullName: 'Emrys Holloway' })];
  // TQ-04, made after everyone else so the names and ids above stay as they were: a bench D/ST of mine in a live game (the live D/ST
  // model); the opponent's bench and a league team's bench hold players in the stoppage game, the final game and on bye
  teams[0].ros.push([20, mkPlayer('D/ST', 'MIA')]);
  teams[1].ros.push([20, mkPlayer('RB', 'SF', 0.6, { fullName: 'Fenn Larchmont' })]);
  teams[4].ros.push([20, mkPlayer('RB', 'SF', 0.9, { fullName: 'Gideon Quenby' })], [20, mkPlayer('RB', 'PHI', 0.8, { fullName: 'Hale Mistwood' })], [20, mkPlayer('QB', 'GB', 0.8, { fullName: 'Ivo Starling' })]);
  const ownerOf = { KC: 1, HOU: 1 }, waivers = new Set([fas[7].id]);
  const faPlayers = [...fas.map(p => ({ status: waivers.has(p.id) ? 'WAIVERS' : 'FREEAGENT', onTeamId: 0, player: p })),
    ...Object.keys(PRO).map(ab => ({ status: ownerOf[ab] ? 'ONTEAM' : ab === 'NYG' ? 'WAIVERS' : 'FREEAGENT', onTeamId: ownerOf[ab] || 0, player: mkPlayer('D/ST', ab) }))];

  // ---------- NFL scoreboard and game summary ----------
  const comp = (g, ab, home) => ({ homeAway: home ? 'home' : 'away', score: String(home ? g.hs : g.as), records: [{ summary: home ? '8-5' : '9-4' }], linescores: [{ value: 7 }, { value: home ? 7 : 10 }],
    team: { id: String(PRO[ab]), abbreviation: ab, shortDisplayName: PRONAME[ab][1], name: PRONAME[ab][1], location: PRONAME[ab][0], color: '0b2265', alternateColor: 'a71930', logo: '' } });
  const STATUS = { in: { state: 'in', shortDetail: '8:12 - 3rd', name: 'STATUS_IN_PROGRESS', description: 'In Progress' }, pre: { state: 'pre', shortDetail: 'Sun 4:25 PM', name: 'STATUS_SCHEDULED', description: 'Scheduled' }, post: { state: 'post', shortDetail: 'Final', name: 'STATUS_FINAL', description: 'Final' } };
  const my = teams[0].ros.map(r => r[1]), qb = my[0], rb = my[1], wr = my[3];
  const abbr = p => p.fullName[0] + '.' + p.fullName.split(' ').pop();
  const last = {};   // last.text: ESPN's "last play" from now on (the feed's touchdown)
  const scoreboard = () => ({ week: { number: SP }, season: { type: 2 }, events: games.map(g => ({ id: g.id, date: g.date, week: { number: SP }, season: { type: 2 },
    status: { type: g.q ? { ...STATUS.in, shortDetail: `${g.clk} - 4th` } : STATUS[g.state], period: g.q || (g.state === 'in' ? 3 : g.state === 'post' ? 4 : 0), displayClock: g.clk || (g.state === 'in' ? '8:12' : '0:00'), clock: g.clk ? 131 : g.state === 'in' ? 492 : 0 },
    competitions: [{ competitors: [comp(g, g.home, true), comp(g, g.away, false)], broadcasts: [{ names: ['CBS'] }],
      situation: g.q ? { downDistanceText: '3rd & 4 at HOU 22', shortDownDistanceText: '3rd & 4', possession: String(PRO.SF), possessionText: 'HOU 22', down: 3, distance: 4, isRedZone: false,
        lastPlay: { text: 'Timeout #2 by HOU at 02:11.', probability: { homeWinPercentage: 0.58 }, drive: { start: { text: 'SF 30' }, description: '9 plays, 48 yards, 4:40' } } } : g.state === 'in' ? { downDistanceText: '2nd & 7 at MIA 35', shortDownDistanceText: '2nd & 7', possession: String(PRO.BUF), possessionText: 'MIA 35', down: 2, distance: 7, isRedZone: false,
        lastPlay: { text: last.text || `${abbr(qb)} pass short right to ${abbr(wr)} for 12 yards`, probability: { homeWinPercentage: 0.41 }, drive: { start: { text: 'BUF 25' }, description: '6 plays, 40 yards, 3:01' } } } : {} }] })) });
  const play = (s, e, t, ty, sc = false) => ({ start: { yardsToEndzone: s, downDistanceText: '1st & 10' }, end: { yardsToEndzone: e }, statYardage: s - e, text: t, type: { text: ty }, scoringPlay: sc });
  const drv = (id, ab, q, result, plays, cur) => ({ id, team: { id: String(PRO[ab]), abbreviation: ab, logos: [{ href: '' }] }, description: `${plays.length} plays, ${plays[0].start.yardsToEndzone - plays[plays.length - 1].end.yardsToEndzone} yards`, displayResult: cur ? '' : result, isScore: result === 'Touchdown',
    start: { period: { number: q }, text: `${ab} ${100 - plays[0].start.yardsToEndzone}`, yardLine: 100 - plays[0].start.yardsToEndzone }, end: { text: cur ? '' : 'MIA 0' }, plays });
  const summary = { drives: {
    previous: [
      drv('d1', 'BUF', 1, 'Touchdown', [play(75, 68, `${abbr(rb)} up the middle to BUF 32 for 7 yards (A.Tackler).`, 'Rush'), play(68, 0, `${abbr(qb)} pass deep left to ${abbr(wr)} for 68 yards, TOUCHDOWN. B.Kicker extra point is GOOD.`, 'Passing Touchdown', true)]),
      drv('d2', 'MIA', 2, 'Punt', [play(80, 82, `${abbr(rb)} sacked at MIA 18 for -2 yards (C.Rusher).`, 'Sack'), play(82, 40, 'D.Punter punts 42 yards to BUF 40, fair catch by E.Returner.', 'Punt')])
    ],
    current: drv('d3', 'BUF', 3, '', [play(75, 65, `${abbr(qb)} pass short right to ${abbr(wr)} for 10 yards (F.Corner).`, 'Pass Reception'), play(65, 35, `${abbr(qb)} scrambles right end to MIA 35 for 30 yards.`, 'Rush')], true)
  }, boxscore: { players: [{ statistics: [
    { name: 'passing', labels: ['C/ATT', 'YDS', 'TD', 'INT'], athletes: [{ athlete: { id: String(qb.id) }, stats: ['14/21', '190', '1', '0'] }] },
    { name: 'rushing', labels: ['CAR', 'YDS', 'TD', 'LONG'], athletes: [{ athlete: { id: String(rb.id) }, stats: ['11', '48', '0', '12'] }] },
    { name: 'receiving', labels: ['REC', 'YDS', 'TD', 'LONG', 'TGTS'], athletes: [{ athlete: { id: String(wr.id) }, stats: ['5', '96', '1', '68', '7'] },
      // the opponent's receivers in this game have a box line too (TQ-04)
      ...teams[1].ros.map(r => r[1]).filter(p => [3, 4].includes(p.defaultPositionId) && ['BUF', 'MIA'].includes(AB_OF[p.proTeamId])).map(p => ({ athlete: { id: String(p.id) }, stats: ['3', '41', '0', '19', '5'] }))] },
    { name: 'fumbles', labels: ['FUM', 'LOST', 'REC'], athletes: [{ athlete: { id: String(rb.id) }, stats: ['1', '1', '0'] }] },
    { name: 'kicking', labels: ['FG', 'XP'], athletes: [{ athlete: { id: String(my[8].id) }, stats: ['1/1', '2/2'] }] }] }] } };
  // the stoppage game (SF at HOU): one drive so far in the summary and box lines for everyone rostered in it
  const g4 = games[3], in4 = teams.flatMap(t => t.ros.map(r => r[1])).filter(p => [AB_OF[p.proTeamId]].some(ab => ab === g4.away || ab === g4.home) && p.defaultPositionId <= 4);
  const summary4 = { drives: { previous: [drv('d41', 'SF', 4, 'Field Goal', [play(70, 40, 'G.Runner up the middle to HOU 40 for 30 yards.', 'Rush'), play(40, 22, 'H.Thrower pass short left to I.Catcher for 18 yards.', 'Pass Reception')])],
    current: drv('d42', 'SF', 4, '', [play(30, 22, 'H.Thrower pass short middle for 8 yards.', 'Pass Reception')], true) },
    boxscore: { players: [{ statistics: [
      { name: 'passing', labels: ['C/ATT', 'YDS', 'TD', 'INT'], athletes: in4.filter(p => p.defaultPositionId === 1).map(p => ({ athlete: { id: String(p.id) }, stats: ['20/31', '231', '1', '1'] })) },
      { name: 'rushing', labels: ['CAR', 'YDS', 'TD', 'LONG'], athletes: in4.filter(p => p.defaultPositionId === 2).map(p => ({ athlete: { id: String(p.id) }, stats: ['15', '71', '1', '30'] })) },
      { name: 'receiving', labels: ['REC', 'YDS', 'TD', 'LONG', 'TGTS'], athletes: in4.filter(p => [3, 4].includes(p.defaultPositionId)).map(p => ({ athlete: { id: String(p.id) }, stats: ['4', '52', '0', '18', '6'] })) }] }] } };

  // ---------- Kalshi ----------
  const q = (p, w = 0.02) => ({ yes_bid_dollars: (p - w / 2).toFixed(4), yes_ask_dollars: (p + w / 2).toFixed(4), last_price_dollars: p.toFixed(4), previous_price_dollars: (p - 0.03).toFixed(4), previous_yes_bid_dollars: (p - 0.04).toFixed(4), previous_yes_ask_dollars: (p - 0.02).toFixed(4), volume_fp: '1200', volume_24h_fp: '300', open_interest_fp: '800', status: 'active' });
  const open = games.filter(g => g.state !== 'post');
  const gameEvents = open.map(g => ({ event_ticker: 'KXNFLGAME-' + g.suffix, markets: [{ ticker: `KXNFLGAME-${g.suffix}-${kc(g.away)}`, ...q(0.56) }, { ticker: `KXNFLGAME-${g.suffix}-${kc(g.home)}`, ...q(0.44), no_ask_dollars: '0.57' }] }));
  const seg = (p, ab) => kc(ab) + p.fullName.split(' ').pop().toUpperCase().replace(/[^A-Z]/g, '') + (p.id % 10);
  const LADDER = { KXNFLPASSYDS: [[199.5, '200+', 0.7], [224.5, '225+', 0.55], [249.5, '250+', 0.4], [274.5, '275+', 0.25]], KXNFLPASSTDS: [[0.5, '1+', 0.85], [1.5, '2+', 0.5], [2.5, '3+', 0.18]],
    KXNFLRSHYDS: [[39.5, '40+', 0.72], [59.5, '60+', 0.5], [79.5, '80+', 0.3]], KXNFLRECYDS: [[39.5, '40+', 0.7], [59.5, '60+', 0.5], [79.5, '80+', 0.3], [99.5, '100+', 0.15]],
    KXNFLREC: [[2.5, '3+', 0.8], [4.5, '5+', 0.5], [6.5, '7+', 0.22]], KXNFLTD: [[0.5, '1+', 0.38], [1.5, '2+', 0.08]], KXNFLFFPTS: [[9.5, 'Over 9.5', 0.62], [14.5, 'Over 14.5', 0.4], [19.5, 'Over 19.5', 0.2]] };
  const SERIES_OF = { 1: ['KXNFLPASSYDS', 'KXNFLPASSTDS', 'KXNFLTD', 'KXNFLFFPTS'], 2: ['KXNFLRSHYDS', 'KXNFLREC', 'KXNFLTD', 'KXNFLFFPTS'], 3: ['KXNFLRECYDS', 'KXNFLREC', 'KXNFLTD', 'KXNFLFFPTS'], 4: ['KXNFLRECYDS', 'KXNFLREC', 'KXNFLTD'] };
  const everyone = [...teams.flatMap(t => t.ros.map(r => r[1])), ...fas];
  const props = (ser, g) => everyone.filter(p => SERIES_OF[p.defaultPositionId] && SERIES_OF[p.defaultPositionId].includes(ser) && [g.away, g.home].includes(AB_OF[p.proTeamId]))
    .flatMap(p => LADDER[ser].map(([x, line, pr], i) => ({ ticker: `${ser}-${g.suffix}-${seg(p, AB_OF[p.proTeamId])}-${line.replace(/\D/g, '')}`, yes_sub_title: `${p.fullName}: ${line}`, floor_strike: x, ...q(pr, i === LADDER[ser].length - 1 ? 0.2 : 0.02), volume_fp: i === 1 ? '0' : '540',
      // the stoppage game (TQ-04): the touchdown ladder has settled ("1+" yes, "2+" no: no rung left to price), the top yardage rung last traded above its ask, and the rushing
      // ladder has one rung only (rushing yards then come from ESPN)
      ...(g.q && ser === 'KXNFLTD' ? { status: 'finalized', result: i === 0 ? 'yes' : 'no', yes_bid_dollars: '0', yes_ask_dollars: '0', last_price_dollars: i === 0 ? '0.9900' : '0.0100' } : {}),
      ...(g.q && /YDS$/.test(ser) && i === LADDER[ser].length - 1 ? { yes_bid_dollars: '0', yes_ask_dollars: '0.1200', last_price_dollars: '0.2000' } : {}),
      // a rung with no price (a book far wider than 30c and no trade) and no previous prices, so its change is unknown
      ...(g.q && ser === 'KXNFLREC' ? { previous_price_dollars: null, previous_yes_bid_dollars: null, previous_yes_ask_dollars: null, ...(i === LADDER[ser].length - 1 ? { yes_bid_dollars: '0.0200', yes_ask_dollars: '0.7000', last_price_dollars: null } : {}) } : {}),
      // a rung not open for trading yet, before kickoff
      ...(g.id === '401990002' && ser === 'KXNFLREC' && i === LADDER[ser].length - 1 ? { status: 'initialized' } : {}) })))
    .filter(m => !(g.q && ser === 'KXNFLRSHYDS' && !/-80$/.test(m.ticker)));
  const spread = g => [3.5, 6.5, 9.5].flatMap(x => [{ ticker: `KXNFLSPREAD-${g.suffix}-${kc(g.away)}${x - 0.5}`, floor_strike: x, ...q(x < 5 ? 0.45 : x < 8 ? 0.3 : 0.15) }, { ticker: `KXNFLSPREAD-${g.suffix}-${kc(g.home)}${x - 0.5}`, floor_strike: x, ...q(x < 5 ? 0.32 : x < 8 ? 0.2 : 0.1) }]);
  const total = g => [[40.5, 0.7], [44.5, 0.52], [47.5, 0.38], [51.5, 0.2]].map(([x, p]) => ({ ticker: `KXNFLTOTAL-${g.suffix}-${x - 0.5}`, floor_strike: x, ...q(p) }));
  const teamTotal = g => [g.away, g.home].flatMap(ab => [[13.5, 0.85], [17.5, 0.7], [20.5, 0.55], [23.5, 0.4], [27.5, 0.22], [30.5, 0.12], [34.5, 0.05]].map(([x, p]) => ({ ticker: `KXNFLTEAMTOTAL-${g.suffix}-${kc(ab)}${x - 0.5}`, floor_strike: x, ...q(p) })));
  const kalshi = url => {
    if (/series_ticker=KXNFLGAME/.test(url)) return { events: gameEvents };
    let m = /\/events\/(KX[A-Z]+)-([0-9A-Z]+)\?/.exec(url);
    if (m) {
      const g = open.find(x => x.suffix === m[2]); if (!g) return null;
      const ser = m[1];
      // NYG at DET (TQ-04): only touchdown props (a market projection that is "partial"), a spread and a total but no team totals or D/ST
      // touchdown market (the D/ST model works from spread / total, without a touchdown price)
      if (g.id === '401990005' && (ser === 'KXNFLTEAMTOTAL' || ser === 'KXNFLDSTTD' || (LADDER[ser] && ser !== 'KXNFLTD'))) return null;
      const ms = LADDER[ser] ? props(ser, g) : ser === 'KXNFLSPREAD' ? spread(g) : ser === 'KXNFLTOTAL' ? total(g) : ser === 'KXNFLTEAMTOTAL' ? teamTotal(g) : ser === 'KXNFLDSTTD' ? [{ ticker: `KXNFLDSTTD-${g.suffix}`, ...q(0.24) }] : null;
      return ms ? { event: { event_ticker: `${ser}-${g.suffix}`, markets: ms } } : null;
    }
    if (/milestones\?/.test(url)) {
      const g = games.find(x => url.includes('KXNFLGAME-' + x.suffix)) || games[0];
      return { milestones: [{ id: 'ms-' + g.id, type: 'football_game', details: { home_team_id: 'k-' + g.home.toLowerCase(), away_team_id: 'k-' + g.away.toLowerCase() } }] };
    }
    // a stoppage (timeout) late in the 4th: Kalshi sends the situation without a down or a distance (TQ-04)
    if (/live_data\/football_game\/milestone\/ms-401990004/.test(url)) return { live_data: { details: { away_points: 20, home_points: 23, clock: '2:11', quarter: 4, status: 'inprogress', is_under_review: false, away_timeouts_remaining: 1, home_timeouts_remaining: 1,
      situation: { down: null, yfd: null, yardline: 22, side_team_id: 'k-hou', possession_team_id: 'k-sf', goal_to_go: false }, last_play: { description: 'Timeout #2 by HOU at 02:11.', occurence_ts: Math.floor(now / 1000) - 70 }, last_updated_ts: Math.floor(now / 1000) - 4 } } };
    if (/live_data\/football_game\/milestone\//.test(url)) return { live_data: { details: { away_points: 17, home_points: 14, clock: '8:12', quarter: 3, status: 'inprogress', is_under_review: false, away_timeouts_remaining: 2, home_timeouts_remaining: 3,
      situation: { down: 2, yfd: 7, yardline: 35, side_team_id: 'k-mia', possession_team_id: 'k-buf', goal_to_go: false }, last_play: { description: `${abbr(qb)} scrambles right end to MIA 35 for 30 yards.`, occurence_ts: Math.floor(now / 1000) - 40 }, last_updated_ts: Math.floor(now / 1000) - 5 } } };
    // kickoff prices of live props (batch): a little lower than now, so a started game's props move "vs kickoff" (TQ-04)
    if (/\/markets\/candlesticks\?/.test(url)) {
      const tk = ((/market_tickers=([^&]+)/.exec(url) || [])[1] || '').split(',').filter(Boolean), end = Number((/end_ts=(\d+)/.exec(url) || [])[1]);
      return { markets: tk.filter(t => t.includes('-' + games[3].suffix + '-') && !t.startsWith('KXNFLREC-')).map((t, i) => ({ market_ticker: t, candlesticks: [{ end_period_ts: end - 60, yes_bid: { close_dollars: (0.3 + (i % 5) * 0.1).toFixed(4) }, yes_ask: { close_dollars: (0.32 + (i % 5) * 0.1).toFixed(4) }, price: { close_dollars: (0.31 + (i % 5) * 0.1).toFixed(4) } }] })) };
    }
    if (/candlesticks/.test(url)) return { candlesticks: [] };
    return null;
  };
  // ---------- Polymarket ----------
  const pmMk = (type, q2, outs, bid, ask, line) => ({ sportsMarketType: type, question: q2, outcomes: JSON.stringify(outs), outcomePrices: JSON.stringify([String((bid + ask) / 2), String(1 - (bid + ask) / 2)]), clobTokenIds: '["101","102"]', bestBid: bid, bestAsk: ask, lastTradePrice: (bid + ask) / 2, oneHourPriceChange: 0.01, volumeNum: 25000, active: true, acceptingOrders: true, closed: false, ...(line != null ? { line } : {}) });
  const pm = url => {
    const m = /slug=([a-z0-9-]+)/.exec(url); if (!m) return [];
    const g = games.find(x => m[1].startsWith(`nfl-${x.away.toLowerCase()}-${x.home.toLowerCase()}-${x.day}`)); if (!g || g.q || g.state === 'post' || g.id === '401990005') return [];   // no Polymarket event (pm null)
    // KC at DEN (TQ-04): a moneyline with no bid and no hourly change, no spread or total: the price is the last trade
    if (g.id === '401990002' && !m[1].endsWith('-player-props')) { const [A, Hm] = [PRONAME[g.away][1], PRONAME[g.home][1]]; return [{ slug: m[1], markets: [{ ...pmMk('moneyline', `${A} vs. ${Hm}`, [A, Hm], 0.55, 0.6), bestBid: null, oneHourPriceChange: null, lastTradePrice: 0.58 }] }]; }
    if (m[1].endsWith('-player-props')) return [{ slug: m[1], markets: everyone.filter(p => [g.away, g.home].includes(AB_OF[p.proTeamId]) && p.defaultPositionId <= 4).slice(0, 6).map(p => ({ ...pmMk('anytime_touchdowns', `${p.fullName}: Anytime Touchdown`, ['Yes', 'No'], 0.36, 0.4), question: `${p.fullName}: Anytime Touchdown` })) }];
    const [A, Hm] = [PRONAME[g.away][1], PRONAME[g.home][1]];
    return [{ slug: m[1], markets: [pmMk('moneyline', `${A} vs. ${Hm}`, [A, Hm], 0.55, 0.57), pmMk('spreads', `Spread: ${A} (-2.5)`, [A, Hm], 0.49, 0.52, -2.5), pmMk('totals', `${A} vs. ${Hm}: O/U 44.5`, ['Over', 'Under'], 0.48, 0.51, 44.5)] }];
  };
  // ---------- weather (Open-Meteo): heavy rain in Miami (the live game), wind and deep cold in Denver (the upcoming one) ----------
  const WXBY = { '25.958': { temperature_2m: 74, wind_speed_10m: 9, rain: 3, showers: 0, snowfall: 0 }, '39.7439': { temperature_2m: 14, wind_speed_10m: 24, rain: 0, showers: 0, snowfall: 0 } };
  const weather = url => {
    const lats = (/latitude=([^&]+)/.exec(url) || [0, ''])[1].split(','), t0 = Math.floor(now / 3600000) * 3600 - 86400, time = Array.from({ length: 24 * 9 }, (_, i) => t0 + i * 3600);
    const one = lat => { const c = WXBY[lat] || { temperature_2m: 55, wind_speed_10m: 6, rain: 0, showers: 0, snowfall: 0 }; return { latitude: Number(lat), hourly: { time, ...Object.fromEntries(Object.keys(c).map(k => [k, time.map(() => c[k])])) } }; };
    return lats.length === 1 ? one(lats[0]) : lats.map(one);
  };
  // ---------- expected points (ffopportunity's weekly file): every skill player, weeks 1 to SP - 1. The first free agent (a WR) has a
  // real workload and little to show for it over the last four weeks (buy low); my first WR scores well above his (above workload). ----------
  const epCsv = () => {
    const EPC = require(path.join(ROOT, 'ep.js')), POSN = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE' };
    const cols = ['season', 'posteam', 'week', 'game_id', 'player_id', 'full_name', 'position', ...EPC.STATS.flatMap(x => [x[0], x[1]]), ...EPC.VOL.map(v => v[0])];
    const lines = [cols.join(',')];
    everyone.filter(p => POSN[p.defaultPositionId]).forEach((p, i) => {
      const pos = POSN[p.defaultPositionId], luck = p === fas[0] ? 0.45 : p === wr ? 1.6 : 0.95 + ((i * 7) % 5) * 0.03;
      for (let wk = 1; wk < SP; wk++) {
        const k = 0.85 + ((i + wk * 3) % 7) * 0.05, f = wk > SP - 5 ? luck : 1, v = {};
        const set = (name, x, td) => { v[name + '_exp'] = Math.round(x * k * 100) / 100; v[name] = td ? Math.round(x * k * f) : Math.round(x * k * f * 10) / 10; };
        if (pos === 'QB') { v.pass_attempt = 34; set('pass_completions', 22); set('pass_yards_gained', 240); set('pass_touchdown', 1.6, true); set('pass_interception', 0.7, true); v.rush_attempt = 3; set('rush_yards_gained', 14); }
        else if (pos === 'RB') { v.rush_attempt = 15; set('rush_yards_gained', 64); set('rush_touchdown', 0.5, true); v.rec_attempt = 4; set('receptions', 2.8); set('rec_yards_gained', 21); }
        else { v.rec_attempt = pos === 'TE' ? 6 : 9; v.rec_air_yards = 80; set('receptions', pos === 'TE' ? 4 : 5.6); set('rec_yards_gained', pos === 'TE' ? 44 : 70); set('rec_touchdown', 0.5, true); }
        lines.push([2026, AB_OF[p.proTeamId], wk, `2026_${wk}`, `00-${p.id}`, p.fullName, pos, ...cols.slice(7).map(c => v[c] || 0)].join(','));
      }
    });
    return lines.join('\n') + '\n';
  };
  return { games, teams, status, score, proTeams, season, faPlayers, scoreboard, summary, summary4, kalshi, pm, weather, epCsv, bump, last, my, fas, SWID };
}

// Loads main.js like test/main-snapshot.test.js (electron mocked, fetch stubbed), runs every loop and queue until the world has reached
// the snapshot, and returns it. The test-only exports are appended to the source as in the other main-process tests.
async function buildFull(tweak, after) {
  const now = Date.now(), W = world(now);
  if (tweak) tweak(W);   // a test's edit of the raw answers (test/main-guards.test.js)
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-world-'));
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ leagueId: 424242, season: 2026 }));
  let readyCb = null; const handlers = {}; const noop = () => {};
  const cookies = [{ name: 'espn_s2', value: 'world-s2', domain: '.espn.com' }, { name: 'SWID', value: W.SWID, domain: '.espn.com' }];
  const electron = {
    app: { whenReady: () => ({ then: cb => { readyCb = cb; } }), on: noop, quit: noop, getPath: () => userData, setPath: noop, setAppUserModelId: noop, requestSingleInstanceLock: () => true, getVersion: () => '1.1.0' },
    BrowserWindow: function () { this.webContents = { on: noop, setWindowOpenHandler: noop, send: noop }; this.setMenuBarVisibility = noop; this.loadFile = noop; this.isDestroyed = () => false; },
    ipcMain: { handle: (n, f) => { handlers[n] = f; } },
    session: { fromPartition: () => ({ cookies: { get: async () => cookies, on: noop }, clearStorageData: async () => {} }) },
    Notification: { isSupported: () => false }, shell: {}, Menu: { setApplicationMenu: noop }, net: { isOnline: () => true }
  };
  const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => String(body) });
  const nf = { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    url = String(url);
    if (/api\.github\.com/.test(url)) return ok({ tag_name: 'v1.2.0', html_url: 'https://github.com/alexmanchez/fantasy-live/releases/tag/v1.2.0' });
    if (/api\.open-meteo\.com/.test(url)) return ok(W.weather(url));
    if (/ffverse\/ffopportunity\/releases\/download/.test(url)) return ok(W.epCsv());
    if (/\/summary\?event=401990001/.test(url)) return ok(W.summary);
    if (/\/summary\?event=401990004/.test(url)) return ok(W.summary4);
    if (/espn\.com\/apis\/site\/v2\/sports\/football\/nfl\/scoreboard/.test(url)) return ok(W.scoreboard(url));
    if (/kalshi\.com/.test(url)) { const v = W.kalshi(url); return v ? ok(v) : nf; }
    if (/gamma-api\.polymarket\.com/.test(url)) return ok(W.pm(url));
    if (/lm-api-reads/.test(url)) {
      if (/proTeamSchedules/.test(url)) return ok({ settings: { proTeams: W.proTeams } });
      if (/view=kona_player_info/.test(url)) return ok({ players: W.faPlayers });
      if (/scoringPeriodId=\d+&view=mScoreboard/.test(url)) return ok(W.score(url));
      if (/view=mMatchup&/.test(url)) return ok(W.season);
      if (/view=mStatus&view=mSettings&view=mTeam/.test(url)) return ok(W.status);
    }
    return nf;
  };
  const orig = Module.prototype.require;
  Module.prototype.require = function (n) { return n === 'electron' ? electron : orig.apply(this, arguments); };
  const file = path.join(ROOT, 'main.js');
  const src = fs.readFileSync(file, 'utf8') + `
module.exports = { buildSnapshot, kickAll, checkUpdate, loadWeather, loadEp, LOOPS, focus: v => { focusTid = v; }, faPace: v => { faPace = v; }, faWarm: () => { faSeen = Date.now(); },
  idle: () => Promise.all([lineQ, propQ]), seasonBusy: () => seasonBusy, feedPrimed: () => { feedPrimed = true; }, feedAge: ms => { for (const x of feedPend) x.it.t -= ms; }, feedGap: ms => { if (feedReadAt != null) feedReadAt -= ms; },
  stop: () => { loopsOn = false; clearTimeout(timer); clearTimeout(updTimer); clearTimeout(wxTimer); clearTimeout(epTimer); tick = async () => {}; for (const k in LOOPS) clearTimeout(LOOPS[k].timer); } };`;
  const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file)); m._compile(src, file);
  Module.prototype.require = orig;
  const M = m.exports;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dbg = (...a) => { if (process.env.WORLD_DEBUG) console.error('[world]', Date.now() % 100000, ...a); };
  try {
    readyCb(); M.stop(); M.faPace(0); M.faWarm();
    dbg('ready'); await M.checkUpdate(); dbg('upd');
    await M.kickAll(); dbg('kick'); await M.loadWeather(); dbg('weather'); await M.loadEp(); dbg('ep'); await M.LOOPS.fa.go(); dbg('fa');
    let s = null;
    const settle = async (n = 12) => { for (let i = 0; i < n; i++) { s = await M.buildSnapshot(); dbg('built'); await M.idle(); dbg('idle'); await sleep(60); } };
    await settle(4);
    M.feedPrimed();
    // score changes for the feed: a touchdown that fits a play (the QB and his receiver: ESPN's last play is now that touchdown), a small
    // change whose play never came (a stat correction once FEED_SETTLE_MS passed) and a change still waiting for its play
    const [qb, rb, , wr] = W.my, abbr = p => p.fullName[0] + '.' + p.fullName.split(' ').pop();
    // TQ-04 (first, so they are the oldest items and the four below stay on top): an extra point (the kicker named in the touchdown
    // play), points allowed by a D/ST, and a change seen after a gap in the score readings (a catch-up item, listed without a play)
    const team = i => W.teams[i].ros.map(r => r[1]), k5 = team(4).find(p => p.defaultPositionId === 5), d6 = team(5).find(p => p.defaultPositionId === 16);
    W.last.text = `Z.Nobody 1 yard rush, TOUCHDOWN. ${abbr(k5)} extra point is GOOD.`;
    W.bump[k5.id] = 1; W.bump[d6.id] = -2; await M.kickAll(); await settle(2);
    M.feedGap(120000); W.bump[team(6).find(p => p.defaultPositionId === 4).id] = 4.4; await M.kickAll(); await settle(2);
    W.last.text = `${abbr(qb)} pass short right to ${abbr(wr)} for 12 yards, TOUCHDOWN. B.Kicker extra point is GOOD.`; await M.kickAll(); await settle(2);
    W.bump[qb.id] = 6; W.bump[wr.id] = 12.8; await M.kickAll(); await settle(2);
    W.bump[rb.id] = 1.2; await M.kickAll(); await settle(2);
    M.feedAge(91000); await settle(1);
    W.bump[rb.id] = 3.0; await M.kickAll(); await settle(2);
    // an open free agent's page (faPlayer) and the whole thing settled again
    await handlers.faopen({}, -16000 - 7);   // the Broncos D/ST (a free agent before kickoff): the page carries the full D/ST model
    for (let i = 0; i < 40 && (M.seasonBusy() || !s.season || !s.games.some(g => g.klive && g.drives && g.pm) || !s.me.S.some(p => p.mkt) || !s.fa || !s.fa.dst.some(d => d.model) ||
      !s.fa.dst.some(d => d.model && d.model.src === 'spread/total') || !s.fa.rows.some(r => r.src === 'partial') || !s.games.some(g => g.pm === null) ||
      !s.me.bn.some(p => p.liveModel && p.liveModel.oppSrc === 'market')); i++) await settle(1);
    await settle(3);
    // a test's own steps on the running app (test/week-view.test.js): it returns the snapshot it wants
    if (after) s = await after({ M, handlers, W, settle: async n => { await settle(n); return s; } });
    return JSON.parse(JSON.stringify(s));   // what the renderer receives (the app sends one JSON string): undefined fields drop out
  } finally { M.stop(); globalThis.fetch = origFetch; fs.rmSync(userData, { recursive: true, force: true }); }
}

// Every key path of a snapshot: array items share "[]", ids used as keys (player ids, team ids) become "#".
function keyPaths(v, pre = '', out = new Set()) {
  if (Array.isArray(v)) { for (const x of v) keyPaths(x, pre + '[]', out); return out; }
  if (v && typeof v === 'object') for (const k of Object.keys(v)) { const p = pre + (pre ? '.' : '') + (/^-?\d+$/.test(k) ? '#' : k); out.add(p); keyPaths(v[k], p, out); }
  return out;
}

module.exports = { world, buildFull, keyPaths, LETTERS, SP };
