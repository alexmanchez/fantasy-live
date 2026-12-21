/* GameCast play reading: what kind of play a play-by-play row is, and the yard-line / direction helpers.
   Pure (no DOM), so node can test it: test/gcplay.test.js. gcengine.js draws from these. */

// A replay-reversed play is its final ruling: the text after the last "reversed"/"overturned" sentence (when there is one).
export function finalText(t) {
  t = String(t || '');
  const rv = [...t.matchAll(/\b(?:reversed|overturned)\b[^.]*\.\s*/gi)].pop();
  return rv && t.slice(rv.index + rv[0].length).trim().length > 3 ? t.slice(rv.index + rv[0].length) : t;
}
// The play itself: the final ruling up to "TOUCHDOWN", so the extra-point or two-point sentence that follows a touchdown is not part of it.
export function playHead(t) {
  t = finalText(t);
  const i = t.search(/\btouchdown\b/i);
  return i > 0 ? t.slice(0, i) : t;
}
// 'pass' | 'rush' | 'sack' | 'inc' | 'int' | 'pen' | 'kick' | 'punt' | 'fg' | 'move' | 'none'. pl: { t: text, ty: ESPN play type }.
// 'none' (nothing to animate) only when the play itself is an extra point, a two-point try, a kneel-down or a spike.
export function kind(pl) {
  if (pl._k) return pl._k;
  const T = pl.ty || '', t = playHead(pl.t), ty = T + ' ' + t; let k;
  const tdType = /touchdown/i.test(T);
  // the type field wins: a penalty or "no play" is never a completed pass or run, whatever its text says. Without a type (Kalshi's
  // live last play) a "- No Play." anywhere in the text means the same: the pass or run before it was wiped out.
  // (the "no play" test reads the whole final ruling: "TOUCHDOWN NULLIFIED by Penalty ... - No Play" would lose it to playHead's cut)
  if (/penalty|no play/i.test(T) || /\bno play\b/i.test(finalText(pl.t))) k = 'pen';
  // nothing happened on the field: end of a period or game, a timeout, the two-minute warning, an injury note (also untyped, from Kalshi)
  else if (/^(end (of )?(period|quarter|half|game)|timeout|two-minute)/i.test(T.trim()) || /^\s*(end (of )?(the )?(\w+ )?(quarter|period|half|game)\b|timeout\b|two[- ]minute warning|injury update\b)/i.test(t)) k = 'none';
  else if (/kickoff/i.test(T) || /\bkicks\b.*\byards?\b|\bkicks off\b/i.test(t)) k = 'kick';
  else if (/punt/i.test(T) || /\bpunts\b/i.test(t)) k = 'punt';
  else if (/field goal/i.test(ty)) k = 'fg';
  else if (!tdType && /extra point|two[- ]point|\b2pt\b|coin toss|official timeout/i.test(ty)) k = 'none';
  else if (/\bkneels?\b|\bkneel[- ]?down\b|\bspike[sd]?\b/i.test(t)) k = 'none';
  else if (/sack/i.test(ty)) k = 'sack';
  else if (/incomplet/i.test(ty)) k = 'inc';
  else if (/intercept/i.test(ty)) k = 'int';
  else if (/pass|reception/i.test(ty)) k = 'pass';
  else if (/^\s*penalty/i.test(t)) k = 'pen';
  else if (/rush|scramble|up the middle|tackle|\bend\b|guard|run|fumble/i.test(ty)) k = 'rush';
  else k = 'move';
  return (pl._k = k);
}
// Field frame (x = yards from the away goal line) <-> offense frame (the offense always drives toward 100). dir: 1 = away team has the ball, -1 = home.
export const toOff = (x, dir) => (dir > 0 ? x : 100 - x);
// ESPN's play text names six teams with NFL codes the scoreboard does not use (GC-05): text code -> scoreboard code.
export const TEXT_AB = { BLT: 'BAL', CLV: 'CLE', HST: 'HOU', ARZ: 'ARI', LA: 'LAR', WAS: 'WSH', JAC: 'JAX' };
// "MIA 32" -> yards from the away goal line; "end zone" is 3 yards deep; null for a team that is not in this game.
export function yardLine(ab, n, awayAb, homeAb) {
  n = /end/i.test(String(n)) ? -3 : Number(n);
  if (ab !== awayAb && ab !== homeAb && Object.hasOwn(TEXT_AB, ab)) ab = TEXT_AB[ab];
  const x = ab === awayAb ? n : ab === homeAb ? 100 - n : null;
  return x == null || isNaN(x) ? null : x;
}
// What an over game is called: ESPN sends a postponed or cancelled game as state 'post' (GC-09)
export const endWord = g => /POSTPONED/.test((g && g.stName) || '') ? 'Postponed' : /CANCELED/.test((g && g.stName) || '') ? 'Canceled' : 'Final';
// Possession from the drive when the scoreboard has none (ESPN sends possession: null right after a kickoff, GC-07): the drive is live, has
// no result yet, its last play ended at the ball's spot `pos` and did not hand the ball over (a punt, a turnover, a kick at the posts, any
// 4th-down play). Otherwise possession stays unknown: false.
export function driveHasBall(D, pos) {
  const lp = D && D.live && !D.result && D.plays && D.plays.length ? D.plays[D.plays.length - 1] : null;
  if (!lp || typeof lp.e !== 'number' || typeof pos !== 'number' || Math.abs(lp.e - pos) > 1 || /^4th/i.test(lp.dd || '')) return false;
  if (/punt|intercept|fumble|blocked|missed|field goal|safety|touchdown/i.test(lp.ty || '')) return false;
  return !['punt', 'int', 'fg', 'none'].includes(kind(lp));
}
// Which play of a drive is new since the last look: its index, or -1. prev: { n, last, spot } from the previous call (null on the first).
// Counts plays first, so an edited text of the previous play ("** Injury Update") or two identical plays in a row still give the new one.
export const playKey = p => p.s + '|' + p.e + '|' + p.t;
export function newPlay(plays, prev) {
  const n = plays.length; if (!n || !prev || prev.last == null) return -1;
  if (n > prev.n) return n - 1;
  if (n < prev.n || playKey(plays[n - 1]) === prev.last) return -1;
  // same count (the list is capped): the previous last play must now sit earlier in the list, by full key or by its spots alone
  for (let i = n - 2; i >= 0; i--) if (playKey(plays[i]) === prev.last || plays[i].s + '|' + plays[i].e === prev.spot) return n - 1;
  return -1;
}

// End zone name layout (Sky Cam). glyphs: per letter { adv, l, r } = advance and the left / right edge of its ink from a
// left-aligned origin, in yards at scale 1. A long name is condensed to fit `span`; a short one is widened (at most 1.5x) and
// then letter-spaced (at most EZ_GAP yards between letters), as painted end zones are, so it may stay shorter than the span.
// Returns the horizontal scale, the ink width `w` and the centre of each letter's advance box in yards from the middle of
// the name: the ink runs from -w/2 to +w/2.
export const EZ_SPAN = 44, EZ_GAP = 2.4;
export function ezLayout(glyphs, span, maxGap) {
  const n = glyphs.length; if (!n) return { sx: 1, w: 0, at: [] };
  const sum = glyphs.reduce((a, g) => a + g.adv, 0), lsb = glyphs[0].l, rsb = glyphs[n - 1].adv - glyphs[n - 1].r;
  const nat = Math.max(.01, sum - lsb - rsb), sx = Math.min(1.5, span / nat), gap = n > 1 ? Math.min(maxGap == null ? Infinity : maxGap, (span - nat * sx) / (n - 1)) : 0;
  const w = nat * sx + gap * (n - 1); let pen = -w / 2 - lsb * sx; const at = [];
  for (const g of glyphs) { at.push(pen + g.adv * sx / 2); pen += g.adv * sx + gap; }
  return { sx, w, at };
}
