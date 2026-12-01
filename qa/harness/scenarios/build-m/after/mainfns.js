// Same helper surface as sharp/mainfns.js, but backed by the current mktprice.js instead of slicing the old main.js.
const M = require('C:/Users/user/FantasyLive/mktprice.js');
module.exports = { kalshiFor: M.kalshiFor, kmid: M.kmid, ladderMedian: M.ladderMedian, linesFromEvents: M.linesFromEvents, pickProps: M.pickProps, norm: M.norm, kc: M.kc };
