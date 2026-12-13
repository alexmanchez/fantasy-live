// A synthetic ESPN game summary (`summary?event=ID`) in the shape gamestats.js reads: invented players, away team id '1', home team id '2'.
// Used by test/gamestats.test.js and, parsed, as the canned `gstats` answer of the smoke and QA harnesses.
const ath = (id, first, last, pos) => ({ id: String(id), firstName: first, lastName: last, displayName: `${first} ${last}`, shortName: `${first[0]}. ${last}`, position: { abbreviation: pos }, headshot: null });
const P = {
  aq: ath(9001, 'Cal', 'Ward', 'QB'), ar: ath(9002, 'Tre', 'Pollard', 'RB'), aw: ath(9003, 'Eli', 'Ayo', 'WR'), aw2: ath(9004, 'Van', 'Dike', 'WR'), ad: ath(9005, 'Jeff', 'Simms', 'DT'), ak: ath(9006, 'Joe', 'Slye', 'K'),
  hq: ath(9101, 'Jay', 'Gough', 'QB'), hr: ath(9102, 'Sam', 'Vaki', 'RB'), hr2: ath(9103, 'Jah', 'Gibbs', 'RB'), hw: ath(9104, 'Jameson', 'Wills', 'WR'), hw2: ath(9105, 'Amon', 'Brown', 'WR'), hd: ath(9106, 'Kerby', 'Josephs', 'S'), hk: ath(9107, 'Jake', 'Bates', 'K')
};
const lead = (a, v, summary) => ({ displayValue: `${summary}, ${v}`, value: v, mainStat: { value: String(v), label: 'YDS' }, summary, athlete: a });
const cat = (name, displayName, l) => ({ name, displayName, leaders: l ? [l] : [] });
const st = (name, displayValue, label, value = '-') => ({ name, displayValue, value, label });
const teamStats = v => [st('firstDowns', v[0], '1st Downs'), st('thirdDownEff', v[1], '3rd down efficiency'), st('fourthDownEff', v[2], '4th down efficiency'), st('totalOffensivePlays', v[3], 'Total Plays'),
  st('totalYards', v[4], 'Total Yards'), st('yardsPerPlay', v[5], 'Yards per Play'), st('totalDrives', v[6], 'Total Drives'), st('netPassingYards', v[7], 'Passing'), st('completionAttempts', v[8], 'Comp/Att'),
  st('yardsPerPass', v[9], 'Yards per pass'), st('interceptions', v[10], 'Interceptions thrown'), st('sacksYardsLost', v[11], 'Sacks-Yards Lost'), st('rushingYards', v[12], 'Rushing'), st('rushingAttempts', v[13], 'Rushing Attempts'),
  st('yardsPerRushAttempt', v[14], 'Yards per rush'), st('redZoneAttempts', v[15], 'Red Zone (Made-Att)'), st('totalPenaltiesYards', v[16], 'Penalties'), st('turnovers', v[17], 'Turnovers'), st('fumblesLost', v[18], 'Fumbles lost'),
  st('interceptions', v[10], 'Interceptions thrown'), st('defensiveTouchdowns', v[19], 'Defensive / Special Teams TDs'), st('possessionTime', v[20], 'Possession')];
const grp = (name, labels, rows, tot) => ({ name, labels, athletes: rows.map(([a, ...s]) => ({ athlete: a, stats: s })), totals: tot || (rows.length === 1 ? rows[0].slice(1) : []) });
const PASS = ['C/ATT', 'YDS', 'AVG', 'TD', 'INT', 'SACKS', 'RTG'], RUSH = ['CAR', 'YDS', 'AVG', 'TD', 'LONG'], REC = ['REC', 'YDS', 'AVG', 'TD', 'LONG', 'TGTS'], DEF = ['TOT', 'SOLO', 'SACKS', 'TFL', 'PD', 'QB HTS', 'TD'], KICK = ['FG', 'PCT', 'LONG', 'XP', 'PTS'];

function summary() {
  const away = { id: '1', abbreviation: 'AWY' }, home = { id: '2', abbreviation: 'HOM' };
  return {
    // ESPN lists the home team first in `leaders` and the away team first in `boxscore`: the parser must go by team id
    leaders: [
      { team: home, leaders: [cat('passingYards', 'Passing Yards', lead(P.hq, 175, '14/19')), cat('rushingYards', 'Rushing Yards', lead(P.hr, 46, '9 CAR')), cat('receivingYards', 'Receiving Yards', lead(P.hw, 88, '4 REC')),
        cat('sacks', 'Sacks', { displayValue: '1', value: 1, mainStat: { value: '1', label: 'SACKS' }, summary: '', athlete: P.hd }), cat('totalTackles', 'Tackles', { displayValue: '6', value: 6, mainStat: { value: '6', label: 'TOT' }, summary: '4 SOLO', athlete: P.hd })] },
      { team: away, leaders: [cat('passingYards', 'Passing Yards', lead(P.aq, 122, '11/18')), cat('rushingYards', 'Rushing Yards', lead(P.ar, 31, '8 CAR')), cat('receivingYards', 'Receiving Yards', lead(P.aw, 54, '3 REC')),
        cat('sacks', 'Sacks', null), cat('totalTackles', 'Tackles', { displayValue: '5', value: 5, mainStat: { value: '5', label: 'TOT' }, summary: '3 SOLO', athlete: P.ad })] }
    ],
    boxscore: {
      teams: [
        { team: away, homeAway: 'away', statistics: teamStats(['7', '2-6', '0-1', '29', '148', '5.1', '5', '112', '11/18', '5.9', '1', '1-10', '36', '10', '3.6', '0-1', '3-25', '1', '0', '0', ' 13:42']) },
        { team: home, homeAway: 'home', statistics: teamStats(['12', '4-7', '0-0', '34', '236', '6.9', '5', '175', '14/19', '9.2', '0', '0-0', '61', '15', '4.1', '2-2', '1-5', '0', '0', '0', ' 16:18']) }
      ],
      players: [
        { team: away, statistics: [grp('passing', PASS, [[P.aq, '11/18', '122', '6.8', '0', '1', '1-10', '68.5']]), grp('rushing', RUSH, [[P.ar, '8', '31', '3.9', '0', '9'], [P.aq, '2', '5', '2.5', '0', '4']], ['10', '36', '3.6', '0', '9']),
          grp('receiving', REC, [[P.aw, '3', '54', '18.0', '0', '31', '5'], [P.aw2, '4', '38', '9.5', '0', '14', '6']], ['7', '92', '13.1', '0', '31', '11']), grp('fumbles', ['FUM', 'LOST', 'REC'], []), grp('defensive', DEF, [[P.ad, '5', '3', '0', '1', '0', '1', '0']]), grp('kicking', KICK, [[P.ak, '1/1', '100.0', '44', '0/0', '3']])] },
        { team: home, statistics: [grp('passing', PASS, [[P.hq, '14/19', '175', '9.2', '2', '0', '0-0', '137.4']]), grp('rushing', RUSH, [[P.hr, '9', '46', '5.1', '0', '14'], [P.hr2, '6', '15', '2.5', '0', '6']], ['15', '61', '4.1', '0', '14']),
          grp('receiving', REC, [[P.hw, '4', '88', '22.0', '1', '50', '5'], [P.hw2, '6', '61', '10.2', '1', '18', '8']], ['10', '149', '14.9', '2', '50', '13']), grp('defensive', DEF, [[P.hd, '6', '4', '1', '1', '1', '1', '0']]), grp('kicking', KICK, [[P.hk, '0/0', '0.0', '0', '2/2', '2']])] }
      ]
    },
    scoringPlays: [
      { id: 's1', type: { text: 'Passing Touchdown', abbreviation: 'TD' }, text: 'Jameson Wills 50 Yd pass from Jay Gough (Jake Bates Kick)', awayScore: 0, homeScore: 7, period: { number: 1 }, clock: { displayValue: '9:14' }, team: home },
      { id: 's2', type: { text: 'Field Goal Good', abbreviation: 'FG' }, text: 'Joe Slye 44 Yd Field Goal', awayScore: 3, homeScore: 7, period: { number: 1 }, clock: { displayValue: '2:05' }, team: away },
      { id: 's3', type: { text: 'Passing Touchdown', abbreviation: 'TD' }, text: 'Amon Brown 12 Yd pass from Jay Gough (Jake Bates Kick)', awayScore: 3, homeScore: 14, period: { number: 2 }, clock: { displayValue: '6:31' }, team: home }
    ]
  };
}
module.exports = { summary, GAME: { away: { id: '1' }, home: { id: 2 } } };
