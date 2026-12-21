/* What the league box accepts (CO-04): the league number, or an ESPN league web address pasted whole, from which the leagueId and,
   when present, the seasonId are taken. Pure (no DOM), tested by test/leagueid.test.js. */

// The NFL season in progress or last played: June to December this year, else last year (main.js autoSeason).
export const nflSeason = (d = new Date()) => (d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1);

// -> { leagueId, season? } or { err } (a plain sentence for the hint line).
export function parseLeague(text, now = new Date()) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return { err: 'Paste your ESPN league link or type the league ID.' };
  if (/^\d+$/.test(t)) return okId(Number(t)) ? { leagueId: Number(t) } : { err: 'That league ID is not valid.' };
  // AL-05: a link to an ESPN league of another sport (December is basketball and hockey season) is named as such, not taken as football
  const sp = /espn\.com\/(?:fantasy\/)?(basketball|baseball|hockey|womens-basketball)\b/i.exec(t);
  if (sp) return { err: `This is an ESPN ${sp[1].toLowerCase().replace('womens-', "women's ")} league. Fantasy Live follows football leagues: open your football league and copy its address.` };
  // a link: the leagueId= (and seasonId=) query values, wherever they sit in what was pasted
  const id = /[?&#]leagueId=(\d+)/i.exec(t), sn = /[?&#]seasonId=(\d{4})\b/i.exec(t);
  if (!id) return { err: /espn\.com/i.test(t) ? 'This ESPN link has no league in it. Open your league on ESPN and copy that page\'s address.' : 'Paste your ESPN league link or type the league ID (digits only).' };
  const leagueId = Number(id[1]);
  if (!okId(leagueId)) return { err: 'That league ID is not valid.' };
  const season = sn ? Number(sn[1]) : null;
  return season && season >= 2018 && season <= nflSeason(now) ? { leagueId, season } : { leagueId };
}
const okId = n => Number.isSafeInteger(n) && n > 0 && n < 1e12;
