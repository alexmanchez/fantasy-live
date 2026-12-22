/* Free agents tab (view #vFA, tab button #nFA): the players available in the league this week, each with one projection and what it
   is based on, plus every D/ST with the D/ST model's breakdown. The rows come from snap.fa (freeagents.js / dstproj.js in the main process). */

import { DIS_TIP, disNum } from './dis.js';
import { playerWxH } from './wx.js';
import { xpChip, xpCell, xpExp, xpLine, xpTip } from './xp.js';
import { colsWithData, ownTxt } from './boards.js';
import { setH, $, esc, f1, RB, PR, SEG, pct, clockQ } from './core.js';
import { S, view, faSel, setFaSel, setSelPlayer, setView } from './state.js';
import { termH } from './pop.js';
import { chanceH, ageH } from './markets.js';

const POSN = ['QB', 'RB', 'WR', 'TE', 'K', 'D/ST'], CUT = 60;
const st = { pos: 'ALL', q: '', sort: null, avail: true, all: false, played: false, mh: false, bl: false, sel: null };   // sel: the row shown in the wide-screen rail   // mh: only players the market has flagged above ESPN

// source of a row's headline number: [badge, colour class, short name, what it is]. The badge is a short word in a pill (C7: no letter
// codes, so no legend row and no clash with the injury letters), plain text with a title; the one focusable explanation is "What these mean".
const SRC = {
  market: ['Mkt', 'cmk', 'market', 'Built from Kalshi player-prop prices, scored with your league settings. Stats Kalshi does not price use ESPN.'],
  partial: ['ESPN+', '', 'ESPN + part priced', 'Mostly ESPN\'s projection: Kalshi only prices a small part for this player (usually touchdowns), so yards and catches are ESPN\'s.'],
  model: ['Model', 'cmk', 'D/ST model', 'Fantasy Live model, not a market price: the opponent\'s score comes from Kalshi, sacks and takeaways from ESPN, scored with your league settings.'],
  espn: ['ESPN', '', 'ESPN', 'ESPN\'s projection. No usable betting-market prices for this player right now.'],
  live: ['Live', '', 'live estimate', 'Fantasy Live\'s estimate, not ESPN\'s number: points so far plus ESPN\'s projection for the share of the game left.'],
  dstlive: ['Model', 'cmk', 'live D/ST model', 'Fantasy Live\'s live D/ST model, not ESPN\'s number and not a market price: the points banked so far, the points-allowed tier expected from the score now and the time left, plus ESPN\'s projected sacks and takeaways for the time left.'],
  final: ['Final', '', 'final', 'This game is over: the points actually scored.'],
  bye: ['–', '', 'bye', 'No game this week.'],
};
const LEGEND = ['market', 'partial', 'model', 'espn', 'live', 'final'];
const srcOf = x => (x.src === 'model' && x.model && x.model.live ? SRC.dstlive : SRC[x.src]) || SRC.espn;
const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
const INJ = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'O', INJURY_RESERVE: 'IR', SUSPENSION: 'SUSP' };
const band = x => x.mkt || x.model || null;
const START = 0.5;   // a gain over my weakest starter above this counts as "would start"

// The Free agents tab or a free agent's page is on screen: the main process keeps free-agent markets fresh only while it hears this
// (IPC faview: when the tab or page comes up and once a minute while it stays up; see preload.js).
let pinged = 0;
export function faSeen(force) {
  const now = Date.now();
  if (!force && now - pinged < 60000) return;
  pinged = now;
  try { const r = window.fl.faview && window.fl.faview(); if (r && r.catch) r.catch(() => {}); } catch {}
}

function when(x) {
  if (x.state === 'BYE') return 'bye week';
  if (x.state === 'FINAL') return `${esc(x.vs)} · final`;
  if (x.state === 'LIVE') return `${esc(x.vs)} · <span class="tlive">live</span>${x.clock ? ' ' + esc(clockQ(x.clock)) : ''}`;
  return `${esc(x.vs)} · ${esc(x.kick)}`;
}
function tags(x) {
  const t = [];
  if (x.inj) t.push(`<span class="mtag thin" title="${esc(String(x.inj).replace(/_/g, ' ').toLowerCase())}">${esc(INJ[x.inj] || x.inj)}</span>`);
  if (x.status === 'W') t.push(`<span class="mtag" title="On waivers${x.waiverAt ? ' until ' + esc(new Date(x.waiverAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })) : ''}: a claim is needed to add this player">Waivers</span>`);
  if (x.status === 'T') t.push(`<span class="mtag${x.mine ? ' fa-mine' : ''}" title="Already on a roster in this league">${x.mine ? 'Yours' : esc(x.owner)}</span>`);
  if (x.ep && x.ep.flag) t.push(xpChip(x.ep, S.ep && S.ep.thru));
  return t.join('');
}
// the headline number with a one-letter source badge
function projCell(x) {
  const [bd, cls, name, tip] = srcOf(x), thin = x.mkt && x.mkt.quality === 'thin';
  const lab = x.src === 'partial' && x.mkt && x.mkt.tdOnly ? 'ESPN + touchdown price' : name;
  return `${thin ? '<span class="fa-thin" title="Few or wide market prices behind this projection">thin</span>' : ''}<span class="fa-num ${cls}">${x.best == null ? '–' : f1(x.best)}</span><span class="fa-src ${cls}" title="${esc(lab + ': ' + tip)}">${esc(bd)}</span>${playerWxH({ wx: x.wx, pos: x.pos, proj: x.espn })}`;
}
// the likely range on one shared scale, so rows can be compared by eye; the numbers are in the tooltip
function rangeCell(x, max) {
  const b = band(x);
  if (!b || b.p10 == null || b.p90 == null) return '';
  const pc = v => (Math.max(0, Math.min(1, v / max)) * 100).toFixed(1) + '%';
  return `<div class="fa-bar" title="Likely range (10th to 90th percentile): ${f1(b.p10)} to ${f1(b.p90)}"><i style="left:${pc(b.p10)};width:${pc(Math.max(0, b.p90 - b.p10))}"></i><b style="left:${pc(b.mean)}"></b></div>`;
}
// "vs my starter" as words (also used on the player page): { d, cls, who, tip }
export function upWords(up, long) {
  if (!up) return null;
  const cls = up.d > 0.05 ? 'up' : up.d < -0.05 ? 'dn' : 'mut', over = up.d > 0.05 ? 'over' : 'vs';
  const who = up.empty ? (long ? `fills your empty ${esc(up.slot)} slot` : `fills empty ${esc(up.slot)}`) : `${over} ${long ? `your ${up.bench ? 'bench ' : esc(up.slot) + ' '}` : ''}${esc(up.n)}${up.bye ? ' (bye)' : up.bench && !long ? ' (bench)' : ''}`;
  const basis = up.espn ? ' Compared on ESPN\'s projection for both players, because only one of them has a market number.' : up.mixed ? ' The two numbers are not the same kind (one is a market number, the other ESPN\'s).' : '';
  const tip = (up.empty ? `Your ${up.slot} slot is empty, which counts as 0.` : up.bye ? `${up.n} (${up.slot}) is on bye, which counts as 0.` : up.bench ? `${up.n} is on your bench but belongs in your best lineup (at ${up.slot}); he projects ${f1(up.val)}.` : `${up.n}, your ${up.slot}, projects ${f1(up.val)}.`)
    + ' Compared with the weakest player of your best lineup this player would push out: your starters and bench players who have not kicked off.' + basis;
  const same = !up.empty && !up.bye && Math.abs(up.d) < 0.05;   // C7: "same as Chiefs D/ST", not "0.0 vs Chiefs D/ST"
  return { d: same ? '' : sgn(up.d), cls, who: same ? `same as ${long ? `your ${esc(up.slot)} ` : ''}${esc(up.n)}` : who, tip, tag: up.espn ? '<span class="fa-src" title="Both sides on ESPN\'s projection">ESPN</span>' : '' };
}
function upCell(x) {
  const u = upWords(x.up);
  return u ? `<span title="${esc(u.tip)}"><b class="${u.cls}">${u.d}</b> <span class="mut">${u.who}</span>${u.tag}</span>` : '<span class="dim">–</span>';
}

// The D/ST model laid out for the player page: how the number adds up next to ESPN's, and the Kalshi prices behind it.
export function dstModelH(p) {
  const m = p.model;
  if (!m) return `<div class="card mut">${p.g.state === 'PRE' ? `Kalshi has no team-total or spread/total prices for this game yet, so ${esc(p.n)} shows ESPN's projection. The model fills in on its own once they open.` : p.liveModel ? `In progress: <b style="color:var(--tx)">${f1(p.liveModel.mean)}</b> from the live D/ST model (model output, not ESPN's number). ${f1(p.liveModel.banked)} banked from sacks, takeaways and scores, ${sgn(p.liveModel.pa + p.liveModel.ya)} expected from the final points-allowed tier (opponent on ${esc(p.liveModel.oppNow ?? '–')}, expected to finish near ${f1(p.liveModel.oppPts)}${p.liveModel.oppSrc === 'market' ? ', from the Kalshi spread and total' : ', from ESPN\'s projection and the time left'}), ${sgn(p.liveModel.toCome)} from ESPN's projected sacks and takeaways for the time left. Likely range ${f1(p.liveModel.p10)} to ${f1(p.liveModel.p90)}.` : 'The pre-game D/ST model only runs before kickoff.'}</div>`;
  const src = x => (x.src === 'market' ? '<span class="cmk">Kalshi</span>' : '<span class="mut">ESPN</span>');
  const what = x => (x.key === 'pa' ? `${esc(m.opp)} expected to score ${f1(x.n)}${x.espnN != null ? ` <span class="dim">(ESPN: ${f1(x.espnN)})</span>` : ''}` : x.key === 'other' ? 'yards-allowed tier, safeties, blocked kicks' : x.key === 'td' ? `${x.n.toFixed(2)} expected${x.src === 'market' && x.espnN != null ? ` <span class="dim">(ESPN: ${x.espnN.toFixed(2)})</span>` : ''}` : `${f1(x.n)} expected`);
  const dl = x => { const d = x.pts - x.espn; return Math.abs(d) < 0.05 ? '<span class="dim">–</span>' : `<span class="${d > 0 ? 'up' : 'dn'}">${sgn(d)}</span>`; };
  // TB-15: the Total row shows ESPN's own total (the hero's number); ESPN's parts are rebuilt from its projected stats with the league's
  // scoring and can add up to a little more or less, which the note under the table says
  const parts0 = m.parts.reduce((a, x) => a + x.espn, 0), tot = Number.isFinite(p.proj) ? p.proj : parts0, off = Math.abs(parts0 - tot) >= 0.05;
  const parts = `<div class="card"><div class="h"><span>How ${f1(m.mean)} adds up</span><span class="sm hsub">model output, not a market price · likely range ${f1(m.p10)} to ${f1(m.p90)}</span></div>
    <table class="fa-parts"><thead><tr class="mut sm"><th class="l">Part</th><th class="l">Expectation</th><th class="l">From</th><th class="r">Model pts</th><th class="r">ESPN pts</th><th class="r">Difference</th></tr></thead><tbody>
    ${m.parts.map(x => `<tr><td><b>${esc(x.label)}</b></td><td class="mut">${what(x)}</td><td>${src(x)}</td><td class="r"><b>${sgn(x.pts)}</b></td><td class="r mut">${sgn(x.espn)}</td><td class="r">${dl(x)}</td></tr>`).join('')}
    <tr class="fa-tot"><td><b>Total</b></td><td></td><td></td><td class="r"><b class="cmk">${f1(m.mean)}</b></td><td class="r mut">${f1(tot)}</td><td class="r">${dl({ pts: m.mean, espn: tot })}</td></tr></tbody></table>
    ${off ? `<div class="sm mut" style="margin-top:8px">ESPN pts per part are rebuilt from ESPN's projected stats with your league's scoring and add up to ${f1(parts0)}; the Total row shows ESPN's own projection, ${f1(tot)}.</div>` : ''}
    <div class="sm mut" style="margin-top:8px">Only the rows marked Kalshi move with betting prices. Sacks, takeaways and yards allowed are ESPN's projected stats scored with your league settings, so they match ESPN by construction.</div></div>`;
  const tiers = m.tiers.filter(t => t.p >= 0.005 || (t.espn || 0) >= 0.005);
  const tierC = `<div class="card"><div class="h"><span>Points allowed: chance ${esc(m.opp)} scores…</span><span class="sm hsub">${m.ladder ? 'from Kalshi team-total prices' : 'from the Kalshi spread and total'}</span></div>
    <table class="fa-parts"><thead><tr class="mut sm"><th class="l">${esc(m.opp)} points</th><th class="r">Your league</th><th class="r">Kalshi chance</th><th class="r">ESPN chance</th></tr></thead><tbody>
    ${tiers.map(t => `<tr><td><b>${esc(t.label)}</b></td><td class="r ${t.pts > 0 ? 'up' : t.pts < 0 ? 'dn' : 'dim'}">${sgn(t.pts)}</td><td class="r"><b>${pct(t.p)}</b></td><td class="r mut">${pct(t.espn)}</td></tr>`).join('')}</tbody></table></div>`;
  // each Kalshi price says what it is (midpoint unless tagged; wide books flagged); where a price breaks the ladder's order the value the model used is shown too
  const lad = m.ladder && m.ladder.length ? `<div class="card"><div class="h"><span>${esc(m.opp)} team total: Kalshi over/under prices</span><span class="sm hsub">chance ${esc(m.opp)} scores more than each line ${ageH(m.asOf, S.t, 'lines')}</span></div>
    <div class="fa-tiers">${m.ladder.map(r => `<div class="fa-tier"><div class="sm mut">Over ${f1(r.x)}</div><b>${chanceH(r)}</b>${r.fit != null ? `<div class="sm mut" title="This price is out of order with its neighbours (a higher line cannot be more likely than a lower one), so the model uses the smoothed value">model uses ${pct(r.fit)}</div>` : ''}</div>`).join('')}</div>
    <div class="sm mut" style="margin-top:8px">These prices give the chance of every final score for ${esc(m.opp)}. Each score falls in one of your league's points-allowed tiers, which is where the table on the left comes from.</div></div>`
    : `<div class="card"><div class="h"><span>${esc(m.opp)} implied score</span><span class="sm hsub">${ageH(m.asOf, S.t, 'lines')}</span></div><div class="sm mut">Kalshi has no team-total prices for this game yet. The spread and total imply ${esc(m.opp)} scores about <b style="color:var(--tx)">${f1(m.implied ?? m.oppPts)}</b>; a typical NFL spread of scores around that number is used.</div></div>`;
  const tdq = m.td && m.td.p != null ? m.td : m.tdP != null ? { p: m.tdP, src: 'mid' } : null;
  const td = `<div class="card"><div class="h"><span>Defensive or special-teams touchdown</span></div><div class="sm">${tdq ? `Kalshi: <b>${chanceH(tdq)}</b> that either team scores one in this game. The model splits that between the two defenses in ESPN's proportion.` : '<span class="mut">Kalshi has no usable price for a D/ST touchdown in this game right now, so the touchdown part is ESPN\'s.</span>'}</div></div>`;
  return `${parts}<div class="two" style="margin-top:14px">${tierC}<div style="display:grid;gap:14px;align-content:start">${lad}${td}</div></div>`;
}

const SORTS = { best: x => x.best, up: x => (x.up ? x.up.d : null), avg: x => x.avg, own: x => x.own, espn: x => x.espn, dis: x => (x.dis ? x.dis.d : null), xp: x => xpExp(x.ep) };
const disCell = x => disNum(x.dis);
// TB-08: a player whose game has started cannot help this week (ESPN locks him), so he sits with the finished ones, not in "Bench depth"
const done = x => x.state === 'FINAL' || x.state === 'BYE' || x.state === 'LIVE';
export function renderFA() {
  const el = $('vFA');
  if (!el) return;
  if (view === 'fa') faSeen();
  const H = `<div class="pv-h"><h1>Free agents</h1><span class="mut">Who you could add this week, ranked by projected points in your league's scoring.</span></div>`;
  const d = S, fa = d && d.fa;
  if (!d) return setH(el, `${H}<div class="card empty">Starting up…</div>`);
  if (!fa) return setH(el, `${H}<div class="card empty">${d.auth === 'signedOut' || d.needLogin ? 'Sign in to ESPN to see who is available in your league.' : d.auth && d.auth !== 'ok' ? 'Can\'t show free agents yet. Fix the problem shown at the top of the page first.' : 'Loading your league…'}</div>`);
  const rows = Array.isArray(fa.rows) ? fa.rows : [], dsts = Array.isArray(fa.dst) ? fa.dst : [];
  if (!rows.length && !dsts.length) return setH(el, `${H}<div class="card empty">${fa.err ? `<b>The free-agent list could not be loaded.</b><div class="mut" style="margin-top:6px">${esc(fa.err)}. Trying again on its own.</div>` : 'Loading the free-agent list from ESPN…'}</div>`);

  // tabs only for the positions the league's lineup can hold (fa.pos; every position when the main process could not tell)
  const tabs = ['ALL', ...POSN.filter(p => !Array.isArray(fa.pos) || fa.pos.includes(p))];
  if (!tabs.includes(st.pos)) st.pos = 'ALL';
  const isDst = st.pos === 'D/ST', hasDst = tabs.includes('D/ST');
  let xs = isDst ? dsts.filter(x => !st.avail || x.status !== 'T') : st.pos === 'ALL' ? [...rows, ...(hasDst ? dsts.filter(x => x.status !== 'T') : [])] : rows.filter(x => x.pos === st.pos);
  xs = xs.filter(x => tabs.includes(x.pos));
  const nUp = xs.filter(x => x.dis && x.dis.flag === 'up').length;
  if (st.mh && !nUp) st.mh = false;   // the filter never leaves an empty table behind when the last flag goes
  if (st.mh) xs = xs.filter(x => x.dis && x.dis.flag === 'up');
  // buy low (xp.js): scoring under a real workload lately. Counted among players who are not on a roster and not out.
  const buy = x => !!x.ep && x.ep.flag === 'buy' && x.status !== 'T' && !x.out;
  const nBuy = xs.filter(buy).length;
  if (st.bl && !nBuy) st.bl = false;
  if (st.bl) xs = xs.filter(buy);
  const q = st.q.trim().toLowerCase();
  if (q) xs = xs.filter(x => `${x.full} ${x.pos} ${x.ab}`.toLowerCase().includes(q));
  // "vs my starter" only exists when a team is mine
  const mine = d.myId != null, hasUp = mine && xs.some(x => x.up);
  // Default order: grouped. Players who would start for me first, then bench depth, then those whose week is over. Across positions
  // raw points say little (a backup QB outscores a starting TE), so "Best adds" orders each group by the gain over my own starter;
  // a position tab orders it by projected points. Picking a column gives one flat list in that order (finished players still last).
  const grouped = !st.sort, sort = st.sort || (st.pos === 'ALL' && hasUp ? 'up' : 'best'), key = SORTS[sort] || SORTS.best;
  const ord = arr => arr.map((x, i) => [x, i]).sort((a, b) => { const va = key(a[0]), vb = key(b[0]); return (vb == null ? -1e9 : vb) - (va == null ? -1e9 : va) || (b[0].best || 0) - (a[0].best || 0) || a[1] - b[1]; }).map(a => a[0]);
  const open = xs.filter(x => !done(x)), over = ord(xs.filter(done));
  const start = grouped && hasUp ? ord(open.filter(x => x.up && x.up.d > START)) : [], rest = grouped && hasUp ? ord(open.filter(x => !(x.up && x.up.d > START))) : ord(open);
  const total = start.length + rest.length;
  let left = st.all || q ? Infinity : CUT;
  const take = arr => { const out = arr.slice(0, Math.max(0, left)); left -= out.length; return out; };
  const startV = take(start), restV = take(rest), hidden = total - startV.length - restV.length;
  // players whose game has started are folded away unless asked for; the Buy low filter lists them too (it is about the last weeks, not this game)
  const showOver = st.played || st.bl;
  const vis = [...startV, ...restV, ...(showOver ? over : [])];
  const max = Math.max(10, ...vis.map(x => Math.max(x.best || 0, band(x) && band(x).p90 != null ? band(x).p90 : 0))) * 1.05;
  // T8: a column is shown only when some row in view has a value in it; the note under the bar says which are hidden
  const inView = [...vis, ...(showOver ? [] : over)];
  const has = colsWithData(inView, { rg: x => { const b = band(x); return b && b.p10 != null && b.p90 != null ? 1 : null; }, up: x => (mine && x.up ? 1 : null), espn: x => x.espn, dis: x => (x.dis ? x.dis.d : null), xp: x => xpExp(x.ep), avg: x => x.avg, own: x => x.own });
  const HIDN = { rg: 'Range', up: 'Vs my starter', espn: 'ESPN', dis: 'Mkt vs ESPN', xp: 'Workload', avg: 'Avg', own: 'Rost' };
  const hidden0 = Object.keys(HIDN).filter(k => !has[k] && (k !== 'up' || mine));

  // TB-16: the default (grouped) order marks no column: only a column the user picked shows ▾, and pressing it again returns to the groups
  const th = (k, lab, tip, cls = '') => `<th class="r ${cls}"${st.sort === k ? ' aria-sort="descending"' : ''}><button class="fa-th${st.sort === k ? ' on' : ''}" data-fasort="${k}" title="${esc(tip)}"${PR(st.sort === k)}>${lab}${st.sort === k ? ' ▾' : ''}</button></th>`;
  const row = x => `<tr class="fa-r${x.status === 'T' ? ' taken' : ''}${done(x) ? ' over' : ''}${railOn && x.id === selRow ? ' on' : ''}" data-fa="${esc(x.id)}" ${RB} title="Open ${esc(x.full)}'s page: the math behind the projection, Kalshi prices and game log">
      <td class="fa-pc"><div class="fa-p">${x.head ? `<img src="${esc(x.head)}" alt="" loading="lazy">` : '<span class="fa-ph" aria-hidden="true"></span>'}<b class="ell">${esc(x.full)}</b>${tags(x)}<span class="fa-meta mut">${esc(x.pos)} · ${esc(x.ab)} · ${when(x)}</span></div></td>
      <td class="r fa-pj">${projCell(x)}</td>
      ${has.rg ? `<td class="fa-rg">${rangeCell(x, max)}</td>` : ''}
      ${has.up ? `<td class="r fa-up">${upCell(x)}</td>` : ''}
      ${has.espn ? `<td class="r mut fa-n">${x.espn == null ? '–' : f1(x.espn)}</td>` : ''}
      ${has.dis ? `<td class="r fa-n fa-dis">${disCell(x)}</td>` : ''}
      ${has.xp ? `<td class="r fa-n fa-xp">${xpCell(x.ep)}</td>` : ''}
      ${has.avg ? `<td class="r mut fa-n">${x.avg == null ? '–' : f1(x.avg)}</td>` : ''}
      ${has.own ? `<td class="r mut fa-n fa-own" title="Share of ESPN leagues where this player is rostered, and the change this week in percentage points">${esc(ownTxt(x.own, x.ownChg))}</td>` : ''}
      <td class="fa-fill"></td>
    </tr>`;
  const cols = 3 + ['rg', 'up', 'espn', 'dis', 'xp', 'avg', 'own'].filter(k => has[k]).length;
  // wide screens: the rail shows the row under the pointer or keyboard focus (the first row until then); a click still opens the page
  const railOn = true, all = [...vis, ...over], selRow = all.some(x => x.id === st.sel) ? st.sel : (vis[0] || over[0] || {}).id;
  const grp = (cls, label, n, extra = '') => `<tr class="fa-g ${cls}"><th colspan="${cols}" scope="rowgroup"><span>${label}</span> <span class="mut">${n}</span>${extra}</th></tr>`;
  const body = [];
  if (grouped && hasUp) {
    if (start.length) body.push(grp('go', 'Would start for you', start.length), ...startV.map(row));
    if (rest.length && restV.length) body.push(grp('', start.length ? 'Bench depth' : 'Bench depth: nobody available beats your starters', rest.length), ...restV.map(row));
  } else body.push(...restV.map(row));
  if (hidden > 0) body.push(`<tr class="fa-more"><td colspan="${cols}">Showing ${startV.length + restV.length} of ${total}. <button data-faall="1">Show all ${total}</button></td></tr>`);
  if (over.length) body.push(grp('', 'Game started, played or on bye', over.length, ` <button class="fa-tg" data-faplayed="1"${PR(showOver)}>${showOver ? 'Hide' : 'Show'}</button>`), ...(showOver ? over.map(row) : []));

  const seg = p => `<button class="seg${st.pos === p ? ' on' : ''}" data-fapos="${p}"${SEG(st.pos === p)}>${p === 'ALL' ? 'Best adds' : p}</button>`;
  const nMk = rows.filter(x => x.src === 'market').length, nMd = dsts.filter(x => x.src === 'model').length;
  const srcKeys = LEGEND.filter(k => hasDst || k !== 'model');
  const what = termH('What the source words mean', srcKeys.map(k => `${SRC[k][0]} = ${SRC[k][2]}. ${SRC[k][3]}`).join(' ') + ' None is a guarantee: the bar shows the likely range (10th to 90th percentile). Select a player for the full math.' + (hidden0.length ? ` Columns with no value for any player in view are left out (now: ${hidden0.map(k => HIDN[k]).join(', ')}).` : ''));
  const note = `${nMk ? `${nMk} priced by Kalshi` : 'No Kalshi props for available players yet'}${hasDst ? ` · ${nMd ? `${nMd} defense${nMd === 1 ? '' : 's'} modelled` : 'D/ST model waiting for Kalshi prices'}` : ''}${hidden0.length ? ` · <span class="dim">no data in view: ${esc(hidden0.map(k => HIDN[k]).join(', '))}</span>` : ''}${fa.err ? ` · <span class="dn">ESPN list not refreshing: ${esc(fa.err)}</span>` : ''}${Array.isArray(fa.unlisted) && fa.unlisted.length ? ` · <span class="dim">${esc(fa.unlisted.join(', '))} are not listed yet</span>` : ''} · ${what}`;
  const sel = all.find(x => x.id === selRow);
  const table = vis.length || over.length ? `<div class="card fa-card"><table class="fa-tbl${mine ? '' : ' noteam'}"><thead><tr><th class="l fa-pc">${isDst ? 'Defense' : 'Player'}</th>${th('best', 'Proj', 'Projected points this week in your league\'s scoring. The word says what the number is based on')}${has.rg ? '<th class="l fa-rg" title="Likely range, 10th to 90th percentile, on one scale for every row">Range</th>' : ''}${has.up ? th('up', 'Vs my starter', 'Projected gain over the weakest player of your best lineup this player would push out: your starters and bench players who have not kicked off (an empty lineup slot or a starter on bye counts as 0)') : ''}${has.espn ? th('espn', 'ESPN', 'ESPN\'s projection for this week') : ''}${has.dis ? th('dis', 'Mkt vs ESPN', DIS_TIP) : ''}${has.xp ? th('xp', 'Workload', 'Expected points a game from his recent targets, carries and pass attempts, and how far his scoring is above or below it. ' + xpTip(S.ep && S.ep.thru)) : ''}${has.avg ? th('avg', 'Avg', 'Average points per game this season, your league\'s scoring') : ''}${has.own ? th('own', 'Rost', 'Share of ESPN leagues where this player is on a roster, and the change this week in percentage points') : ''}<th class="l fa-fill" aria-hidden="true"></th></tr></thead><tbody>${body.join('')}</tbody></table></div>`
    : `<div class="card empty">${q ? 'No available player matches that search.' : 'Nobody available at this position.'}</div>`;
  setH(el, `${H}
    <div class="pfbar fa-bar0"><span class="segs">${tabs.map(seg).join('')}</span>${isDst ? `<button class="seg fa-av${st.avail ? ' on' : ''}" data-faavail="1"${PR(st.avail)} title="Show only defenses nobody has rostered">Available only</button>` : ''}${nUp || st.mh ? `<button class="seg fa-av${st.mh ? ' on' : ''}" data-famh="1"${PR(st.mh)} title="Show only players whose market-implied projection is flagged above ESPN's. ${esc(DIS_TIP)}">Market higher <span class="mut">${nUp}</span></button>` : ''}${nBuy || st.bl ? `<button class="seg fa-av${st.bl ? ' on' : ''}" data-fabl="1"${PR(st.bl)} title="Show only available players who scored well under their workload lately. ${esc(xpTip(S.ep && S.ep.thru))}">Buy low <span class="mut">${nBuy}</span></button>` : ''}<label class="vh" for="faQ">Search free agents</label><input id="faQ" type="search" placeholder="Search by name or team" value="${esc(st.q)}" autocomplete="off"><span class="sm mut fa-note">${note}</span></div>
    <div class="fa-wrap">${table}${sel ? railH(sel, max) : ''}</div>`);
}

// The wide-screen rail (from 1700 CSS px, tabs.css): the selected row's numbers, from the row itself (no request), and the way to his page.
function railH(x, max) {
  const [bd, cls, name, tip] = srcOf(x), b = band(x), u = upWords(x.up, true), m = x.model;
  const pc = v => (Math.max(0, Math.min(1, v / max)) * 100).toFixed(1) + '%';
  const kv = (k, v) => `<div class="fr-kv"><span class="mut">${k}</span><span>${v}</span></div>`;
  return `<aside class="card fa-rail" aria-label="Selected player">
    <div class="fr-h"><div class="fr-n"><b>${esc(x.full)}</b>${tags(x)}</div><div class="sm mut">${esc(x.pos)} · ${esc(x.ab)} · ${when(x)}</div></div>
    <div class="fr-big"><span class="pts ${cls}">${x.best == null ? '–' : f1(x.best)}</span><span class="fa-src ${cls}">${esc(bd)}</span></div>
    <div class="sm mut fr-src">${esc(name)}: ${esc(tip)}</div>
    ${b && b.p10 != null && b.p90 != null ? `<div class="fr-bar"><div class="fa-bar"><i style="left:${pc(b.p10)};width:${pc(Math.max(0, b.p90 - b.p10))}"></i><b style="left:${pc(b.mean)}"></b></div><div class="sm"><span class="dim">likely range</span> <b>${f1(b.p10)}</b> <span class="dim">to</span> <b>${f1(b.p90)}</b>${x.mkt && x.mkt.quality === 'thin' ? ' <i class="mtag thin">thin market</i>' : ''}</div></div>` : ''}
    <div class="fr-kvs">
      ${x.espn != null ? kv('ESPN', `<b>${f1(x.espn)}</b>`) : ''}
      ${x.dis ? kv('Market − ESPN', disNum(x.dis)) : ''}
      ${u ? kv('Vs my starter', `<span title="${esc(u.tip)}">${u.d ? `<b class="${u.cls}">${u.d}</b> ` : ''}<span class="mut">${u.who}</span></span>`) : ''}
      ${x.ep ? kv('Workload', `<span class="fr-xp">${xpLine(x.ep, S.ep && S.ep.thru)}</span>`) : ''}
      ${x.avg != null ? kv('Season avg', f1(x.avg)) : ''}
      ${x.own != null ? kv('Rostered', esc(ownTxt(x.own, x.ownChg))) : ''}
      ${m && m.opp ? kv('Opponent expected', `${esc(m.opp)} ${f1(m.oppPts)} <span class="dim">(${esc(m.src || 'model')})</span>`) : ''}
      ${m && m.tdP != null ? kv('D/ST touchdown', `${pct(m.tdP)} <span class="dim">either team, Kalshi</span>`) : ''}
      ${x.mkt && Array.isArray(x.mkt.cov) && x.mkt.cov.length ? kv('Priced by Kalshi', esc(x.mkt.cov.join(', '))) : ''}
    </div>
    ${u ? `<div class="sm mut fr-why">${esc(u.tip)}</div>` : ''}
    <button class="fr-open" data-fa="${esc(x.id)}">Open ${esc(x.full)}'s page →</button>
  </aside>`;
}
const safe = () => { try { renderFA(); } catch (e) { console.error('free agents: ' + ((e && e.message) || e)); } };

export function initFreeAgents() {
  const el = $('vFA');
  if (!el) return;
  el.addEventListener('click', e => {
    if (e.target.closest('.term')) return;
    const p = e.target.closest('[data-fapos]'); if (p) { st.pos = p.dataset.fapos; st.sort = null; st.all = false; return safe(); }
    const mh = e.target.closest('[data-famh]'); if (mh) { st.mh = !st.mh; st.all = false; return safe(); }
    const bl = e.target.closest('[data-fabl]'); if (bl) { st.bl = !st.bl; st.all = false; return safe(); }
    const s = e.target.closest('[data-fasort]'); if (s) { st.sort = st.sort === s.dataset.fasort ? null : s.dataset.fasort; return safe(); }
    if (e.target.closest('[data-faavail]')) { st.avail = !st.avail; return safe(); }
    if (e.target.closest('[data-faall]')) { st.all = true; return safe(); }
    if (e.target.closest('[data-faplayed]')) { if (st.bl) { st.bl = false; st.played = false; } else st.played = !st.played; return safe(); }
    const r = e.target.closest('[data-fa]'); if (r) { const id = Number(r.dataset.fa); setFaSel(id); window.fl.faopen(id); setSelPlayer(id); setView('players'); }
  });
  el.addEventListener('input', e => { if (e.target.id === 'faQ') { st.q = e.target.value; safe(); } });
  // the rail (wide screens only) follows the row under the pointer or keyboard focus
  const wide = () => !window.matchMedia || window.matchMedia('(min-width:1700px)').matches;
  const pick = e => { const r = e.target.closest && e.target.closest('tr[data-fa]'); if (!r || !wide()) return; const id = Number(r.dataset.fa); if (st.sel !== id) { st.sel = id; safe(); } };
  el.addEventListener('mouseover', pick);
  el.addEventListener('focusin', pick);
  // while the tab or a free agent's page stays up, tell the main process once a minute
  setInterval(() => { if (view === 'fa' || (view === 'players' && faSel != null)) faSeen(); }, 20000);
}
