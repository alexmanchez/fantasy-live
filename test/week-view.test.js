'use strict';
// The week switcher (IPC `week`, snap.weekNav / ahead / tbd) through the real main.js on the synthetic world (test/fixtures/world.js):
// next week is read with the teams' rosters (ESPN's schedule carries no lineups for a week that has not begun), nothing in it has been
// scored, the point feed stays the current week's, and going back restores the current week. A week ahead without a matchup for my
// team (a playoff round not set yet) still shows my roster.
const test = require('node:test');
const assert = require('node:assert');
const { buildFull, SP } = require('./fixtures/world');
const SIM = require('../seasonsim');

// ESPN's answers for the week after the current one: the schedule names the teams only; the rosters come in `teams` (mRoster), each
// player with a projection for that week and none of the current week's stats.
function aheadWorld(W, { matchups }) {
  const urls = [];
  const cur = W.score, sb = W.scoreboard;
  const entries = t => t.ros.map(([slot, p]) => ({ lineupSlotId: slot, playerPoolEntry: { appliedStatTotal: 31.4, player: { ...p, stats: [{ seasonId: 2026, scoringPeriodId: SP + 1, statSourceId: 1, statSplitTypeId: 1, appliedTotal: 9.5, stats: {} }] } } }));
  W.score = url => {
    urls.push(url);
    if (!new RegExp(`scoringPeriodId=${SP + 1}&`).test(url)) return cur(url);
    return { schedule: [...cur(url).schedule, ...(matchups ? [1, 2, 3, 4, 5, 6].map(i => ({ matchupPeriodId: SP + 1, home: { teamId: W.teams[i * 2 - 2].id, totalPoints: 0 }, away: { teamId: W.teams[i * 2 - 1].id, totalPoints: 0 } })) : [])],
      teams: /view=mRoster/.test(url) ? W.teams.map(t => ({ id: t.id, roster: { entries: entries(t) } })) : undefined };
  };
  W.scoreboard = url => { urls.push(url); return /week=/.test(url) ? { week: { number: SP + 1 }, season: { type: 2 }, events: [] } : sb(url); };
  // the league runs one week past the world's last regular week, and half of the NFL teams play in it
  W.status.status.finalScoringPeriod = SP + 3;
  W.proTeams.forEach((t, i) => { const o = W.proTeams[i ^ 1]; if (o) t.proGamesByScoringPeriod[SP + 1] = [{ date: Date.now() + 5 * 86400000, homeProTeamId: Math.min(t.id, o.id), awayProTeamId: Math.max(t.id, o.id) }]; });
  return urls;
}

test('viewPeriod: only the week after the current one, never past the league\'s last week', () => {
  const v = { scoringPeriodId: 15, status: { currentMatchupPeriod: 15, finalScoringPeriod: 17 }, settings: { scheduleSettings: { matchupPeriods: { 15: [15], 16: [16, 17] } } } };
  assert.deepStrictEqual(SIM.viewPeriod(v, 16), { sp: 16, mp: 16 });
  assert.strictEqual(SIM.viewPeriod(v, 17), null);
  assert.strictEqual(SIM.viewPeriod(v, 15), null);
  assert.strictEqual(SIM.viewPeriod({ ...v, scoringPeriodId: 17, status: { ...v.status, currentMatchupPeriod: 16 } }, 18), null, 'the last week has no next week');
  assert.deepStrictEqual(SIM.viewPeriod({ ...v, scoringPeriodId: 16, status: { ...v.status, currentMatchupPeriod: 16 } }, 17), { sp: 17, mp: 16 }, 'the second week of a two-week round keeps its matchup period');
  assert.deepStrictEqual(SIM.viewPeriod({ scoringPeriodId: 3, status: { currentMatchupPeriod: 3 } }, 4), { sp: 4, mp: 4 }, 'no period table: the next period');
  assert.strictEqual(SIM.viewPeriod({ scoringPeriodId: 18, status: {} }, 19), null);
});

test('next week: lineups from the rosters, nothing scored, no feed; and back to the current week', { timeout: 120000 }, async () => {
  let urls, before, ahead, refused;
  const back = await buildFull(W => { urls = aheadWorld(W, { matchups: true }); }, async ({ M, handlers, settle }) => {
    before = await settle(1);
    refused = [await handlers.week({}, SP + 2), await handlers.week({}, 'x'), await handlers.week({}, SP - 1)];
    assert.strictEqual(await handlers.week({}, SP + 1), true);
    await M.kickAll(); ahead = JSON.parse(JSON.stringify(await settle(3)));
    assert.strictEqual(await handlers.week({}, SP), true);
    await M.kickAll(); return settle(3);
  });
  assert.deepStrictEqual(before.weekNav, { cur: SP, next: SP + 1 });
  assert.ok(!before.ahead && before.week === SP && before.feed.length > 0);
  assert.deepStrictEqual(refused, [false, false, false], 'only the current week and the one after it');

  assert.strictEqual(ahead.week, SP + 1); assert.strictEqual(ahead.matchupPeriod, SP + 1); assert.strictEqual(ahead.ahead, true);
  assert.deepStrictEqual(ahead.weekNav, { cur: SP, next: SP + 1 });
  assert.ok(ahead.me && ahead.op && !ahead.bye && !ahead.tbd, 'my matchup of next week');
  assert.strictEqual(ahead.me.S.length, before.me.S.length, 'the lineup as it is set now');
  const all = [...ahead.me.S, ...ahead.me.bn, ...ahead.op.S, ...ahead.op.bn];
  assert.ok(all.every(p => p.act === 0), 'nothing has been scored (never the current week\'s total)');
  assert.ok(all.every(p => p.proj === 9.5), 'that week\'s projection');
  assert.ok(all.every(p => p.g.state === 'PRE' || p.g.state === 'BYE'), 'no game of next week has started');
  assert.ok(all.some(p => p.g.state === 'PRE' && p.g.kickTs > Date.now()));
  assert.strictEqual(ahead.me.act, 0); assert.strictEqual(ahead.op.act, 0);
  assert.ok(ahead.me.live > 0 && ahead.wp > 0 && ahead.wp < 1);
  assert.deepStrictEqual(ahead.feed, [], 'no point feed for a week that has not begun');
  assert.strictEqual(ahead.league.length, 6);
  assert.ok(urls.some(u => new RegExp(`scoringPeriodId=${SP + 1}&view=mScoreboard&view=mMatchupScore&view=mRoster`).test(u)), 'the scores of next week are asked for with the rosters');
  assert.ok(urls.some(u => new RegExp(`scoreboard\\?seasontype=2&week=${SP + 1}`).test(u)), 'the NFL scoreboard of next week');
  assert.ok(!urls.some(u => new RegExp(`scoringPeriodId=${SP}&.*view=mRoster`).test(u)), 'the current week is asked for as before');

  assert.ok(!back.ahead && back.week === SP);
  assert.deepStrictEqual(back.feed, before.feed, 'the current week\'s feed is untouched');
  assert.deepStrictEqual(back.me.S.map(p => [p.id, p.act]), before.me.S.map(p => [p.id, p.act]));
});

test('next week without a matchup yet (a playoff round not set): my roster travels alone', { timeout: 120000 }, async () => {
  const s = await buildFull(W => { aheadWorld(W, { matchups: false }); }, async ({ M, handlers, settle }) => {
    await handlers.week({}, SP + 1); await M.kickAll(); return settle(3);
  });
  assert.strictEqual(s.week, SP + 1);
  assert.ok(s.ahead && s.tbd && s.bye && !s.me, 'no opponent is invented');
  assert.ok(s.byeTeam && s.byeTeam.S.length > 0 && s.byeTeam.S.every(p => p.act === 0 && p.proj === 9.5));
  assert.deepStrictEqual(s.league, []);
});
