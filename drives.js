'use strict';
/* ESPN's drive list (game summary `drives`) -> the app's drives: every play's start and end spot in ONE frame, the field frame
   (x = yards from the away goal line, 0..100), so the GameCast and the game card can draw it. Pure, tested by test/drives.test.js.

   ESPN gives each spot as `yardsToEndzone`, but not always from the side of the drive's team (GC-01):
   - `end` is measured from the team that has the ball AFTER the play: on a punt, a turnover on downs, an interception or a lost fumble
     (and their returns) that is the other team;
   - `start` is measured from the offense, except on a punt (from the receiving team) and a kickoff (from the kicking team: a kickoff
     opens the receiving team's drive).
   So each spot is read in the frame that ESPN's own label puts it in ("4th & 9 at BAL 40", the next play's start), and only without a
   label by the rules above. */

// "4th & 9 at BAL 40", "BAL 40", "2nd & 3 at 50" -> x in the field frame; null when there is no label or it names another team
function labelX(txt, g) {
  const m = /(?:^|\bat\s+)(?:([A-Z]{2,3})\s+)?(\d{1,2})\s*$/.exec(String(txt || '').trim());
  if (!m) return null;
  const n = Number(m[2]);
  if (!m[1]) return n === 50 ? 50 : null;
  return m[1] === g.away.ab ? n : m[1] === g.home.ab ? 100 - n : null;
}
// of the two readings of one yardsToEndzone (from the drive team's side or the other team's), the one the label names
const pick = (a, b, x) => x == null ? null : Math.abs(a - x) <= 1 ? a : Math.abs(b - x) <= 1 ? b : null;

const KICKOFF = /kickoff/i;
const PUNT = /punt/i;
// the play hands the ball to the other team (by its type): punts and their returns, interceptions, fumbles lost, blocked or missed kicks
const TURNOVER_TYPE = /punt|intercept|fumble recovery \(opponent\)|fumble return|blocked|missed/i;
// ... or (last play of a drive) by the drive's result
const TURNOVER_RESULT = /punt|downs|intercept|fumble|blocked|missed/i;
const SKIP = /timeout|end (of )?(quarter|period|half|game)|two-minute/i;

function conv(dr, g) {
  const tid = String(dr.team && dr.team.id), away = tid === String(g.away.id);
  const own = y => (away ? 100 - y : y), other = y => (away ? y : 100 - y);
  const result = dr.displayResult || '';
  const raw = (dr.plays || []).filter(pl => pl.start && pl.end && pl.start.yardsToEndzone != null && !SKIP.test(((pl.type && pl.type.text) || '') + ' ' + (pl.text || '')));
  const plays = raw.map((pl, i) => {
    const ty = (pl.type && pl.type.text) || '', t = (pl.text || '').trim(), dd = pl.start.downDistanceText || '';
    const kick = KICKOFF.test(ty) || (!ty && /\bkicks\b.*\bfrom\b/i.test(t)), punt = !kick && (PUNT.test(ty) || (!ty && /\bpunts\b/i.test(t)));
    const y0 = pl.start.yardsToEndzone, y1 = pl.end.yardsToEndzone;
    // start: its own label, else the rule
    let s = pick(own(y0), other(y0), labelX(dd, g) ?? labelX(pl.start.possessionText, g));
    if (s == null) s = kick || punt ? other(y0) : own(y0);
    let e = null;
    if (y1 != null) {
      const next = raw[i + 1], a = own(y1), b = other(y1);
      // end: its own label, else where the next play of this drive starts, else the rule
      e = pick(a, b, labelX(pl.end.downDistanceText, g) ?? labelX(pl.end.possessionText, g) ?? (next ? labelX(next.start.downDistanceText, g) : null));
      if (e == null) {
        const last = i === raw.length - 1, sy = Number(pl.statYardage) || 0, dir = away ? 1 : -1;
        if (kick) e = a;                                                       // the receiving team's drive: it has the ball after
        else if (TURNOVER_TYPE.test(ty) || (!ty && /\bpunts\b|\bintercepted\b/i.test(t)) || (last && TURNOVER_RESULT.test(result))) e = b;
        // a live drive's 4th-down play before ESPN names the result: the other reading is the one that fits the play's yardage
        else if (last && /^4th/i.test(dd) && Math.abs((a - s) * dir - sy) > 1 && Math.abs((b - s) * dir - sy) <= 1) e = b;
        else e = a;
      }
    }
    return { s, e, y: pl.statYardage || 0, t, ty, dd, sc: !!pl.scoringPlay };
  });
  const st = dr.start || {};
  // a drive that opens with a kickoff starts where the return ended, not at the kicking team's 35 (ESPN's own text reads "TB 0": GC-11)
  const k0 = plays.length && plays[0].e != null && (KICKOFF.test(plays[0].ty) || (!plays[0].ty && /\bkicks\b.*\bfrom\b/i.test(plays[0].t))) ? plays[0].e : null;
  const startText = k0 != null ? (k0 === 50 ? '50' : k0 < 50 ? `${g.away.ab} ${k0}` : `${g.home.ab} ${100 - k0}`) : st.text || '';
  return { id: dr.id, team: tid, ab: (dr.team && dr.team.abbreviation) || '', logo: dr.team && dr.team.logos && dr.team.logos[0] && dr.team.logos[0].href, away, desc: dr.description || '', result, isScore: !!dr.isScore, q: st.period && st.period.number, startText, endText: (dr.end && dr.end.text) || '', start: k0 != null ? k0 : st.yardLine != null && plays.length ? plays[0].s : null, plays };
}

module.exports = { conv, labelX };
