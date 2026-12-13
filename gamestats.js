// Game stats of one NFL game, read from ESPN's game summary (`summary?event=ID`, the request main.js already makes for the box score and
// drives): game leaders, team stats, the box score by player and the scoring plays. Pure: `parse(summary, game)` returns only what the
// renderer shows, every text as ESPN gives it, `a` = away and `h` = home (by team id, never by ESPN's display order).
// A part ESPN did not send is an empty list, never a guess.

const str = v => (v == null ? '' : String(v).trim());
const sid = v => (v == null ? '' : String(v));

// The team stats rows, in the order they are shown. `main` rows are the ones ESPN's own game page leads with; `eff` rows read "made-attempts".
const TEAM_ROWS = [
  ['totalYards', 'Total yards', 1], ['turnovers', 'Turnovers', 1, 'low'], ['firstDowns', '1st downs', 1], ['totalPenaltiesYards', 'Penalties', 1, 'low'],
  ['thirdDownEff', '3rd down', 1, 'eff'], ['fourthDownEff', '4th down', 1, 'eff'], ['redZoneAttempts', 'Red zone', 1, 'eff'], ['possessionTime', 'Possession', 1, 'time'],
  ['totalOffensivePlays', 'Total plays'], ['yardsPerPlay', 'Yards per play'], ['totalDrives', 'Drives'],
  ['netPassingYards', 'Passing yards'], ['completionAttempts', 'Comp / Att'], ['yardsPerPass', 'Yards per pass'], ['sacksYardsLost', 'Sacks - yards lost', 0, 'low'],
  ['rushingYards', 'Rushing yards'], ['rushingAttempts', 'Rushing attempts'], ['yardsPerRushAttempt', 'Yards per rush'],
  ['interceptions', 'Interceptions thrown', 0, 'low'], ['fumblesLost', 'Fumbles lost', 0, 'low'], ['defensiveTouchdowns', 'Defense / special teams TDs']
];
// The number a comparison bar is drawn from: seconds for a clock, otherwise the first number of the text ("2-9" penalties = 2, "1-3" = 1 made).
function barNum(txt, kind) {
  const s = str(txt);
  if (kind === 'time') { const m = /^(\d+):(\d\d)$/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  const m = /-?\d+(?:\.\d+)?/.exec(s.replace(/,/g, ''));
  return m ? Number(m[0]) : null;
}
function teamStats(d, awayId, homeId) {
  const teams = (d && d.boxscore && d.boxscore.teams) || [];
  const of = id => { const t = teams.find(x => x && x.team && sid(x.team.id) === id); const m = {}; for (const s of (t && t.statistics) || []) if (s && s.name && !(s.name in m)) m[s.name] = str(s.displayValue); return t ? m : null; };
  const A = of(awayId), H = of(homeId);
  if (!A || !H) return [];
  const out = [];
  for (const [k, label, main, kind] of TEAM_ROWS) {
    if (!(k in A) && !(k in H)) continue;
    const show = v => (v == null || v === '' ? '–' : kind === 'eff' ? v.replace('-', '/') : v);
    out.push({ k, label, main: !!main, a: show(A[k]), h: show(H[k]), an: barNum(A[k], kind), hn: barNum(H[k], kind) });
  }
  return out;
}

const LEADER_LABEL = { passingYards: 'Passing yards', rushingYards: 'Rushing yards', receivingYards: 'Receiving yards', sacks: 'Sacks', totalTackles: 'Tackles' };
function leaders(d, awayId, homeId) {
  const L = (d && d.leaders) || [];
  const of = id => { const t = L.find(x => x && x.team && sid(x.team.id) === id); return (t && t.leaders) || []; };
  const A = of(awayId), H = of(homeId);
  const one = (cats, name) => {
    const c = cats.find(x => x && x.name === name), l = c && c.leaders && c.leaders[0], at = l && l.athlete;
    if (!at) return null;
    const v = l.mainStat && l.mainStat.value != null ? str(l.mainStat.value) : l.value != null ? str(l.value) : '';
    return { id: sid(at.id), n: str(at.shortName || at.displayName), pos: str(at.position && at.position.abbreviation), img: str(at.headshot && at.headshot.href), v, sub: str(l.summary) };
  };
  const names = []; for (const c of [...A, ...H]) if (c && c.name && !names.includes(c.name)) names.push(c.name);
  const out = [];
  for (const name of names) {
    const a = one(A, name), h = one(H, name);
    if (!a && !h) continue;
    const c = [...A, ...H].find(x => x && x.name === name);
    out.push({ k: name, label: LEADER_LABEL[name] || str(c && c.displayName) || name, a, h });
  }
  return out;
}

const BOX_TITLE = { passing: 'Passing', rushing: 'Rushing', receiving: 'Receiving', fumbles: 'Fumbles', defensive: 'Defense', interceptions: 'Interceptions', kickReturns: 'Kick returns', puntReturns: 'Punt returns', kicking: 'Kicking', punting: 'Punting' };
const short = at => { const f = str(at.firstName), l = str(at.lastName); return str(at.shortName) || (f && l ? `${f[0]}. ${l}` : str(at.displayName)); };
function box(d, awayId, homeId) {
  const P = (d && d.boxscore && d.boxscore.players) || [];
  const of = id => {
    const t = P.find(x => x && x.team && sid(x.team.id) === id), out = [];
    for (const cat of (t && t.statistics) || []) {
      const labels = (cat.labels || []).map(str), n = labels.length;
      const rows = (cat.athletes || []).filter(a => a && a.athlete && Array.isArray(a.stats)).map(a => ({ id: sid(a.athlete.id), n: short(a.athlete), s: labels.map((_, i) => str(a.stats[i])) }));
      if (!rows.length || !n) continue;
      out.push({ k: str(cat.name), title: BOX_TITLE[cat.name] || str(cat.name), labels, rows, tot: Array.isArray(cat.totals) && cat.totals.length ? labels.map((_, i) => str(cat.totals[i])) : null });
    }
    return out;
  };
  return { a: of(awayId), h: of(homeId) };
}

function scoring(d, awayId) {
  return ((d && d.scoringPlays) || []).filter(p => p && p.text).map(p => ({
    q: (p.period && Number(p.period.number)) || null, clk: str(p.clock && p.clock.displayValue), away: sid(p.team && p.team.id) === awayId, ab: str(p.team && p.team.abbreviation),
    ty: str(p.type && p.type.abbreviation) || str(p.type && p.type.text), t: str(p.text), as: Number(p.awayScore) || 0, hs: Number(p.homeScore) || 0 }));
}

// g: the game as main.js holds it ({ away: { id }, home: { id } }). null when the summary cannot be read at all.
function parse(d, g) {
  if (!d || typeof d !== 'object' || !g || !g.away || !g.home) return null;
  const a = sid(g.away.id), h = sid(g.home.id);
  const part = f => { try { return f(); } catch { return null; } };
  const bx = part(() => box(d, a, h)) || { a: [], h: [] };
  return { leaders: part(() => leaders(d, a, h)) || [], team: part(() => teamStats(d, a, h)) || [], box: bx, scoring: part(() => scoring(d, a)) || [] };
}
const empty = s => !s || (!s.leaders.length && !s.team.length && !s.box.a.length && !s.box.h.length && !s.scoring.length);

module.exports = { parse, empty, barNum, TEAM_ROWS };
