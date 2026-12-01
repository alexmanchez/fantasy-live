// Loads pure helper functions out of the preview main.js (it needs electron, so we slice the source).
const fs = require('fs');
const src = fs.readFileSync('C:/Users/user/FantasyLive-preview/main.js', 'utf8');
const grab = (startRe, endRe) => { const a = src.search(startRe); const rest = src.slice(a); const b = rest.search(endRe); return rest.slice(0, b); };
const code = [
  grab(/const KAL = /, /\n/),
  grab(/const kc = /, /\n/),
  grab(/const num = /, /\n/),
  grab(/function kalshiFor/, /\n\/\/ ---------- Kalshi spread/),
  grab(/const kmid = /, /async function linesForGame/),
  grab(/const PROP_SERIES = /, /\n/),
  grab(/const norm = /, /\n/),
  grab(/function pickProps/, /\n\/\/ ---------- Polymarket player props/),
].join('\n');
module.exports = new Function(code + '\nreturn { kalshiFor, kmid, ladderMedian, linesFromEvents, pickProps, norm, kc };')();
