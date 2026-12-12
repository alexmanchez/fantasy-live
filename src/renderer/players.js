/* Players page: list, player page, bios and game log. */

import { setH, $, C, esc, f1, RB, PR, SEG, liveTip, pct, logOnce } from './core.js';
import { S, view, selPlayer, setSelPlayer, faSel, closeFa, setView, viewingOther } from './state.js';
import { dstModelH, upWords, faSeen } from './freeagents.js';
import { mktTip, pts, stat } from './matchup.js';
import { gamecast } from './gamecast.js';
import { emptyMsg } from './onboarding.js';
import { chanceH, chgH, yesH, noH, volH, itemLabel, itemTitle, isSleeper, settledRung, skipLine, ageH } from './markets.js';
import { termH } from './pop.js';
import { propChip } from './props.js';

/* ---------- players page ---------- */
export const bios = {};
const pf = { who: 'all', q: '' };
// Why the market number differs from ESPN's, stat by stat (before kickoff only: once a game is live the two are no longer like for like).
function vsEspnH(p) {
  const m = p.mkt, d = m && m.det;
  if (!d || p.g.state !== 'PRE' || !d.stats.length || d.stats.some(s => s.espn == null)) return '';
  const sg = x => (x > 0 ? '+' : x < 0 ? '−' : '') + f1(Math.abs(x));
  const dl = x => (Math.abs(x) < 0.05 ? '<span class="dim">–</span>' : `<span class="${x > 0 ? 'up' : 'dn'}">${sg(x)}</span>`);
  const amt = (s, v) => (v == null ? '–' : s.kind === 'cont' ? Math.round(v) : Number(v).toFixed(s.key === 'td' || s.key === 'passTd' ? 2 : 1));
  const other = d.rest.pts, mTot = m.mean, eTot = d.stats.reduce((a, s) => a + s.espn, 0) + other;   // the headline is the total: the rounded parts can be 0.1 off it
  const top = d.stats.map(s => ({ l: s.label, v: s.pts - s.espn })).filter(x => Math.abs(x.v) >= 0.05).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const px = s => s.rungs.filter(r => r.fair != null && r.src !== 'settled' && r.src !== 'hit').map(r => `<span class="fa-px" title="${esc(r.venue || 'Kalshi')}: chance of ${esc(r.line)}, from the ${esc(r.src === 'mid' ? 'bid/ask midpoint' : r.src)}">${esc(r.line)} <b>${pct(r.raw)}</b></span>`).join('');
  return `<h2 class="side-h pv-sec">Market vs ESPN <span class="mut sm">· where ${f1(m.mean)} comes from</span></h2>
    <div class="card"><table class="fa-parts"><thead><tr class="mut sm"><th class="l">Stat</th><th class="l">Kalshi prices used <span class="dim">(chance of each line)</span></th><th class="r">Market expects</th><th class="r">ESPN expects</th><th class="r">Pts each</th><th class="r">Market pts</th><th class="r">ESPN pts</th><th class="r">Difference</th></tr></thead><tbody>
    ${d.stats.map(s => `<tr><td><b>${esc(s.label)}</b></td><td>${px(s)}</td><td class="r">${amt(s, s.exp)}</td><td class="r mut">${amt(s, s.espnN)}</td><td class="r mut">× ${esc(s.unit)}</td><td class="r"><b>${f1(s.pts)}</b></td><td class="r mut">${f1(s.espn)}</td><td class="r">${dl(s.pts - s.espn)}</td></tr>`).join('')}
    <tr><td><b>Everything else</b></td><td class="mut">not priced by Kalshi: ESPN's projection${d.espnStats && d.espnStats.length ? ` (incl. ${esc(d.espnStats.map(e => e.label).join(', '))})` : ''}</td><td></td><td></td><td></td><td class="r"><b>${f1(other)}</b></td><td class="r mut">${f1(other)}</td><td class="r">${dl(0)}</td></tr>
    <tr class="fa-tot"><td><b>Total</b></td><td></td><td></td><td></td><td></td><td class="r"><b class="cmk">${f1(mTot)}</b></td><td class="r mut">${f1(eTot)}</td><td class="r">${dl(mTot - eTot)}</td></tr></tbody></table>
    <div class="sm mut" style="margin-top:8px">${top.length ? `The gap to ESPN is ${top.map(x => `${esc(x.l)} ${sg(x.v)}`).join(', ')}.` : 'The market agrees with ESPN on every stat it prices.'} "Market expects" is the average of ${esc(Number(d.sims).toLocaleString('en-US'))} simulated games drawn from the prices; a touchdown price of 30% means about 0.35 touchdowns, since some games have two.</div></div>`;
}

// The free agent whose page is open (S.faPlayer, asked for with IPC faopen). His last full data is kept here: if he leaves the list
// while the page is open (someone adds him, or he drops out of ESPN's top N) the main process sends { id, gone: true } and the page
// keeps showing what it had, marked as no longer available, in place of waiting for data that will not come.
let faLast = null;
function faCur() {
  if (faSel == null) { faLast = null; return null; }
  if (faLast && faLast.id !== faSel) faLast = null;
  const fp = S && S.faPlayer;
  if (fp && fp.id === faSel) { if (!fp.gone) faLast = fp; else return faLast ? { ...faLast, gone: true } : { id: faSel, gone: true, none: true }; }
  return faLast;
}
export function allPlayers() {
  if (!S) return [];
  const tag = (arr, who, bench) => (arr || []).map(x => ({ ...x, who, bench }));
  // with no team picked (or on a bye with no matchup focused) there is no me/op: the league's rosters and the open free agent remain
  const base = S.me && S.op ? [...tag(S.me.S, 'me', false), ...tag(S.me.bn, 'me', true), ...tag(S.op.S, 'op', false), ...tag(S.op.bn, 'op', true)] : [];
  const seen = new Set(base.map(x => x.id));
  for (const m of S.league || []) for (const sd of [m.h, m.a]) for (const [arr, bn] of [[sd.S, false], [sd.bn || [], true]]) for (const x of arr) if (!seen.has(x.id)) { seen.add(x.id); base.push({ ...x, who: 'lg', team: sd.name, bench: bn }); }
  // the free agent whose page is open is a player like any other, marked who 'fa'
  const fp = faCur();
  if (fp && !fp.none) {
    if (!seen.has(fp.id)) base.push({ ...fp, who: 'fa', bench: false, team: fp.fa && fp.fa.status === 'T' ? fp.fa.owner || 'Rostered' : fp.fa && fp.fa.status === 'W' ? 'On waivers' : 'Free agent' });
    else { const i = base.findIndex(x => x.id === fp.id); base[i] = { ...base[i], model: fp.model, liveModel: fp.liveModel, fa: fp.fa, fromFa: true }; }   // a rostered D/ST opened from the Free agents list: the roster player plus the model the list ranked him by
  }
  return base;
}
const STATKEY = { TD: o => o.td, 'Rec yds': o => o.recYds, 'Rush yds': o => o.rushYds, 'Pass yds': o => o.passYds, Catches: o => o.rec, 'Pass TD': o => o.passTd };
export function renderPlayers() {
  const el = $('vPlayers');
  if (!S) { setH(el, `<div class="card empty">${emptyMsg('players')}</div>`); return; }
  // a free agent's page does not need a team of mine: it is handled before the "pick your team" message
  if (selPlayer != null && (S.me || faSel === selPlayer)) {
    const p = allPlayers().find(x => x.id === selPlayer);
    if (faSel === selPlayer) faSeen();
    // async: a failure must not escape as an unhandled rejection on every snapshot; it is logged once per message (BR-08)
    if (p) return renderPlayer(el, p).catch(e => logOnce('player page', e));
    if (faSel === selPlayer) {
      const fp = S.faPlayer, gone = fp && fp.id === faSel && fp.gone;   // gone: he left the list before any data arrived; else his data comes with the next snapshot
      setH(el, `<div style="margin:2px 0 12px"><button id="pBack">← Free agents</button></div><div class="card empty${gone ? ' gone' : ''}">${gone ? 'This player is no longer available: he was added to a roster or dropped off ESPN\'s list.' : 'Loading player…'}</div>`);
      $('pBack').onclick = () => { setSelPlayer(null); setView('fa'); };
      return;
    }
    setH(el, `<div class="card empty gone"><div>This player is no longer on a roster in this league.</div><div style="margin-top:12px"><button id="pBack">← All players</button></div></div>`);
    $('pBack').onclick = () => { setSelPlayer(null); renderPlayers(); window.scrollTo(0, 0); };
    return;
  }
  if (!S.me) { setH(el, `<div class="card empty">${emptyMsg('players')}</div>`); return; }
  const P = allPlayers();
  closeFa();
  const card = x => {
    const it = (S.propsById || {})[x.id] || [];
    const mini = it.filter(i => i.main).slice(0, 3).map(i => propChip(x, i).replace('class="prop clk2"', 'class="prop sm2 clk2"')).join('');
    const where = [x.slotName, x.pos !== x.slotName ? x.pos : null, x.g.ab].filter(Boolean).join(' · ');
    return `<div class="pcard" ${RB} data-pid="${esc(x.id)}">${x.head ? `<img src="${esc(x.head)}" alt="">` : `<div class="ph2" aria-hidden="true"></div>`}<div class="pcb"><div><b>${esc(x.n)}</b> <span class="mut sm">${esc(where)}</span></div>
      <div class="sm">${stat(x)}</div>${mini ? `<div class="chips" style="margin-top:6px">${mini}</div>` : ''}</div><div class="pcp">${pts(x)}</div></div>`;
  };
  // live games first, then upcoming, then final (stable inside each group)
  const RANK = { LIVE: 0, PRE: 1, FINAL: 2 };
  const order = xs => xs.map((x, i) => [x, i]).sort((a, b) => ((RANK[a[0].g && a[0].g.state] ?? 3) - (RANK[b[0].g && b[0].g.state] ?? 3)) || a[1] - b[1]).map(a => a[0]);
  const q = pf.q.trim().toLowerCase(), keep = x => (pf.who === 'all' || (pf.who === 'live' ? x.g.state === 'LIVE' : x.who === pf.who)) && (!q || `${x.full || x.n} ${x.pos} ${x.g.ab}`.toLowerCase().includes(q));
  const grid = xs => xs.length ? `<div class="pgrid">${order(xs).map(card).join('')}</div>` : '';
  const sec = (title, who) => { const st = P.filter(x => x.who === who && !x.bench && keep(x)), bn = P.filter(x => x.who === who && x.bench && keep(x)); return st.length || bn.length ? `<h2 class="side-h pv-sec">${esc(title)}</h2>${grid(st)}${bn.length ? `<div class="mut sm pv-bn">Bench</div>${grid(bn)}` : ''}` : ''; };
  const body = sec(S.me.name, 'me') + sec(S.op.name, 'op'), seg = (k, lbl) => `<button class="seg${pf.who === k ? ' on' : ''}" data-pf="${k}"${SEG(pf.who === k)}>${lbl}</button>`;
  setH(el, `<div class="pv-h"><h1>Players</h1><span class="mut">Everyone in this matchup. Live players come first.</span></div>
    <div class="pfbar"><span class="segs">${seg('all', 'All')}${seg('me', viewingOther(S) && S.me ? esc(S.me.name) : 'Mine')}${seg('op', viewingOther(S) && S.op ? esc(S.op.name) : 'Opponent')}${seg('live', 'Live now')}</span><label class="vh" for="pfQ">Search players</label><input id="pfQ" type="search" placeholder="Search by name, position or team" value="${esc(pf.q)}" autocomplete="off"></div>
    ${body || '<div class="card empty">No players match.</div>'}`);
  el.onclick = e => { const b = e.target.closest('[data-pf]'); if (b) { pf.who = b.dataset.pf; renderPlayers(); } };
  el.oninput = e => { if (e.target.id === 'pfQ') { pf.q = e.target.value; renderPlayers(); } };
  /* league players are reachable by clicking them in other matchups */
}
// "This week" numbers. Before kickoff nothing has been scored, so the lead is the projection the lists rank the player by, labelled with
// what it is (market, D/ST model or ESPN), then ESPN's number and the likely range on one line. Once the game is live or over the
// points scored lead, as before.
function heroH(p, isFa) {
  const m = p.mkt, md = p.model, st = p.g && p.g.state;
  const mkBlock = (big) => (m ? `<div data-mkp="${esc(p.id)}" ${RB} class="mkl" title="${esc(mktTip(m))} Select for the breakdown."><div class="mut sm">Market projected</div><div class="pts cmk" style="font-size:${big}px">${f1(m.mean)} <span class="sm dim bandtxt">${termH('likely range', 'P10–P90: 80% of simulated outcomes fall in this range')} ${f1(m.p10 ?? m.floor)}–${f1(m.p90 ?? m.ceil)}</span>${m.quality === 'thin' ? ' <i class="mtag thin" title="Few or wide market prices behind this projection">thin market</i>' : ''}</div></div>` : '');
  if (st !== 'PRE') return `<div style="display:flex;gap:26px;align-items:flex-end;flex-wrap:wrap"><div><div class="mut sm">Fantasy pts</div><div class="pts" style="font-size:52px">${f1(p.act)}</div></div><div><div class="mut sm">ESPN projected</div><div class="pts" style="font-size:30px">${f1(p.proj)}</div></div><div><div class="mut sm" title="${esc(liveTip(p))}">${p.liveSrc === 'model' ? 'Live D/ST model' : 'Live projected'}</div><div class="pts" style="font-size:30px">${f1(p.live)}</div></div>${mkBlock(30)}</div>`;
  const partial = m && (m.tdOnly || (m.mktShare != null && m.mktShare < 0.5)), b = md || m;
  const [lab, val, cls, tip] = md ? ['Model projection', md.mean, 'cmk', 'Fantasy Live\'s D/ST model, not a market price: the opponent\'s score comes from Kalshi, sacks and takeaways from ESPN, scored with your league settings.']
    : m ? [partial ? 'ESPN + part priced by Kalshi' : 'Market projection', m.mean, partial ? '' : 'cmk', mktTip(m) + ' Select for the breakdown.']
      : ['ESPN projection', p.live, '', p.out ? 'Listed out: projected 0.' : 'ESPN\'s projection for this week. No usable betting-market prices for this player right now.'];
  const row = S.fa && isFa ? [...(S.fa.rows || []), ...(S.fa.dst || [])].find(x => x.id === p.id) : null, u = row && S.myId != null ? upWords(row.up, true) : null;
  return `<div class="ph">
    <div class="ph-lead${m && !md ? ' mkl' : ''}"${m && !md ? ` data-mkp="${esc(p.id)}" ${RB}` : ''} title="${esc(tip)}"><div class="ph-ovl">${esc(lab)}</div><div class="pts ph-big ${cls}">${f1(val)}</div></div>
    <div class="ph-side">${b ? `<span>ESPN <b>${f1(p.proj)}</b></span><span class="ph-rng" title="P10–P90: 80% of simulated outcomes fall in this range">likely ${f1(b.p10 ?? b.floor)}–${f1(b.p90 ?? b.ceil)}</span>` : ''}${m && m.quality === 'thin' ? '<i class="mtag thin" title="Few or wide market prices behind this projection">thin market</i>' : ''}
      ${u ? `<span class="ph-chip ${u.cls}" title="${esc(u.tip)}"><b>${u.d}</b> ${u.who}${u.tag}</span>` : ''}</div>
  </div>`;
}
async function renderPlayer(el, p) {
  const id = p.id;
  const bad = x => !x || x.error, stale = x => x && x.fail && Date.now() - x.t >= RETRY_MS;
  if (id > 0 && (!bios[id] || stale(bios[id]))) {
    bios[id] = bios[id] && bios[id].fail ? { ...bios[id], t: Date.now() } : { loading: true };   // a retry keeps the plain state line up
    window.fl.player(id).then(b => { bios[id] = bad(b) ? { fail: true, t: Date.now(), error: (b && b.error) || 'no answer' } : b; }, e => { bios[id] = { fail: true, t: Date.now(), error: String(e && e.message || e) }; })
      .then(() => { if (bios[id].fail) retryLater(id); })
      .then(() => { if (view === 'players' && selPlayer === id) renderPlayers(); });
  }
  const b = bios[id] || {};
  const g = (S.games || []).find(x => x.home.ab === p.g.ab || x.away.ab === p.g.ab);
  const items = (S.propsById || {})[id] || [];
  const col = b.color || C('ini-bg');
  const bx = p.box || {};
  const info = [['HT/WT', b.height && `${b.height}, ${b.weight}`], ['Age', b.age], ['Born', b.dob], ['Exp', b.exp], ['College', b.college], ['Draft', b.draft], ['Birthplace', b.birth], ['Status', b.status]].filter(x => x[1]);
  // SH-11: every rung says how much it has traded; a quote nobody has traded against yet is tagged, so it does not read like a liquid one
  const volCell = (m, off) => (off ? '' : Number(m.vol) === 0 ? '<span class="mtag" title="Market makers quote this line, but no contract has traded yet">no trades yet</span>' : `<span class="mut sm">${volH(m)}</span>`);
  const ladder = it => {
    const sl = isSleeper(it);
    // the box-score stat is compared with the line only for league-neutral stats, never for Sleeper-scored points
    const cur = !sl && p.box && STATKEY[it.label] ? STATKEY[it.label](p.box) : null;
    return `<div class="card lad${sl ? ' sleeper' : ''}"><div class="h"><span${sl ? ` title="${esc(itemTitle(it))}"` : ''}>${esc(itemLabel(it))}${sl ? ' <i class="mtag" title="' + esc(itemTitle(it)) + '">not your scoring</i>' : ''}</span><span>${ageH(it.asOf, S.t, 'props', p.g && p.g.state === 'LIVE')}${cur != null ? ` Now <b style="color:var(--tx)">${cur}</b>` : ''}</span></div>
      <table><thead><tr><th>Line</th><th class="r" title="Fair price: midpoint of bid and ask, or the last trade where nobody quotes both sides">Chance</th><th class="r" title="Kalshi: vs 24 hours ago. Polymarket: vs 1 hour ago.">Change <span class="dim sm">vs close</span></th><th class="r" title="The price to buy Yes now">Yes ask</th><th class="r" title="The price to buy No now">No ask</th><th class="r" style="width:26%" title="Contracts traded on this line (Polymarket: dollars). A tight quote that has never traded is tagged.">${sl || cur == null ? 'Volume' : 'Progress'}</th></tr></thead><tbody>
      ${it.ladder.map(m => { const off = settledRung(m), pm = m.venue === 'Polymarket' || !m.ticker; const need = m.strike != null ? m.strike + 0.5 : null; const prog = cur != null && need && !m.hit ? Math.min(1, cur / need) : null;
        const tk = m.ticker ? `role="button" tabindex="0" data-tk="${esc(m.ticker)}" data-lbl="${esc((b.name || p.n) + ' · ' + itemLabel(it) + ' ' + m.line)}"` : '';
        return `<tr class="${m.hit && !sl ? 'hitrow' : m.miss ? 'missrow' : ''} ${tk ? 'clk2' : ''}" ${tk}><td><b>${esc(m.line)}</b>${pm ? ' <span class="chip venue" title="A Polymarket price: there is no Kalshi chart for it">Polymarket</span>' : ''}</td><td class="r ct"><span class="pct">${m.hit && !sl ? '✓' : chanceH(m)}</span></td><td class="r">${chgH(m, { off })}</td><td class="r">${yesH(m, off)}</td><td class="r">${noH(m, off)}</td><td class="r">${sl ? `<span class="mut sm">${volH(m)}</span>` : prog != null ? `<span class="pbar"><i style="width:${Math.round(prog * 100)}%"></i></span> <span class="sm mut">${cur}/${need}</span>` : m.hit ? '<span class="hit">Hit</span>' : volCell(m, off)}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  };
  const isFa = p.who === 'fa' || (p.fromFa && faSel === p.id), isDst = p.pos === 'D/ST';
  setH(el, `<div style="margin:2px 0 12px"><button id="pBack">${isFa ? '← Free agents' : '← All players'}</button></div>
    ${p.gone ? `<div class="al warn fa-gone"><b>${esc(p.full || p.n)} is no longer available.</b> He was added to a roster or dropped off ESPN's list of available players. The numbers below are the last ones read and no longer update.</div>` : ''}
    <div class="card bio" style="border-top:4px solid ${esc(col)}">
      <div class="bio-top">${b.head || p.head ? `<img class="bhs" src="${esc(b.head || p.head)}" alt="${esc(b.name || p.full || p.n)}">` : ''}
        <div style="min-width:0"><div class="mut">${esc([b.jersey, b.pos || p.pos, b.team || p.g.ab].filter(Boolean).join(' · '))}</div><h1 style="margin:2px 0 6px;font-size:30px">${esc(b.name || p.full || p.n)}</h1>
          <div class="sm"><span class="${p.who === 'me' ? 'cme' : p.who === 'op' ? 'copp' : 'mut'}">${p.who === 'me' && S.me ? esc(S.me.name) : p.who === 'op' && S.op ? esc(S.op.name) : esc(p.team || '')}</span> · ${p.bench ? 'Bench' : esc(p.slotName)}${p.inj && p.inj !== 'ACTIVE' ? ` · <span class="inj">${esc(p.inj)}</span>` : ''}</div></div>
        ${b.teamLogo ? `<img src="${esc(b.teamLogo)}" alt="" class="bio-logo">` : ''}</div>
      <div class="bio-grid">${info.map(([k, v]) => `<div><span class="mut sm">${esc(k)}</span><div>${esc(v)}</div></div>`).join('')}${b.loading ? '<div class="mut">Loading bio…</div>' : b.fail ? '<div class="mut" data-fail="bio">The bio is not available right now. It loads by itself once ESPN answers.</div>' : ''}</div>
    </div>
    <div class="card tw" style="margin-top:14px">
      <div class="twl">
        <div class="h"><span>This week</span></div>
        ${heroH(p, isFa)}
        <div style="margin-top:12px">${stat(p)}</div>
        ${bx.line || p.brk ? '' : '<div class="dim sm" style="margin-top:6px">No stats yet</div>'}
        <div class="h" style="margin-top:18px"><span>${esc(b.statsTitle || 'Season stats')}</span></div>
        <div class="sgrid">${(b.stats || []).map(x => `<div><div class="mut sm">${esc(x.name)}</div><div class="pts" style="font-size:24px">${esc(x.v)}</div>${x.rank ? `<div class="dim sm">${esc(x.rank)} in NFL</div>` : ''}</div>`).join('') || '<span class="mut">–</span>'}</div>
      </div>
      <div class="twr">${g ? gamecast(g, 'p') : '<div class="mut">No game this week.</div>'}</div>
    </div>
    ${isDst && (isFa || p.model || p.liveModel) ? `<h2 class="side-h pv-sec">D/ST model <span class="mut sm">· this week's projection and the Kalshi prices behind it</span></h2>${dstModelH(p)}` : ''}
    ${vsEspnH(p)}
    <h2 class="side-h pv-sec">Kalshi props <span class="mut sm">· select a line for its price chart</span></h2>
    ${skipLine(p)}
    ${items.length ? `<div class="two">${items.map(ladder).join('')}</div>` : `<div class="card mut">Kalshi has no props listed for ${esc(p.n)} right now.</div>`}
    <h2 class="side-h pv-sec">Game log <span class="mut sm">· fantasy points in your league's scoring</span></h2>
    <div class="card" id="glog">${glogHtml(id, p)}</div>`);
  if (!logs[id] || stale(logs[id])) loadLog(id, p);
  $('pBack').onclick = () => { if (isFa) { setSelPlayer(null); setView('fa'); return; } setSelPlayer(null); renderPlayers(); window.scrollTo(0, 0); };
}

/* ---------- game log ---------- */
const logs = {}, RETRY_MS = 30000;
// a quiet snapshot stream does not re-render the page, so a failure schedules one re-render of it (which then retries) 30 s later
const retryLater = id => setTimeout(() => { if (view === 'players' && selPlayer === id) renderPlayers(); }, RETRY_MS + 100);
// A failed lookup is kept only as a marker with its time: it is tried again by itself when the page renders, at most once every 30 s
// (no Retry button: the app updates silently), and the plain state line stays up while it is tried again.
function loadLog(id, p) {
  logs[id] = logs[id] && logs[id].fail ? { ...logs[id], t: Date.now() } : { loading: true };
  const done = v => { logs[id] = !v || v.error ? { fail: true, t: Date.now(), error: (v && v.error) || 'no answer', rows: [] } : v; const el2 = $('glog'); if (el2 && selPlayer === id) setH(el2, glogHtml(id, p)); if (logs[id].fail) retryLater(id); };
  window.fl.gamelog(id).then(done, e => done({ error: String(e && e.message || e) }));
}
function glogHtml(id, p) {
  const L = logs[id];
  if (!L || L.loading) return '<div class="mut">Loading game log…</div>';
  if (L.fail || L.error) return `<div class="mut" data-fail="log" title="${esc(L.error)}">The game log is not available right now. It loads by itself once ESPN answers.</div>`;
  const qb = (L.pos || p.pos) === 'QB', kd = ['K', 'D/ST'].includes(L.pos || p.pos);
  const v = x => x == null ? '<span class="dim">–</span>' : (Math.round(x * 10) / 10);
  const head = qb ? ['CMP/ATT', 'YDS', 'TD', 'INT', 'CAR', 'YDS', 'TD'] : kd ? [] : ['REC', 'YDS', 'TD', 'TAR', 'CAR', 'YDS', 'TD'];
  // K and D/ST rows show the scoring breakdown text when the row has one
  const brkOf = r => { if (!r.brk) return ''; if (typeof r.brk === 'string') return r.brk; const it = Array.isArray(r.brk) ? r.brk : r.brk.items || []; return it.map(i => `${i.text ?? i.l ?? ''}${typeof i.pts === 'number' ? ` ${i.pts > 0 ? '+' : ''}${Math.round(i.pts * 10) / 10}` : ''}`.trim()).filter(Boolean).join(' · '); };
  const showBrk = kd && L.rows.some(r => brkOf(r)), none = r => /^(DNP|BYE|–)$/.test(r.opp);
  const cells = r => qb ? [r.cmp != null ? `${r.cmp}/${r.att}` : null, r.passYds, r.passTd, r.int, r.car, r.rushYds, r.rushTd] : kd ? [] : [r.rec, r.recYds, r.recTd, r.tgt, r.car, r.rushYds, r.rushTd];
  const played = L.rows.filter(r => r.fpts != null);
  const max = Math.max(1, ...played.map(r => r.fpts));
  return `<div class="sm mut" style="margin-bottom:8px">Season <b style="color:var(--tx)">${f1(L.total)}</b> pts${L.avg != null ? ` · avg <b style="color:var(--tx)">${f1(L.avg)}</b>` : ''}${L.owned != null ? ` · ${f1(L.owned)}% rostered` : ''}</div>
  <table class="glog"><thead><tr><th>WK</th><th>OPP</th>${head.map(h => `<th class="r">${h}</th>`).join('')}${showBrk ? '<th>Scoring</th>' : ''}<th class="r">Projected</th><th class="r">Pts</th><th class="gl-bar"></th></tr></thead><tbody>
  ${L.rows.map(r => `<tr class="${none(r) ? 'dim' : ''}"><td>${esc(r.wk)}</td><td>${esc(r.opp)}</td>${cells(r).map(c => `<td class="r">${typeof c === 'string' ? esc(c) : v(c)}</td>`).join('')}${showBrk ? `<td class="sm mut">${esc(brkOf(r))}</td>` : ''}<td class="r mut">${v(r.proj)}</td><td class="r"><b>${r.fpts != null ? f1(r.fpts) : '<span class="dim">–</span>'}</b></td><td>${r.fpts != null ? `<span class="gbar"><i style="width:${Math.max(2, Math.round(r.fpts / max * 100))}%;background:${r.proj != null && r.fpts >= r.proj ? 'var(--up)' : 'var(--dn)'}"></i></span>` : ''}</td></tr>`).join('')}
  </tbody></table>`;
}
