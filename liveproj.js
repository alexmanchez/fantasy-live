'use strict';
// The one rule for "projected" points this week, for a player and for a team. Everything the app calls "projected" without another
// label (hero, lineups, league scoreboard, "Standings if this week plays out", swings, free agents) is this number; ESPN's own
// live team projection (side.espn) and the market projection (player.mkt / side.mkt) are separate numbers shown under their own names.
//
//   player: game over or bye -> points scored ('final' | 'bye')
//           not kicked off   -> ESPN's projection, 0 when ruled out ('espn')
//           in progress      -> points so far + ESPN's pre-game projection x the share of the game left ('live': the app's estimate, not ESPN's)
//           weather          -> in a game with heavy rain, heavy snow, wind of 20+ mph or 20°F and colder (weather.js) the part of
//                               ESPN's projection still to come is multiplied by the position's weather factor (o.wx); the result
//                               says so (wx: true) and player.proj stays ESPN's own number
//           in progress D/ST -> the live D/ST model (dstproj.projectLive): a defense's points-allowed credit falls as the opponent
//                               scores, so "so far + what is left" double counts ('model')
//   team:   the sum of its starters' numbers, plus any points ESPN's team total has that the player rows do not yet.
//
// Pure module: no Electron, no network. Used by main.js and freeagents.js; tested by test/freeagents.test.js.
const DST = require('./dstproj');

/**
 * @param o { pos, out, act, proj, g: { state, frac, oppPts, oppFinal }, name, wx (the weather multiplier of this position in this game, or null),
 *            dst (D/ST in progress): { w: DST.weights(scoringItems), ap, ast: ESPN actual appliedStats / stats, st: ESPN projected stats } }
 * @returns { live, src: 'final'|'bye'|'espn'|'live'|'model', model? (the live D/ST model's result), wx? (true when the multiplier was applied) }
 */
function playerLive(o) {
  const g = o.g || {}, act = Number(o.act) || 0, proj = Number(o.proj) || 0;
  if (g.state === 'BYE') return { live: act, src: 'bye' };
  if (g.state === 'FINAL') return { live: act, src: 'final' };
  const m = Number(o.wx) > 0 && Number(o.wx) !== 1 ? Number(o.wx) : null, W = m ? { wx: true } : {};
  if (g.state === 'PRE') return o.out ? { live: 0, src: 'espn' } : { live: proj * (m || 1), src: 'espn', ...W };
  const frac = Math.min(1, Math.max(0, g.frac == null ? 1 : g.frac));
  if (o.pos === 'D/ST') {
    const d = o.dst || {};
    const m = DST.projectLive({ name: o.name, w: d.w, act, ap: d.ap, ast: d.ast, st: d.st, frac, oppNow: g.oppPts, oppFinal: g.oppFinal });
    if (m) return { live: m.mean, src: 'model', model: m };
    // league scoring not loaded yet: a blend that is right at kickoff and at the whistle
    return { live: frac * proj + (1 - frac) * act, src: 'live' };
  }
  return { live: act + proj * frac * (m || 1), src: 'live', ...(frac > 0 ? W : {}) };
}

// A team's projected total from its starters ([{ live, act }]); teamAct = ESPN's team total so far when it is ahead of the player rows.
function teamLive(starters, teamAct) {
  let live = 0, sumAct = 0;
  for (const p of starters || []) { live += Number(p.live) || 0; sumAct += Number(p.act) || 0; }
  return live + Math.max(0, (teamAct == null ? sumAct : teamAct) - sumAct);
}

module.exports = { playerLive, teamLive };
