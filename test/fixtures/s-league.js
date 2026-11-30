'use strict';
// Synthetic ESPN league payload for the season tests and the season harness scenarios (no real names).
// n teams (strength falls with the id), round-robin regular season of regN weeks, every NFL team plays every week 1-18 unless noted.
function proMap(skip = {}) {
  const m = {};
  for (let id = 1; id <= 8; id++) m[id] = { ab: 'T' + id, games: {} };
  for (let wk = 1; wk <= 18; wk++) for (let id = 1; id <= 8; id += 2) {
    if (skip[wk]) continue;
    const g = [{ homeProTeamId: id, awayProTeamId: id + 1 }]; m[id].games[wk] = g; m[id + 1].games[wk] = g;
  }
  return m;
}
function league({ n = 12, nPO = 6, regN = 10, cur = 6, roundLen, slots, rule, ties = {}, extra = {}, playoff = [], statusExtra = {}, injured = {}, swap } = {}) {
  const sp = cur, teams = [], entries = id => {
    const k = 1 + (n - id) * 0.04, ros = (pos, v, i) => ({ lineupSlotId: 20, playerPoolEntry: { player: { id: id * 100 + i, defaultPositionId: pos, proTeamId: 1 + (i % 8), injuryStatus: injured[id * 100 + i] || 'ACTIVE', stats: [{ seasonId: 2026, scoringPeriodId: 0, statSourceId: 1, statSplitTypeId: 0, appliedTotal: v * k * (18 - sp + 1) }] } } });
    return [ros(1, 20, 1), ros(1, 17, 2), ros(2, 14, 3), ros(2, 11, 4), ros(2, 8, 5), ros(3, 13, 6), ros(3, 12, 7), ros(3, 9, 8), ros(4, 10, 9), ros(5, 8, 10), ros(16, 9, 11)];
  };
  for (let id = 1; id <= n; id++) {
    const g = (cur - 1), w = Math.max(0, Math.round(g * (0.8 - id * 0.05))), t = ties[id] || 0;
    teams.push({ id, name: 'Team ' + id, logo: '', playoffSeed: id, record: { overall: { wins: w, losses: g - w - t, ties: t, pointsFor: 1500 - id * 20, pointsAgainst: 1400, gamesBack: 0, streakType: 'WIN', streakLength: 1 } }, roster: { entries: entries(id) } });
  }
  const schedule = [];
  const ids = teams.map(t => t.id);
  for (let mp = 1; mp <= regN; mp++) {
    const rot = ids.slice(1); const r = (mp - 1) % rot.length; const arr = [ids[0], ...rot.slice(r), ...rot.slice(0, r)];
    for (let i = 0; i < n / 2; i++) {
      const home = { teamId: arr[i] }, away = { teamId: arr[n - 1 - i] };
      if (mp < cur) { home.totalPoints = 110 + ((mp * 7 + arr[i] * 13) % 40); away.totalPoints = 110 + ((mp * 11 + arr[n - 1 - i] * 5) % 40); }
      schedule.push({ matchupPeriodId: mp, playoffTierType: 'NONE', home, away });
    }
  }
  schedule.push(...playoff);
  const ss = { matchupPeriodCount: regN, playoffTeamCount: nPO, ...(roundLen ? { playoffMatchupPeriodLength: roundLen } : {}), ...(rule ? { playoffSeedingRule: rule } : {}) };
  return { scoringPeriodId: sp, seasonId: 2026, status: { currentMatchupPeriod: cur, ...statusExtra }, settings: { scheduleSettings: ss, rosterSettings: { lineupSlotCounts: slots || { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 6, 21: 1 } } }, teams, schedule, ...extra, _swap: swap };
}
module.exports = { proMap, league };
