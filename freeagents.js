'use strict';
// Free agents: the ESPN player-pool request, its parsing, and the rows the Free agents tab shows.
//
// Each available player gets one headline number, `best`, and `src` says what it is:
//   'market'  market-implied projection from Kalshi prop ladders (mktproj.js), league scoring. Kalshi's own fantasy-points line
//             (Sleeper scoring) is not part of a row: it is one of the player's prop ladders on his page, labelled as Sleeper's.
//   'partial' mostly ESPN's projection with only a small part priced (touchdown ladders only, or under half of the points to come):
//             same engine, but not called a market projection
//   'model'   D/ST model: opponent score from Kalshi team totals or spread/total, the rest from ESPN (dstproj.js)
//   'espn'    ESPN's projection (no usable market for this player; only before kickoff)
//   'live'    in progress, no market: the app's own estimate (points so far + ESPN's projection for the time left), not ESPN's number
//   'final'   the game is over: actual points
// A D/ST in progress is 'model' too: the live D/ST model (dstproj.projectLive), row.model = { mean, p10, p90, live: true, oppPts, oppSrc }.
// A player whose game is in progress keeps the same rule (the market projection is live).
//
// "vs your starter" (`up`) compares a player who has not kicked off with the player of MY best lineup he would push out (TB-01): the
// best lineup is built from my starters and bench players who have not kicked off, so a bench player better than a starter counts before
// any free agent (up.bench says the one pushed out sits on my bench now); an empty lineup slot or a starter on bye counts as 0. My
// players are valued here, by the same engine and the same Kalshi ladders as the free agents, so the answer does not depend on which
// matchup is on screen. Like is compared with like: when one side has a market (or
// model) number and the other only ESPN's, both sides use ESPN's projection and up.espn says so.
//
// The simulations behind the numbers are memoised on their inputs (mktproj.projectFull per player, dstproj.project per defense), so a
// rebuild of the view only recomputes the players whose prices, ESPN stats or game state changed.
//
// Pure module: no Electron, no network. main.js fetches and injects the game / market lookups; tested by test/freeagents.test.js.
const MP = require('./mktproj');
const DST = require('./dstproj');
const LP = require('./liveproj');
const { pickProps } = require('./mktprice');
const DIS = require('./disagree');
const WX = require('./weather');

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
// lineup slot ids -> how many available players to ask for (best projected this week first)
const GROUPS = [[[0], 14], [[2], 32], [[4], 36], [[6], 16], [[17], 14]];
const OUT = new Set(['OUT', 'INJURY_RESERVE', 'SUSPENSION']);
// ESPN lineupSlotId -> label: the one slot table (main.js, the lineup alerts, seasonsim.js and the Lineups table read it). Ids 0-21 and 23
// follow ESPN's public lineup slot numbering; 22, 24 and 25 are not confirmed and show as "Slot N" (never dropped).
const SLOTS = { 0: 'QB', 1: 'TQB', 2: 'RB', 3: 'RB/WR', 4: 'WR', 5: 'WR/TE', 6: 'TE', 7: 'OP', 8: 'DT', 9: 'DE', 10: 'LB', 11: 'DL', 12: 'CB', 13: 'S',
  14: 'DB', 15: 'DP', 16: 'D/ST', 17: 'K', 18: 'P', 19: 'HC', 20: 'BN', 21: 'IR', 23: 'FLEX' };
const slotName = id => SLOTS[id] || (id == null ? '' : `Slot ${id}`);
// lineup slot id -> the position ids it accepts (the one table for free agents, the lineup alerts in main.js and seasonsim.js).
// Only the offensive slots are listed: the defaultPositionId of a defensive player (DT, DE, LB, CB, S) is not confirmed, so an IDP,
// P or HC slot is matched only through the player's own eligibleSlots from ESPN (canPlay).
const ELIG = { 0: [1], 2: [2], 4: [3], 6: [4], 16: [16], 17: [5], 23: [2, 3, 4], 3: [2, 3], 5: [3, 4], 7: [1, 2, 3, 4] };
// Can a player fill this slot? ESPN's own eligibleSlots list when the player carries one, else the table above.
const canPlay = (slot, pid, eligibleSlots) => Array.isArray(eligibleSlots) && eligibleSlots.length ? eligibleSlots.includes(Number(slot)) : (ELIG[slot] || []).includes(pid);
// A position label for a player whose defaultPositionId is not in POS (a defensive player): the first single-position slot he may fill.
const SINGLE = [0, 2, 4, 6, 8, 9, 10, 12, 13, 16, 17, 18, 19];
const posFromSlots = eligibleSlots => { const s = Array.isArray(eligibleSlots) ? SINGLE.find(x => eligibleSlots.includes(x)) : undefined; return s == null ? '' : SLOTS[s]; };
// The positions the league's lineup can hold, from settings.rosterSettings.lineupSlotCounts (bench and IR do not count): a league
// without a kicker or a D/ST slot gets no K or D/ST list. null when the counts are unknown (then every position is shown).
function positions(counts) {
  if (!counts || typeof counts !== 'object') return null;
  const ids = new Set();
  for (const [k, n] of Object.entries(counts)) { const slot = Number(k); if (slot === 20 || slot === 21 || !(Number(n) > 0)) continue; for (const pid of ELIG[slot] || []) ids.add(pid); }
  return ids.size ? Object.keys(POS).map(Number).filter(id => ids.has(id)).sort((a, b) => a - b).map(id => POS[id]) : null;
}
// The player-pool requests for this league: [{ slots, limit, avail }] (available players per position group, then every D/ST).
function requests(counts) {
  const pos = positions(counts), on = slot => !pos || (ELIG[slot] || []).some(pid => pos.includes(POS[pid]));
  return [...GROUPS.map(g => ({ slots: g[0], limit: g[1], avail: true })), { slots: [16], limit: 40, avail: false }].filter(q => q.slots.some(on));
}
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
const mkKind = k => k === 'market' || k === 'partial' || k === 'model';
// What list rows carry of a D/ST model: the headline and its range. The parts, tiers and ladder only travel with the open page (player()).
const slimModel = m => ({ mean: m.mean, p10: m.p10, p90: m.p90, src: m.src, opp: m.opp, oppPts: m.oppPts, tdSrc: m.tdSrc, tdP: m.tdP, asOf: m.asOf });

/**
 * @param o { rows: parse() records (available skill players and kickers, plus every D/ST), sp, w: mktproj weights, scoringItems,
 *            gameOf(proId) -> { ab, gid, state: 'PRE'|'LIVE'|'FINAL'|'BYE', frac, vs, kick, kickTs, clock, oppPts?, oppFinal? (in progress) },
 *            propsOf(g) -> Kalshi prop rows for that game (or null), dstOf(g) -> { totals, td, implied: { [ab]: pts }, asOf } (or null),
 *            oppOf(g) -> opponent abbreviation, kc(ab) -> Kalshi team code, teams: { id: { abbrev, name } }, myId,
 *            epOf(r, g) -> the player's actual-vs-expected summary (ep.js) or null: travels on the row as `ep`, changes no number,
 *            wxOf(g) -> the game's weather (weather.js view) or null: ESPN-based numbers of a game with material weather are multiplied by
 *            the position's factor and the row says so (wx: { m, k }); market projections are left alone,
 *            actOf(id) (optional) -> a rostered player's stat line this week from the league data ({ appliedTotal, stats, appliedStats }),
            starters: my lineup, [{ id, n, pid, slot, slotName, state, calc: { full, pos, out, act, proj, slot, a, pr, g } }]: each is valued
 *            here like a free agent (calc.a / calc.pr are mktproj.pickStats maps); or with val (and optionally kind, espn) given directly;
 *            an empty slot is { empty: true, val: 0 }; el (optional): the starting slots he may fill (player.el),
 *            bench: my bench players in the same shape (with el); with bench, the comparison is with my best lineup (TB-01) }
 * @returns { rows: [...skill players and kickers], dst: [...all D/STs] }, both sorted by `best`, highest first. A D/ST row's model is
 *   the short form { mean, p10, p90, src, opp, oppPts, tdSrc, tdP, asOf } (or the live one); the full model is in player().
 */
function view(o) {
  const teams = o.teams || {};
  const base = (r, g) => ({ id: r.id, n: r.n, full: r.full, pos: r.pos, pid: r.pid, ab: g.ab, vs: g.vs || '', kick: g.kick || '', ...(g.kickTs != null ? { kickTs: g.kickTs } : {}), state: g.state, clock: g.clock || '',
    inj: r.inj && r.inj !== 'ACTIVE' ? r.inj : '', out: r.out, status: r.onTeamId ? 'T' : r.status === 'WAIVERS' ? 'W' : 'FA', waiverAt: r.status === 'WAIVERS' ? r.waiverAt : null,
    own: r.own == null ? null : r1(r.own), ownChg: r.ownChg == null ? null : r1(r.ownChg), avg: r.avg == null ? null : r1(r.avg),
    act: r.a ? r.a.appliedTotal || 0 : 0, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r1(r.pr.appliedTotal) : null, head: head(r, g.ab), ...epOf(o, r, g) });
  const dstW = DST.weights(o.scoringItems);
  const settle = (x, g, r) => {   // the headline number when no market or pre-game model applies: the one projection rule (liveproj.js)
    if (g.state === 'BYE') { x.best = 0; x.src = 'bye'; return; }
    const w = wxm(o, r.pos, g);
    if (g.state === 'PRE') { x.best = x.out ? 0 : w && x.espn != null ? r1(x.espn * w.m) : x.espn; x.src = 'espn'; if (w && !x.out && x.espn != null) x.wx = w; return; }
    const v = liveOf(r, g, dstW, w);
    x.best = r1(v.live); x.src = v.src; if (v.wx) x.wx = w;
    if (v.model) x.model = { mean: v.model.mean, p10: v.model.p10, p90: v.model.p90, live: true, oppPts: v.model.oppPts, oppSrc: v.model.oppSrc };
  };

  // every D/ST first: the model needs the other defense's touchdown expectation
  const recs = (o.rows || []).map(r => withAct(o, r));
  const dstRecs = recs.filter(r => r.pos === 'D/ST').map(r => ({ r, g: o.gameOf(r.proId) }));
  const tdByAb = {};
  for (const { r, g } of dstRecs) if (r.pr) tdByAb[g.ab] = DST.tdMean(r.pr.stats);
  const dst = dstRecs.map(({ r, g }) => {
    const x = base(r, g);
    x.owner = r.onTeamId ? (teams[r.onTeamId] ? teams[r.onTeamId].abbrev || teams[r.onTeamId].name : 'Rostered') : '';
    x.mine = !!r.onTeamId && r.onTeamId === o.myId;
    settle(x, g, r);
    const c = dstCalc(o, r, g, opp => tdByAb[opp]);
    if (c.model) { x.model = slimModel(c.model); x.best = c.model.mean; x.src = 'model'; }
    return x;
  });

  const rows = recs.filter(r => r.pos !== 'D/ST' && !r.onTeamId).map(r => {
    const g = o.gameOf(r.proId), x = base(r, g);
    settle(x, g, r);
    const c = skillCalc(o, rec(r), g);
    if (c.m) { const m = c.m; x.mkt = { mean: m.mean, floor: m.floor, ceil: m.ceil, p10: m.p10, p90: m.p90, quality: m.quality, cov: m.cov, tdOnly: !!m.tdOnly, mktShare: m.mktShare, asOf: c.asOf }; x.best = m.mean; delete x.wx;   // a market projection is never weather-adjusted: the price has the forecast in
      // 'market' only when the market prices most of what is still to come; a touchdown price on top of ESPN's yards and catches is 'partial'
      x.src = srcOf(m);
      // market vs ESPN (disagree.js): the gap and whether it is flagged; only before kickoff, never for a player who is out
      const dis = DIS.gap({ mkt: x.mkt, espn: x.espn, state: x.state, out: x.out });
      if (dis) x.dis = dis; }
    return x;
  });

  // TB-01: "vs your starter" is measured against MY BEST LINEUP, not my starters as set. The open slots are those of starters who have not
  // kicked off (a starter on bye, an empty slot included); a slot whose player is in progress or final is locked. The best lineup fills
  // the open slots from those starters and my bench players who have not kicked off and are not out (lineup.js-style exact maximum: the
  // lineups that fit form a matroid, so adding players by value, highest first, whenever they still fit, is optimal). A free agent is then
  // compared with the player of that lineup he would push out: the lowest-valued one whose removal lets him fit (an empty slot or a starter
  // on bye counts as 0). A bench player better than a starter takes the starter's place first, so the tab never advises an add who would
  // sit behind my own bench.
  const dstById = Object.fromEntries(dst.map(d => [d.id, d]));
  const value = s => {   // a roster player's number, valued here like a free agent: { val, kind, espn }
    const d = s.pid === 16 ? dstById[s.id] : null;
    if (d) return { ...s, val: d.best, kind: d.src, espn: d.out ? 0 : wxe(d.espn, d.wx) };   // my own D/ST: the number its row shows
    if (typeof s.val === 'number' || !s.calc) return s;
    const c = s.calc, espn = c.out ? 0 : wxe(c.proj, wxm(o, c.pos, c.g)), k = skillCalc(o, c, c.g);
    return k.m ? { ...s, val: k.m.mean, kind: srcOf(k.m), espn } : { ...s, val: espn, kind: 'espn', espn };
  };
  const slotsFor = pid => Object.keys(ELIG).map(Number).filter(k => ELIG[k].includes(pid));
  const openSlots = [], pool = [];
  for (const s of o.starters || []) {
    if (s.state !== 'PRE' && s.state !== 'BYE') continue;   // in progress or final: his slot is locked
    openSlots.push(s.slot);
    if (s.empty || s.state === 'BYE') { pool.push({ ...s, val: 0, zero: true, el: [s.slot], rank: 2 }); continue; }   // worth 0 whatever the yardstick
    const v = value(s);
    if (typeof v.val === 'number') pool.push({ ...v, el: [...new Set([s.slot, ...(Array.isArray(s.el) ? s.el : slotsFor(s.pid))])], rank: 0 });
  }
  for (const b of o.bench || []) {
    if (b.state !== 'PRE' || b.empty || (b.calc && b.calc.out) || b.out) continue;
    const v = value(b);
    if (typeof v.val === 'number') pool.push({ ...v, bench: true, el: Array.isArray(b.el) ? b.el : slotsFor(b.pid), rank: 1 });
  }
  const fits = xs => fitSlots(xs.map(x => x.el), openSlots);
  // highest value first; on a tie a starter keeps his place before a bench player, and a placeholder worth 0 comes last
  const best = [];
  for (const x of pool.slice().sort((a, b) => b.val - a.val || a.rank - b.rank)) if (best.length < openSlots.length && fits([...best, x])) best.push(x);
  { const m = fits(best) || []; best.forEach((x, i) => { x.at = x.bench ? openSlots[m[i]] : x.slot; }); }   // a bench player is named by the slot he would fill
  for (const x of [...rows, ...dst]) {
    if (x.state !== 'PRE' || x.status === 'T' || x.best == null) continue;
    const xe = x.out ? 0 : wxe(x.espn, x.wx);   // ESPN's projection as the app counts it (weather included), like the starter's
    const xel = slotsFor(x.pid);
    if (!xel.some(k => openSlots.includes(k))) continue;
    // lowest value first; at equal value an empty slot, then the position's own slot before a flex
    const own = s => (ELIG[s.at] || []).length === 1 ? 0 : 1;
    const c = best.filter((s, i) => s.id !== x.id && fits([...best.slice(0, i), ...best.slice(i + 1), { el: xel }])).map(s => {
      // one side priced by a market or the model, the other only by ESPN: both on ESPN's projection
      const mixed = !s.zero && s.kind != null && mkKind(s.kind) !== mkKind(x.src);
      return mixed && s.espn != null && xe != null ? { ...s, val: s.espn, mine: xe, basis: 'espn' } : { ...s, mine: x.best, basis: mixed ? 'mixed' : '' };
    }).sort((a, b) => a.val - b.val || !!b.empty - !!a.empty || own(a) - own(b))[0];
    if (c) x.up = { d: r1(c.mine - c.val), n: c.n, slot: c.bench ? slotName(c.at) : c.slotName, val: r1(c.val), ...(c.basis === 'espn' ? { espn: true } : c.basis === 'mixed' ? { mixed: true } : {}), ...(c.empty ? { empty: true } : c.state === 'BYE' ? { bye: true } : c.bench ? { bench: true } : {}) };
  }
  const by = (a, b) => (b.best == null ? -1 : b.best) - (a.best == null ? -1 : a.best) || (b.own || 0) - (a.own || 0);
  return { rows: rows.sort(by), dst: dst.sort(by) };
}

// Can these players fill distinct open slots? els[i]: the slot ids player i may fill; slots: the open slot ids (one entry per slot).
// Returns the slot index of each player (an exact bipartite matching, augmenting paths) or null when they do not all fit.
function fitSlots(els, slots) {
  const at = new Array(slots.length).fill(-1), mine = new Array(els.length).fill(-1);
  const go = (i, seen) => {
    for (let j = 0; j < slots.length; j++) {
      if (seen[j] || !els[i].includes(slots[j])) continue;
      seen[j] = true;
      if (at[j] < 0 || go(at[j], seen)) { at[j] = i; mine[i] = j; return true; }
    }
    return false;
  };
  for (let i = 0; i < els.length; i++) if (!go(i, [])) return null;
  return mine;
}

// LD-06: a rostered player's points this week from the league data the lineups use (o.actOf(id) -> { appliedTotal, stats, appliedStats },
// refreshed with the live scores), not from the player-pool list, which is read every 5 to 10 minutes. Others keep the list's numbers.
const withAct = (o, r) => { const a = r.onTeamId && o.actOf ? o.actOf(r.id) : null; return a && typeof a.appliedTotal === 'number' ? { ...r, a } : r; };

// Actual vs expected points lately (ep.js summary, injected by main.js): { ep } or nothing.
const epOf = (o, r, g) => { const e = o.epOf ? o.epOf(r, g) : null; return e ? { ep: e } : null; };

// The one projection rule applied to a parse() record.
const liveOf = (r, g, dstW, w) => LP.playerLive({ pos: r.pos, out: r.out, act: r.a ? r.a.appliedTotal || 0 : 0, proj: r.pr ? r.pr.appliedTotal || 0 : 0, g, name: r.full, wx: w ? w.m : null,
  dst: g.state === 'LIVE' && r.pos === 'D/ST' ? { w: dstW, ap: r.a && r.a.appliedStats, ast: r.a && r.a.stats, st: r.pr && r.pr.stats } : null });
// The weather factor of a position in a game that is still to be played or under way ({ m, k } or null), and an ESPN number with it applied.
const wxm = (o, pos, g) => (o.wxOf && g && (g.state === 'PRE' || g.state === 'LIVE') ? WX.mult(pos, o.wxOf(g)) : null);
const wxe = (v, w) => (v == null || !w ? v : r1(v * w.m));
// 'market' only when the market prices most of what is still to come; a touchdown price on top of ESPN's yards and catches is 'partial'
const srcOf = m => (m.tdOnly || (m.mktShare != null && m.mktShare < 0.5) ? 'partial' : 'market');
// A parse() record as the { full, pos, out, act, proj, slot, a, pr } skillCalc wants (a roster player arrives in this shape from main.js).
const rec = r => ({ full: r.full, pos: r.pos, out: r.out, act: r.a ? r.a.appliedTotal || 0 : 0, proj: r.pr ? r.pr.appliedTotal || 0 : 0, slot: null, a: pick(r.a), pr: pick(r.pr) });
// The pieces view() and player() share: one skill player's market projection, one D/ST's model.
function skillCalc(o, r, g) {
  if (!g || r.pos === 'K' || r.pos === 'D/ST' || r.out || (g.state !== 'PRE' && g.state !== 'LIVE')) return { items: [], m: null, skip: [] };
  const mk = o.propsOf ? o.propsOf(g) : null, items = mk ? pickProps(mk, { full: r.full, pos: r.pos, g, box: null }) : [];
  if (!items.length) return { items, m: null, skip: [] };
  const { r: m, skip } = MP.projectFull(items, { w: o.w, slot: r.slot == null ? null : r.slot, pos: r.pos, act: r.act || 0, proj: r.proj || 0, frac: g.frac, a: r.a || null, pr: r.pr || null });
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
      const w = wxm(o, 'D/ST', g);
      const m = DST.project({ name: r.full, wx: w ? w.m : null, st: r.pr.stats, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r.pr.appliedTotal : null, w: dstW, ladder: mk.totals && mk.totals[o.kc ? o.kc(opp) : opp], implied: mk.implied && mk.implied[opp], td: mk.td, otherTd: otherTd ? otherTd(opp) : null });
      if (m) model = { ...m, asOf: mk.asOf || null, tdP: mk.td ? Math.round(mk.td.p * 1000) / 1000 : null, td: mk.td ? { p: Math.round(mk.td.p * 1000) / 1000, src: mk.td.src || 'mid', wide: !!mk.td.wide } : null, opp };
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
  const r0 = (o && o.rows || []).find(x => x.id === id);
  if (!r0) return null;
  const r = withAct(o, r0);
  const g = o.gameOf(r.proId), act = r.a ? r.a.appliedTotal || 0 : 0, proj = r.pr ? r.pr.appliedTotal || 0 : 0, teams = o.teams || {};
  const w = wxm(o, r.pos, g), lv = liveOf(r, g, DST.weights(o.scoringItems), w), live = lv.live;
  const p = { id: r.id, brk: null, n: r.n, full: r.full, pid: r.pid, pos: r.pos, slot: null, slotName: r.pos, act, proj, live, liveSrc: lv.src, rem: Math.max(0, live - act), g, out: r.out, inj: r.inj || '', head: head(r, g.ab),
    fa: { status: r.onTeamId ? 'T' : r.status === 'WAIVERS' ? 'W' : 'FA', owner: r.onTeamId && teams[r.onTeamId] ? teams[r.onTeamId].name || teams[r.onTeamId].abbrev : '' } };
  if (lv.wx || (w && r.pos === 'D/ST' && g.state === 'PRE' && !r.out)) p.wx = w;
  Object.assign(p, epOf(o, r, g));
  if (r.pos === 'D/ST') {
    const other = {}; for (const x of o.rows) if (x.pos === 'D/ST' && x.pr) other[o.gameOf(x.proId).ab] = DST.tdMean(x.pr.stats);
    const c = dstCalc(o, r, g, opp => other[opp]);
    if (c.model) p.model = c.model;
    else if (lv.model) p.liveModel = lv.model;
    return { p, items: c.items };
  }
  const c = skillCalc(o, rec(r), g);
  if (c.m) p.mkt = { ...c.m, asOf: c.asOf };
  const dis = DIS.gap({ mkt: p.mkt, espn: r.pr && typeof r.pr.appliedTotal === 'number' ? r1(r.pr.appliedTotal) : null, state: g.state, out: r.out });
  if (dis) p.dis = dis;
  if (c.skip.length) p.mktSkip = c.skip;
  return { p, items: c.items };
}

module.exports = { filter, parse, view, player, positions, requests, GROUPS, POS, ELIG, SLOTS, slotName, canPlay, posFromSlots };
