/* Free agents tab (view #vFA, tab button #nFA): the players available in the league this week, each with one projection and what it
   is based on, plus every D/ST with the D/ST model's breakdown. The rows come from snap.fa (freeagents.js / dstproj.js in the main process). */

import { setH, $, esc, f1, RB, PR, ageWords } from './core.js';
import { S, view, setFaSel, setSelPlayer, setView } from './state.js';
import { termH } from './pop.js';

const POSN = ['ALL', 'QB', 'RB', 'WR', 'TE', 'K', 'D/ST'];
const st = { pos: 'ALL', q: '', sort: null, avail: true };

const SRC = {
  market: ['Market', 'cmk', 'Built from Kalshi player-prop prices, scored with your league settings. Stats Kalshi does not price use ESPN.'],
  partial: ['ESPN + TD price', 'mut', 'Mostly ESPN\'s projection: Kalshi only prices a small part for this player (usually touchdowns), so yards and catches are ESPN\'s.'],
  model: ['Model', 'cmk', 'Fantasy Live model, not a market price: the opponent\'s score comes from Kalshi, sacks and takeaways from ESPN, scored with your league settings.'],
  espn: ['ESPN', 'mut', 'ESPN\'s projection. No usable betting-market prices for this player right now.'],
  live: ['Live est.', 'mut', 'Fantasy Live\'s estimate, not ESPN\'s number: points so far plus ESPN\'s projection for the share of the game left.'],
  dstlive: ['Model', 'cmk', 'Fantasy Live\'s live D/ST model, not ESPN\'s number and not a market price: the points banked so far, the points-allowed tier expected from the score now and the time left, plus ESPN\'s projected sacks and takeaways for the time left.'],
  final: ['Final', 'mut', 'This game is over: the points actually scored.'],
  bye: ['Bye', 'mut', 'No game this week.'],
};
const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
const INJ = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'O', INJURY_RESERVE: 'IR', SUSPENSION: 'SUSP' };
const band = x => x.mkt || x.model || null;

function when(x) {
  if (x.state === 'BYE') return 'bye week';
  if (x.state === 'FINAL') return `${x.vs} · final`;
  if (x.state === 'LIVE') return `${x.vs} · <span class="tlive">live</span>`;
  return `${x.vs} · ${x.kick}`;
}
function tags(x) {
  const t = [];
  if (x.inj) t.push(`<span class="mtag thin" title="${esc(x.inj.replace(/_/g, ' ').toLowerCase())}">${esc(INJ[x.inj] || x.inj)}</span>`);
  if (x.status === 'W') t.push(`<span class="mtag" title="On waivers${x.waiverAt ? ' until ' + esc(new Date(x.waiverAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })) : ''}: a claim is needed to add this player">Waivers</span>`);
  if (x.status === 'T') t.push(`<span class="mtag${x.mine ? ' fa-mine' : ''}" title="Already on a roster in this league">${x.mine ? 'Yours' : esc(x.owner)}</span>`);
  return t.join('');
}
// the projection with its likely range on one shared scale, so rows can be compared by eye
function projCell(x, max) {
  const b = band(x), [lab0, cls, tip] = (x.src === 'model' && x.model && x.model.live ? SRC.dstlive : SRC[x.src]) || SRC.espn;
  const lab = x.src === 'partial' && x.mkt && !x.mkt.tdOnly ? 'ESPN + part priced' : lab0;
  const pc = v => (Math.max(0, Math.min(1, v / max)) * 100).toFixed(1) + '%';
  const bar = b ? `<div class="fa-bar" title="Likely range (10th to 90th percentile): ${f1(b.p10)} to ${f1(b.p90)}"><i style="left:${pc(b.p10)};width:${pc(Math.max(0, b.p90 - b.p10))}"></i><b style="left:${pc(b.mean)}"></b></div><div class="sm dim fa-rng">${f1(b.p10)} – ${f1(b.p90)}</div>`
    : `<div class="fa-bar none"></div><div class="sm dim fa-rng">&nbsp;</div>`;
  const thin = x.mkt && x.mkt.quality === 'thin' ? ` <span class="mtag thin" title="Few or wide market prices behind this projection">thin</span>` : '';
  return `<div class="fa-pj"><div class="fa-num"><span class="pts ${cls}">${x.best == null ? '–' : f1(x.best)}</span> ${termH(lab, tip, 'mtag')}${thin}</div>${bar}</div>`;
}
function upCell(x) {
  if (!x.up) return '<span class="dim">–</span>';
  const c = x.up.d > 0.05 ? 'up' : x.up.d < -0.05 ? 'dn' : 'mut';
  const who = x.up.empty ? `fills your empty ${esc(x.up.slot)} slot` : x.up.bye ? `vs ${esc(x.up.n)} <span class="dim">(${esc(x.up.slot)}, on bye)</span>` : `vs ${esc(x.up.n)} <span class="dim">(${esc(x.up.slot)} ${f1(x.up.val)})</span>`;
  return `<b class="${c}">${sgn(x.up.d)}</b><div class="sm mut">${who}</div>`;
}

// The D/ST model laid out for the player page: how the number adds up next to ESPN's, and the Kalshi prices behind it.
export function dstModelH(p) {
  const m = p.model;
  if (!m) return `<div class="card mut">${p.g.state === 'PRE' ? `Kalshi has no team-total or spread/total prices for this game yet, so ${esc(p.n)} shows ESPN's projection. The model fills in on its own once they open.` : p.liveModel ? `In progress: <b style="color:var(--tx)">${f1(p.liveModel.mean)}</b> from the live D/ST model (model output, not ESPN's number). ${f1(p.liveModel.banked)} banked from sacks, takeaways and scores, ${sgn(p.liveModel.pa + p.liveModel.ya)} expected from the final points-allowed tier (opponent on ${esc(p.liveModel.oppNow ?? '–')}, expected to finish near ${f1(p.liveModel.oppPts)}${p.liveModel.oppSrc === 'market' ? ', from the Kalshi spread and total' : ', from ESPN\'s projection and the time left'}), ${sgn(p.liveModel.toCome)} from ESPN's projected sacks and takeaways for the time left. Likely range ${f1(p.liveModel.p10)} to ${f1(p.liveModel.p90)}.` : 'The pre-game D/ST model only runs before kickoff.'}</div>`;
  const src = x => (x.src === 'market' ? '<span class="cmk">Kalshi</span>' : '<span class="mut">ESPN</span>');
  const what = x => (x.key === 'pa' ? `${esc(m.opp)} expected to score ${f1(x.n)}${x.espnN != null ? ` <span class="dim">(ESPN: ${f1(x.espnN)})</span>` : ''}` : x.key === 'other' ? 'yards-allowed tier, safeties, blocked kicks' : x.key === 'td' ? `${x.n.toFixed(2)} expected${x.src === 'market' && x.espnN != null ? ` <span class="dim">(ESPN: ${x.espnN.toFixed(2)})</span>` : ''}` : `${f1(x.n)} expected`);
  const dl = x => { const d = x.pts - x.espn; return Math.abs(d) < 0.05 ? '<span class="dim">–</span>' : `<span class="${d > 0 ? 'up' : 'dn'}">${sgn(d)}</span>`; };
  const tot = m.parts.reduce((a, x) => a + x.espn, 0);
  const parts = `<div class="card"><div class="h"><span>How ${f1(m.mean)} adds up</span><span class="sm hsub">model output, not a market price · likely range ${f1(m.p10)} to ${f1(m.p90)}</span></div>
    <table class="fa-parts"><thead><tr class="mut sm"><th class="l">Part</th><th class="l">Expectation</th><th class="l">From</th><th class="r">Model pts</th><th class="r">ESPN pts</th><th class="r">Difference</th></tr></thead><tbody>
    ${m.parts.map(x => `<tr><td><b>${esc(x.label)}</b></td><td class="mut">${what(x)}</td><td>${src(x)}</td><td class="r"><b>${sgn(x.pts)}</b></td><td class="r mut">${sgn(x.espn)}</td><td class="r">${dl(x)}</td></tr>`).join('')}
    <tr class="fa-tot"><td><b>Total</b></td><td></td><td></td><td class="r"><b class="cmk">${f1(m.mean)}</b></td><td class="r mut">${f1(tot)}</td><td class="r">${dl({ pts: m.mean, espn: tot })}</td></tr></tbody></table>
    <div class="sm mut" style="margin-top:8px">Only the rows marked Kalshi move with betting prices. Sacks, takeaways and yards allowed are ESPN's projected stats scored with your league settings, so they match ESPN by construction.</div></div>`;
  const tiers = m.tiers.filter(t => t.p >= 0.005 || (t.espn || 0) >= 0.005);
  const tierC = `<div class="card"><div class="h"><span>Points allowed: chance ${esc(m.opp)} scores…</span><span class="sm hsub">${m.ladder ? 'from Kalshi team-total prices' : 'from the Kalshi spread and total'}</span></div>
    <table class="fa-parts"><thead><tr class="mut sm"><th class="l">${esc(m.opp)} points</th><th class="r">Your league</th><th class="r">Kalshi chance</th><th class="r">ESPN chance</th></tr></thead><tbody>
    ${tiers.map(t => `<tr><td><b>${esc(t.label)}</b></td><td class="r ${t.pts > 0 ? 'up' : t.pts < 0 ? 'dn' : 'dim'}">${sgn(t.pts)}</td><td class="r"><b>${Math.round(t.p * 100)}%</b></td><td class="r mut">${t.espn == null ? '–' : Math.round(t.espn * 100) + '%'}</td></tr>`).join('')}</tbody></table></div>`;
  const lad = m.ladder && m.ladder.length ? `<div class="card"><div class="h"><span>${esc(m.opp)} team total: Kalshi over/under prices</span><span class="sm hsub">chance ${esc(m.opp)} scores more than each line</span></div>
    <div class="fa-tiers">${m.ladder.map(r => `<div class="fa-tier"><div class="sm mut">Over ${f1(r.x)}</div><b>${Math.round(r.p * 100)}%</b></div>`).join('')}</div>
    <div class="sm mut" style="margin-top:8px">These prices give the chance of every final score for ${esc(m.opp)}. Each score falls in one of your league's points-allowed tiers, which is where the table on the left comes from.</div></div>`
    : `<div class="card"><div class="h"><span>${esc(m.opp)} implied score</span></div><div class="sm mut">Kalshi has no team-total prices for this game yet. The spread and total imply ${esc(m.opp)} scores about <b style="color:var(--tx)">${f1(m.implied ?? m.oppPts)}</b>; a typical NFL spread of scores around that number is used.</div></div>`;
  const td = `<div class="card"><div class="h"><span>Defensive or special-teams touchdown</span></div><div class="sm">${m.tdP != null ? `Kalshi: <b>${Math.round(m.tdP * 100)}%</b> that either team scores one in this game. The model splits that between the two defenses in ESPN's proportion.` : '<span class="mut">Kalshi has no usable price for a D/ST touchdown in this game right now, so the touchdown part is ESPN\'s.</span>'}${m.asOf && S.t - m.asOf > 900000 ? ` <span class="mut">Kalshi prices read ${ageWords(S.t - m.asOf)} ago.</span>` : ''}</div></div>`;
  return `${parts}<div class="two" style="margin-top:14px">${tierC}<div style="display:grid;gap:14px;align-content:start">${lad}${td}</div></div>`;
}

const SORTS = { best: x => x.best, up: x => (x.up ? x.up.d : null), avg: x => x.avg, own: x => x.own, espn: x => x.espn };
export function renderFA() {
  const el = $('vFA');
  if (!el) return;
  const H = `<div class="pv-h"><h1>Free agents</h1><span class="mut">Who you could add this week, ranked by projected points in your league's scoring.</span></div>`;
  const d = S, fa = d && d.fa;
  if (!d) return setH(el, `${H}<div class="card empty">Starting up…</div>`);
  if (!fa) return setH(el, `${H}<div class="card empty">${d.auth === 'signedOut' || d.needLogin ? 'Sign in to ESPN to see who is available in your league.' : d.auth && d.auth !== 'ok' ? 'Can\'t show free agents yet. Fix the problem shown at the top of the page first.' : 'Loading your league…'}</div>`);
  if (!fa.rows.length && !fa.dst.length) return setH(el, `${H}<div class="card empty">${fa.err ? `<b>The free-agent list could not be loaded.</b><div class="mut" style="margin-top:6px">${esc(fa.err)}. Trying again on its own.</div>` : 'Loading the free-agent list from ESPN…'}</div>`);

  const isDst = st.pos === 'D/ST';
  let xs = isDst ? fa.dst.filter(x => !st.avail || x.status !== 'T') : st.pos === 'ALL' ? [...fa.rows, ...fa.dst.filter(x => x.status !== 'T')] : fa.rows.filter(x => x.pos === st.pos);
  const q = st.q.trim().toLowerCase();
  if (q) xs = xs.filter(x => `${x.full} ${x.pos} ${x.ab}`.toLowerCase().includes(q));
  const hasUp = xs.some(x => x.up);
  // across positions raw points say little (a backup QB outscores a starting TE), so "All" ranks by the gain over your own starter
  const sort = st.sort || (st.pos === 'ALL' && hasUp ? 'up' : 'best'), key = SORTS[sort] || SORTS.best;
  // players whose week is already over (final, bye) can no longer help this week: they go last whatever the sort
  const done = x => (x.state === 'FINAL' ? 1 : x.state === 'BYE' ? 2 : 0);
  xs = xs.map((x, i) => [x, i]).sort((a, b) => { const va = key(a[0]), vb = key(b[0]); return done(a[0]) - done(b[0]) || (vb == null ? -1e9 : vb) - (va == null ? -1e9 : va) || a[1] - b[1]; }).map(a => a[0]).slice(0, 60);
  const max = Math.max(10, ...xs.map(x => Math.max(x.best || 0, band(x) ? band(x).p90 : 0))) * 1.05;

  const th = (k, lab, tip) => `<th class="r"><button class="fa-th${sort === k ? ' on' : ''}" data-fasort="${k}" title="${esc(tip)}"${PR(sort === k)}>${lab}${sort === k ? ' ▾' : ''}</button></th>`;
  const row = x => {
    return `<tr class="fa-r${x.status === 'T' ? ' taken' : ''}" data-fa="${esc(x.id)}" ${RB} title="Open ${esc(x.full)}'s page: the math behind the projection, Kalshi prices and game log">
      <td><div class="fa-p">${x.head ? `<img src="${esc(x.head)}" alt="" loading="lazy">` : ''}<div><div><b>${esc(x.full)}</b>${tags(x)}</div><div class="sm mut">${esc(x.pos)} · ${esc(x.ab)} · ${when(x)}</div></div></div></td>
      <td>${projCell(x, max)}</td>
      <td class="r">${upCell(x)}</td>
      <td class="r mut">${x.espn == null ? '–' : f1(x.espn)}</td>
      <td class="r">${x.avg == null ? '<span class="dim">–</span>' : f1(x.avg)}</td>
      <td class="r">${x.own == null ? '<span class="dim">–</span>' : `${Math.round(x.own)}%${x.ownChg ? `<div class="sm ${x.ownChg > 0 ? 'up' : 'dn'}">${x.ownChg > 0 ? '▲' : '▼'} ${f1(Math.abs(x.ownChg))}</div>` : ''}`}</td>
    </tr>`;
  };
  const seg = p => `<button class="seg${st.pos === p ? ' on' : ''}" data-fapos="${p}"${PR(st.pos === p)}>${p === 'ALL' ? 'Best adds' : p}</button>`;
  const nMk = fa.rows.filter(x => x.src === 'market').length, nMd = fa.dst.filter(x => x.src === 'model').length;
  const note = `${nMk ? `${nMk} player${nMk === 1 ? '' : 's'} priced from Kalshi props` : 'No Kalshi player props for available players yet'} · ${nMd ? `${nMd} defenses from the D/ST model` : 'D/ST model waiting for Kalshi prices'}${fa.err ? ` · <span class="dn">ESPN list not refreshing: ${esc(fa.err)}</span>` : fa.t && d.t - fa.t > 1200000 ? ` · list read ${ageWords(d.t - fa.t)} ago` : ''}`;
  setH(el, `${H}
    <div class="pfbar"><span class="segs">${POSN.map(seg).join('')}</span>${isDst ? `<button class="seg fa-av${st.avail ? ' on' : ''}" data-faavail="1"${PR(st.avail)} title="Show only defenses nobody has rostered">Available only</button>` : ''}<label class="vh" for="faQ">Search free agents</label><input id="faQ" type="search" placeholder="Search by name or team" value="${esc(st.q)}" autocomplete="off"></div>
    <div class="sm mut fa-note">${note}</div>
    ${xs.length ? `<div class="card fa-card"><table class="fa-tbl"><thead><tr><th class="l">${isDst ? 'Defense' : 'Player'}</th>${th('best', 'Projected', 'The headline number for this week and what it is based on. Bar: likely range, 10th to 90th percentile')}${th('up', 'vs your starter', 'Projected gain over the weakest starter of yours this player could replace (only starters who have not kicked off; an empty lineup slot or a starter on bye counts as 0)')}${th('espn', 'ESPN', 'ESPN\'s projection for this week')}${th('avg', 'Season avg', 'Average points per game this season, your league\'s scoring')}${th('own', 'Rostered', 'Share of ESPN leagues where this player is on a roster, and the change this week')}</tr></thead><tbody>${xs.map(row).join('')}</tbody></table></div>`
      : `<div class="card empty">${q ? 'No available player matches that search.' : 'Nobody available at this position.'}</div>`}
    <p class="foot mut sm">Market = Kalshi player-prop prices turned into points with your league's scoring. Model = Fantasy Live's D/ST model (opponent score from Kalshi, sacks and takeaways from ESPN). Neither is a guarantee; the bar shows the likely range. Select a player for the full math.</p>`);
}
const safe = () => { try { renderFA(); } catch (e) { console.error('free agents: ' + ((e && e.message) || e)); } };

export function initFreeAgents() {
  const el = $('vFA');
  if (!el) return;
  el.addEventListener('click', e => {
    if (e.target.closest('.term')) return;
    const p = e.target.closest('[data-fapos]'); if (p) { st.pos = p.dataset.fapos; st.sort = null; return safe(); }
    const s = e.target.closest('[data-fasort]'); if (s) { st.sort = s.dataset.fasort; return safe(); }
    if (e.target.closest('[data-faavail]')) { st.avail = !st.avail; return safe(); }
    const r = e.target.closest('[data-fa]'); if (r) { const id = Number(r.dataset.fa); setFaSel(id); window.fl.faopen(id); setSelPlayer(id); setView('players'); }
  });
  el.addEventListener('input', e => { if (e.target.id === 'faQ') { st.q = e.target.value; safe(); } });
}
