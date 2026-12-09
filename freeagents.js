'use strict';
// Free agents: the ESPN player-pool request, its parsing, and the rows the Free agents tab shows.
//
// Each available player gets one headline number, `best`, and `src` says what it is:
//   'market'  market-implied projection from Kalshi prop ladders (mktproj.js), league scoring
//   'model'   D/ST model: opponent score from Kalshi team totals or spread/total, the rest from ESPN (dstproj.js)
//   'espn'    ESPN's projection (no usable market for this player)
//   'final'   the game is over: actual points
// A player whose game is in progress keeps the same rule (the market projection is live); `up` compares a player who has not
// kicked off with the weakest starter he could replace on my team (an empty lineup slot or a starter on bye counts as 0), same kind of number on both sides where there is one.
//
// Pure module: no Electron, no network. main.js fetches and injects the game / market lookups; tested by test/freeagents.test.js.
const MP = require('./mktproj');
const DST = require('./dstproj');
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
const pick = o => { if (!o) return null; const st = {}, ap = {}; for (const id of MP.STAT_IDS) { if (o.stats && o.stats[id] != null) st[id] = o.stats[id]; if (o.appliedStats && o.appliedStats[id] != null) ap[id] = o.appliedStats[id]; } return { st, ap }; };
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
 *            gameOf(proId) -> { ab, gid, state: 'PRE'|'LIVE'|'FINAL'|'BYE', frac, vs, kick, kickTs, clock },
 *            propsOf(g) -> Kalshi prop rows for that game (or null), dstOf(g) -> { totals, td, implied: { [ab]: pts }, asOf } (or null),
 *            oppOf(g) -> opponent abbreviation, kc(ab) -> Kalshi team code, teams: { id: { abbrev, name } }, myId,
 *            starters: [{ id, n, pid, slot, slotName, state, val }] my lineup (val = that starter's own projection) }
 * @returns { rows: [...skill players and kickers], dst: [...all D/STs] }, both sorted by `best`, highest first.
 */
function view(o) {
  const dstW = DST.weights(o.scoringItems), teams = o.teams || {};
  const base = (r, g) => ({ id: r.id, n: r.n, full: r.full, pos: r.pos, pid: r.pid, ab: g.ab, vs: g.vs || '', kick: g.kick || '', kickTs: g.kickTs || null, state: g.state, clock: g.clock || '',
    inj: r.inj && r.inj !== 'ACTIVE' ? r.inj : '', out: r.out, status: r.onTeamId ? 'T' : r.status === 'WAIVERS' ? 'W' : 'FA', waiverAt: r.status === 'WAIVERS' ? r.waiverAt : null,
    own: r.own == null ? null : r1(r.own), ownChg: r.ownChg == null ? null : r1(r.ownChg), avg: r.avg == null ? null : r1(r.avg),
    act: r.a ? r.a.appliedTotal || 0 : 0, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r1(r.pr.appliedTotal) : null, head: head(r, g.ab) });
  const settle = (x, g) => {   // the headline number when no market or model applies
    if (g.state === 'FINAL') { x.best = r1(x.act); x.src = 'final'; }
    else if (g.state === 'BYE') { x.best = 0; x.src = 'bye'; }
    else if (g.state === 'LIVE') { x.best = r1(x.act + (x.espn || 0) * (g.frac == null ? 1 : g.frac)); x.src = 'espn'; }
    else { x.best = x.out ? 0 : x.espn; x.src = 'espn'; }
  };

  // every D/ST first: the model needs the other defense's touchdown expectation
  const dstRecs = (o.rows || []).filter(r => r.pos === 'D/ST').map(r => ({ r, g: o.gameOf(r.proId) }));
  const tdByAb = {};
  for (const { r, g } of dstRecs) if (r.pr) tdByAb[g.ab] = DST.tdMean(r.pr.stats);
  const dst = dstRecs.map(({ r, g }) => {
    const x = base(r, g);
    x.owner = r.onTeamId ? (teams[r.onTeamId] ? teams[r.onTeamId].abbrev || teams[r.onTeamId].name : 'Rostered') : '';
    x.mine = !!r.onTeamId && r.onTeamId === o.myId;
    settle(x, g);
    if (g.state === 'PRE') { const pm = o.propsOf ? o.propsOf(g) : null, ff = pm ? sleeperLine(pickProps(pm, { full: r.full, pos: 'D/ST', g, box: null })) : null; if (ff) x.ff = ff; }
    if (g.state === 'PRE' && r.pr && dstW) {
      const mk = o.dstOf ? o.dstOf(g) : null, opp = o.oppOf ? o.oppOf(g) : null;
      if (mk && opp) {
        const m = DST.project({ name: r.full, st: r.pr.stats, espn: x.espn, w: dstW, ladder: mk.totals && mk.totals[o.kc ? o.kc(opp) : opp], implied: mk.implied && mk.implied[opp], td: mk.td, otherTd: tdByAb[opp] });
        if (m) { x.model = { ...m, asOf: mk.asOf || null, tdP: mk.td ? Math.round(mk.td.p * 1000) / 1000 : null, opp }; x.best = m.mean; x.src = 'model'; }
      }
    }
    return x;
  });

  const rows = (o.rows || []).filter(r => r.pos !== 'D/ST' && !r.onTeamId).map(r => {
    const g = o.gameOf(r.proId), x = base(r, g);
    settle(x, g);
    if (r.pos !== 'K' && !r.out && (g.state === 'PRE' || g.state === 'LIVE')) {
      const mk = o.propsOf ? o.propsOf(g) : null;
      const items = mk ? pickProps(mk, { full: r.full, pos: r.pos, g, box: null }) : [];
      if (items.length) {
        const ff = sleeperLine(items); if (ff) x.ff = ff;
        const { r: m } = MP.projectFull(items, { w: o.w, slot: null, pos: r.pos, act: x.act, proj: r.pr ? r.pr.appliedTotal || 0 : 0, frac: g.frac, a: pick(r.a), pr: pick(r.pr) });
        if (m) {
          const ts = items.map(i => i.asOf).filter(t => t);
          x.mkt = { mean: m.mean, floor: m.floor, ceil: m.ceil, p10: m.p10, p90: m.p90, quality: m.quality, cov: m.cov, asOf: ts.length ? Math.min(...ts) : null };
          x.best = m.mean; x.src = 'market';
        }
      }
    }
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

module.exports = { filter, parse, view, sleeperLine, GROUPS, POS };
