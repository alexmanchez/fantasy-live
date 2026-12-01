// Empirical: of the real feed items captured on a Sunday night (old build: play = last play at detection time),
// how many had play text that is about the player (the new rule: matched plays only)?  Run: node feed-match-rate.node.js
const fs = require('fs'), path = require('path');
const D = path.resolve(__dirname, '../../../fixtures/live/');
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// same logic as main.js playMatches (n = "F. Last" is enough for the last-name test)
function matches(x, text) {
  const has = w => !!w && new RegExp('\\b' + reEsc(String(w)) + '\\b', 'i').test(text);
  if (x.pos === 'D/ST') return [x.n.replace(/\s*D\/ST$/i, '').trim(), x.ab].some(has) && /sack|intercept|fumble|safety|block|punt|kick|return|touchdown|turnover|recover/i.test(text);
  const last = x.n.replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, '').trim().split(/\s+/).pop();
  return last.length > 1 && has(last);
}
const seen = new Map();
for (const f of fs.readdirSync(D).filter(f => f.endsWith('.json')).sort()) {
  const s = JSON.parse(fs.readFileSync(path.join(D, f)));
  for (const x of s.feed || []) seen.set(x.t + ':' + x.id, x);
}
const all = [...seen.values()];
const rows = (name, f) => {
  const a = all.filter(f), m = a.filter(x => x.play && matches(x, x.play));
  console.log(name.padEnd(34), 'items', String(a.length).padStart(4), ' play is about the player', String(m.length).padStart(4), (a.length ? Math.round(100 * m.length / a.length) : 0) + '%', ' with TD text', m.filter(x => /touchdown/i.test(x.play)).length);
};
rows('all changes', () => true);
rows('d >= 0.5', x => x.d >= 0.5);
rows('d >= 4 (big play)', x => x.d >= 4);
rows('d >= 5.5 non-K (TD-sized)', x => x.d >= 5.5 && x.pos !== 'K');
rows('mine+opp, d >= 0.5', x => (x.mine || x.opp) && x.d >= 0.5);
console.log('distinct feed items seen over snapshots:', all.length);
console.log('TD-sized items:');
for (const x of all.filter(x => x.d >= 5.5 && x.pos !== 'K')) console.log(' ', x.pos, 'd=' + x.d.toFixed(1), 'matched=' + !!(x.play && matches(x, x.play)), '|', (x.play || '').slice(0, 100));
