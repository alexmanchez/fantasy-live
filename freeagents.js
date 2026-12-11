'use strict';
// Free agents: the ESPN player-pool request, its parsing, and the rows the Free agents tab shows.
//
// Each available player gets one headline number, `best`, and `src` says what it is:
//   'market'  market-implied projection from Kalshi prop ladders (mktproj.js), league scoring
//   'partial' mostly ESPN's projection with only a small part priced (touchdown ladders only, or under half of the points to come):
//             same engine, but not called a market projection
//   'model'   D/ST model: opponent score from Kalshi team totals or spread/total, the rest from ESPN (dstproj.js)
//   'espn'    ESPN's projection (no usable market for this player; only before kickoff)
//   'live'    in progress, no market: the app's own estimate (points so far + ESPN's projection for the time left), not ESPN's number
//   'final'   the game is over: actual points
// A D/ST in progress is 'model' too: the live D/ST model (dstproj.projectLive), row.model = { mean, p10, p90, live: true, oppPts, oppSrc }.
// A player whose game is in progress keeps the same rule (the market projection is live); `up` compares a player who has not
// kicked off with the weakest starter he could replace on my team (an empty lineup slot or a starter on bye counts as 0), same kind of number on both sides where there is one.
//
// Pure module: no Electron, no network. main.js fetches and injects the game / market lookups; tested by test/freeagents.test.js.
const MP = require('./mktproj');
const DST = require('./dstproj');
const LP = require('./liveproj');
const { pickProps } = require('./mktprice');

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
// lineup slot ids -> how many available players to ask for (best projected this week first)
const GROUPS = [[[0], 14], [[2], 32], [[4], 36], [[6], 16], [[17], 14]];
const OUT = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION']);
const ELIG = { 0: [1], 2: [2], 4: [3], 6: [4], 16: [16], 17: [5], 23: [2, 3, 4], 3: [2, 3], 5: [3, 4], 7: [1, 2, 3, 4] };
const r1 = x => Math.round(x * 10) / 10;

// x-fantasy-filter for view=kona_player_info. avail: only free agents and players on waivers. Sorted by this week's projection.
function filter({ season, sp, slots, limit, avail }) {
  return { players: {
    ...(avail ? { filterStatus: { value: ['FREEAGENT', 'WAIVERS'] } } : {}),
    filterSlotIds: { value: slots },
    sortAppliedStatTotal: { sortAsc: false, sortPriority: 1, value: `11${season}${sp}` },
    sortPercOwned: { sortAsc: false, sortPriority: 2 },
    limit,
    filterStatsForTopScoringPeriodIds: { value: 2, additionalValue: [`00${season}`, `11${season}${sp}`] },
  } };
}

const short = full => { const s = String(full || '?').trim().split(/\s+/); return s.length > 1 && !/D\/ST$/.test(full) ? s[0][0] + '. ' + s.slice(1).join(' ') : String(full || '?'); };
// One kona_player_info entry -> the compact record main.js caches (only this week's and the season's numbers are kept).
function parse(pe, sp, season) {
  const p = pe && pe.player;
  if (!p || p.id == null || !POS[p.defaultPositionId]) return null;
  const s = p.stats || [];
  const a = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 0 && x.statSplitTypeId === 1);
  const pr = s.find(x => x.scoringPeriodId === sp && x.statSourceId === 1);
  const tot = s.find(x => x.seasonId === Number(season) && x.scoringPeriodId === 0 && x.statSourceId === 0 && x.statSplitTypeId === 0);
  const keep = o => (o ? { appliedTotal: o.appliedTotal, stats: o.stats || {}, appliedStats: o.appliedStats || null } : null);
  const own = p.ownership || {};
  return { id: p.id, full: p.fullName || '?', n: short(p.fullName), pid: p.defaultPositionId, pos: POS[p.defaultPositionId], proId: p.proTeamId,
    status: pe.status || '', onTeamId: pe.onTeamId || 0, waiverAt: pe.waiverProcessDate || null,
    own: typeof own.percentOwned === 'number' ? own.percentOwned : null, ownChg: typeof own.percentChange === 'number' ? own.percentChange : null,
    inj: p.injuryStatus || '', out: OUT.has(p.injuryStatus), a: keep(a), pr: keep(pr),
    avg: tot && typeof tot.appliedAverage === 'number' ? tot.appliedAverage : null, seasonPts: tot && typeof tot.appliedTotal === 'number' ? tot.appliedTotal : null };
}

// The { st, ap } stat maps mktproj wants, limited to the stats it prices.
const pick = MP.pickStats;
const head = (r, ab) => (r.id > 0 ? `https://a.espncdn.com/i/headshots/nfl/players/full/${r.id}.png` : `https://a.espncdn.com/i/teamlogos/nfl/500/${String(ab || '').toLowerCase()}.png`);
// Kalshi's own fantasy-points line (Sleeper full-PPR scoring, not the league's): shown beside a projection, never blended into it.
function sleeperLine(items) {
  const it = (items || []).find(i => i.ser === 'KXNFLFFPTS'), m = it && it.main;
  if (!m || m.p == null || m.src !== 'mid' || m.wide) return null;
  const mm = /(\d+(?:\.\d+)?)/.exec(String(m.line || ''));
  return mm ? { line: Number(mm[1]), p: Math.round(m.p * 1000) / 1000, scoring: 'sleeper-ppr' } : null;
}

/**
 * @param o { rows: parse() records (available skill players and kickers, plus every D/ST), sp, w: mktproj weights, scoringItems,
 *            gameOf(proId) -> { ab, gid, state: 'PRE'|'LIVE'|'FINAL'|'BYE', frac, vs, kick, kickTs, clock, oppPts?, oppFinal? (in progress) },
 *            propsOf(g) -> Kalshi prop rows for that game (or null), dstOf(g) -> { totals, td, implied: { [ab]: pts }, asOf } (or null),
 *            oppOf(g) -> opponent abbreviation, kc(ab) -> Kalshi team code, teams: { id: { abbrev, name } }, myId,
 *            starters: [{ id, n, pid, slot, slotName, state, val }] my lineup (val = that starter's own projection) }
 * @returns { rows: [...skill players and kickers], dst: [...all D/STs] }, both sorted by `best`, highest first.
 */
function view(o) {
  const teams = o.teams || {};
  const base = (r, g) => ({ id: r.id, n: r.n, full: r.full, pos: r.pos, pid: r.pid, ab: g.ab, vs: g.vs || '', kick: g.kick || '', kickTs: g.kickTs || null, state: g.state, clock: g.clock || '',
    inj: r.inj && r.inj !== 'ACTIVE' ? r.inj : '', out: r.out, status: r.onTeamId ? 'T' : r.status === 'WAIVERS' ? 'W' : 'FA', waiverAt: r.status === 'WAIVERS' ? r.waiverAt : null,
    own: r.own == null ? null : r1(r.own), ownChg: r.ownChg == null ? null : r1(r.ownChg), avg: r.avg == null ? null : r1(r.avg),
    act: r.a ? r.a.appliedTotal || 0 : 0, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r1(r.pr.appliedTotal) : null, head: head(r, g.ab) });
  const dstW = DST.weights(o.scoringItems);
  const settle = (x, g, r) => {   // the headline number when no market or pre-game model applies: the one projection rule (liveproj.js)
    if (g.state === 'BYE') { x.best = 0; x.src = 'bye'; return; }
    if (g.state === 'PRE') { x.best = x.out ? 0 : x.espn; x.src = 'espn'; return; }
    const v = liveOf(r, g, dstW);
    x.best = r1(v.live); x.src = v.src;
    if (v.model) x.model = { mean: v.model.mean, p10: v.model.p10, p90: v.model.p90, live: true, oppPts: v.model.oppPts, oppSrc: v.model.oppSrc };
  };

  // every D/ST first: the model needs the other defense's touchdown expectation
  const dstRecs = (o.rows || []).filter(r => r.pos === 'D/ST').map(r => ({ r, g: o.gameOf(r.proId) }));
  const tdByAb = {};
  for (const { r, g } of dstRecs) if (r.pr) tdByAb[g.ab] = DST.tdMean(r.pr.stats);
  const dst = dstRecs.map(({ r, g }) => {
    const x = base(r, g);
    x.owner = r.onTeamId ? (teams[r.onTeamId] ? teams[r.onTeamId].abbrev || teams[r.onTeamId].name : 'Rostered') : '';
    x.mine = !!r.onTeamId && r.onTeamId === o.myId;
    settle(x, g, r);
    const c = dstCalc(o, r, g, opp => tdByAb[opp]), ff = sleeperLine(c.items);
    if (ff) x.ff = ff;
    if (c.model) { x.model = c.model; x.best = c.model.mean; x.src = 'model'; }
    return x;
  });

  const rows = (o.rows || []).filter(r => r.pos !== 'D/ST' && !r.onTeamId).map(r => {
    const g = o.gameOf(r.proId), x = base(r, g);
    settle(x, g, r);
    const c = skillCalc(o, r, g), ff = sleeperLine(c.items);
    if (ff) x.ff = ff;
    if (c.m) { const m = c.m; x.mkt = { mean: m.mean, floor: m.floor, ceil: m.ceil, p10: m.p10, p90: m.p90, quality: m.quality, cov: m.cov, tdOnly: !!m.tdOnly, mktShare: m.mktShare, asOf: c.asOf }; x.best = m.mean;
      // 'market' only when the market prices most of what is still to come; a touchdown price on top of ESPN's yards and catches is 'partial'
      x.src = m.tdOnly || (m.mktShare != null && m.mktShare < 0.5) ? 'partial' : 'market'; }
    return x;
  });

  // the weakest starter each available player could replace (only players and starters that have not kicked off)
  const open = (o.starters || []).filter(s => (s.state === 'PRE' || s.state === 'BYE') && typeof s.val === 'number');   // an empty slot arrives as { empty: true, val: 0 }; a starter on bye is worth 0 too
  const dstVal = Object.fromEntries(dst.map(d => [d.id, d.best]));
  for (const x of [...rows, ...dst]) {
    if (x.state !== 'PRE' || x.status === 'T' || x.best == null) continue;
    // lowest value first; at equal value an empty slot, then the position's own slot before a flex
    const own = s => (ELIG[s.slot] || []).length === 1 ? 0 : 1;
    const c = open.filter(s => (s.empty || s.id !== x.id) && (ELIG[s.slot] || []).includes(x.pid)).map(s => ({ ...s, val: s.state !== 'BYE' && s.pid === 16 && dstVal[s.id] != null ? dstVal[s.id] : s.val })).sort((a, b) => a.val - b.val || !!b.empty - !!a.empty || own(a) - own(b))[0];
    if (c) x.up = { d: r1(x.best - c.val), n: c.n, slot: c.slotName, val: r1(c.val), ...(c.empty ? { empty: true } : c.state === 'BYE' ? { bye: true } : {}) };
  }
  const by = (a, b) => (b.best == null ? -1 : b.best) - (a.best == null ? -1 : a.best) || (b.own || 0) - (a.own || 0);
  return { rows: rows.sort(by), dst: dst.sort(by) };
}

// The one projection rule applied to a parse() record.
const liveOf = (r, g, dstW) => LP.playerLive({ pos: r.pos, out: r.out, act: r.a ? r.a.appliedTotal || 0 : 0, proj: r.pr ? r.pr.appliedTotal || 0 : 0, g, name: r.full,
  dst: g.state === 'LIVE' && r.pos === 'D/ST' ? { w: dstW, ap: r.a && r.a.appliedStats, ast: r.a && r.a.stats, st: r.pr && r.pr.stats } : null });
// The pieces view() and player() share: one skill player's market projection, one D/ST's model.
function skillCalc(o, r, g) {
  if (r.pos === 'K' || r.pos === 'D/ST' || r.out || (g.state !== 'PRE' && g.state !== 'LIVE')) return { items: [], m: null, skip: [] };
  const mk = o.propsOf ? o.propsOf(g) : null, items = mk ? pickProps(mk, { full: r.full, pos: r.pos, g, box: null }) : [];
  if (!items.length) return { items, m: null, skip: [] };
  const { r: m, skip } = MP.projectFull(items, { w: o.w, slot: null, pos: r.pos, act: r.a ? r.a.appliedTotal || 0 : 0, proj: r.pr ? r.pr.appliedTotal || 0 : 0, frac: g.frac, a: pick(r.a), pr: pick(r.pr) });
  const ts = items.map(i => i.asOf).filter(t => t);
  return { items, m, skip: skip || [], asOf: ts.length ? Math.min(...ts) : null };
}
function dstCalc(o, r, g, otherTd) {
  const pm = g.state === 'PRE' && o.propsOf ? o.propsOf(g) : null, items = pm ? pickProps(pm, { full: r.full, pos: 'D/ST', g, box: null }) : [];
  let model = null;
  const dstW = DST.weights(o.scoringItems);
  if (g.state === 'PRE' && r.pr && dstW) {
    const mk = o.dstOf ? o.dstOf(g) : null, opp = o.oppOf ? o.oppOf(g) : null;
    if (mk && opp) {
      const m = DST.project({ name: r.full, st: r.pr.stats, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r.pr.appliedTotal : null, w: dstW, ladder: mk.totals && mk.totals[o.kc ? o.kc(opp) : opp], implied: mk.implied && mk.implied[opp], td: mk.td, otherTd: otherTd ? otherTd(opp) : null });
      if (m) model = { ...m, asOf: mk.asOf || null, tdP: mk.td ? Math.round(mk.td.p * 1000) / 1000 : null, opp };
    }
  }
  return { items, model };
}

/**
 * One free agent (or any D/ST) as a full player object in the shape the roster players have, so the Players page and the Projections
 * tab can show him like anyone in the matchup. Built only for the player whose page is open (IPC faopen): the full math is too big
 * to ship for every row each second.
 * @returns null for an unknown id; else { p: { id, n, full, pos, slotName, act, proj, live, g, head, out, inj, fa: { status, owner },
 *   mkt (full mktproj result incl. det, + asOf), mktSkip, model (D/ST: dstproj result incl. parts, tiers, ladder) }, items: prop items }
 */
function player(o, id) {
  const r = (o && o.rows || []).find(x => x.id === id);
  if (!r) return null;
  const g = o.gameOf(r.proId), act = r.a ? r.a.appliedTotal || 0 : 0, proj = r.pr ? r.pr.appliedTotal || 0 : 0, teams = o.teams || {};
  const lv = liveOf(r, g, DST.weights(o.scoringItems)), live = lv.live;
  const p = { id: r.id, brk: null, n: r.n, full: r.full, pid: r.pid, pos: r.pos, slot: null, slotName: r.pos, act, proj, live, liveSrc: lv.src, rem: Math.max(0, live - act), g, out: r.out, inj: r.inj || '', head: head(r, g.ab),
    fa: { status: r.onTeamId ? 'T' : r.status === 'WAIVERS' ? 'W' : 'FA', owner: r.onTeamId && teams[r.onTeamId] ? teams[r.onTeamId].name || teams[r.onTeamId].abbrev : '' } };
  if (r.pos === 'D/ST') {
    const other = {}; for (const x of o.rows) if (x.pos === 'D/ST' && x.pr) other[o.gameOf(x.proId).ab] = DST.tdMean(x.pr.stats);
    const c = dstCalc(o, r, g, opp => other[opp]);
    if (c.model) p.model = c.model;
    else if (lv.model) p.liveModel = lv.model;
    return { p, items: c.items };
  }
  const c = skillCalc(o, r, g);
  if (c.m) p.mkt = { ...c.m, asOf: c.asOf };
  if (c.skip.length) p.mktSkip = c.skip;
  return { p, items: c.items };
}

module.exports = { filter, parse, view, player, sleeperLine, GROUPS, POS };
