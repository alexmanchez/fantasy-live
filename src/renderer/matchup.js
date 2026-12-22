/* Matchup page: render(), hero, ESPN win-probability chart, matchup strip, insights, league and standings widgets, head-to-head lineups. */

import { setH, $, C, esc, f1, fmt0, fmt1, wpPct, wpW, scorePair, logOnce, RB, PR, SEG, PROJ_TIP, THIN_TIP, clockQ } from './core.js';
import { wxPct, wxWord, WX_SRC } from './wx.js';
import { S, view, setView, setSelGame, viewingOther } from './state.js';
import { renderGames, mg } from './games.js';
import { renderMarket, refreshModal } from './markets.js';
import { termH, tableH } from './pop.js';
import { swingRows, bestLineup } from './gameday.js';
import { renderRedzone } from './redzone.js';
import { swapMktNote, mktSwapText } from './dis.js';
import { renderProps } from './props.js';
import { renderPlayers } from './players.js';
import { renderSeason } from './season.js';
import { renderFA } from './freeagents.js';
import { renderFeed, renderTicker, feedNote } from './feed.js';
import { renderChrome, emptyHero } from './onboarding.js';
import { reduced } from './motion.js';
import { benchH } from './bench.js';
import { compareBtnH, refreshCompare } from './startsit.js';
import { renderCouch } from './couch.js';
import { cmdOn } from './zoom.js';

let showBench = false;
// the win-chance chart is collapsed by default (the scorebug carries the number and a sparkline that opens it)
let showWP = false; try { const v = localStorage.getItem('showWP'); if (v != null) showWP = v === '1'; } catch {}

/* Every widget renders inside its own try/catch: one throwing widget (bad data, bad saved state) must not stop the others.
   Returns true when nothing threw, so the entry only remembers a snapshot as "drawn" after a clean render. */
export function render() {
  const d = S;
  const steps = [
    ['chrome', () => renderChrome(d)],
    // the header names the week only (it never truncates); the league's name is the window title and the crumb's tooltip
    ['crumb', () => { const c = $('crumb'); c.textContent = d.week ? `${d.seasonAuto === false || d.seasonOver ? d.seasonYear + ' · ' : ''}${wkLabel(d)}${d.ahead ? ' · next week' : ''}` : 'NFL live'; renderWeekNav(d); c.title = [d.leagueName, d.seasonYear && d.seasonYear + ' season'].filter(Boolean).join(' · '); document.title = d.leagueName ? `Fantasy Live · ${d.leagueName}` : 'Fantasy Live'; }],
    ['viewing', renderViewing], ['strip', renderStrip], ['redzone', renderRedzone], ['hero', renderHero], ['feed', renderFeed], ['ticker', renderTicker], ['lineups', renderH2H],
    ['market', renderMarket], ['modal', refreshModal], ['props', renderProps], ['insights', renderInsights], ['league', renderLeague], ['games', renderGames], ['secnav', renderSecNav],
    ['players', () => { if (view === 'players') renderPlayers(); }],
    ['marketTab', () => { if (view === 'market' && window.mktView) window.mktView.render(); }],
    ['season', () => { if (view === 'season') renderSeason(); }],
    ['freeAgents', () => { if (view === 'fa') renderFA(); }],
    ['compare', refreshCompare], ['couch', renderCouch]
  ];
  let ok = true;
  for (const [name, fn] of steps) { try { fn(); } catch (e) { ok = false; logOnce(name, e); } }
  return ok;
}

/* RG-08: a theme switch redraws at once. The charts' colours are SVG attributes read from the theme (core.js C(), cached per theme),
   so without this the win chart and the market charts kept the old theme's colours until the next snapshot changed something. */
new MutationObserver(() => { if (S) render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* the sidebar heading follows the matchup on screen; whose matchup it is shows in the strip (the selected chip) and the scorebug, and
   the strip's "My matchup" button is the way back */
function renderViewing() {
  const d = S, v = viewingOther(d);
  setH($('gTitle'), v ? `${esc(d.me.name)}'s games` : 'Your games');
}

// A team's projected total is the same number everywhere (hero, lineup total, league scoreboard, standings): the app's own rule, see PROJ_TIP.
const proj = t => t.live ?? t.espn;
// "4 playing · 1 to play": what a team has left, in words (the matchup strip and the lineups carry the per-player state)
const left = t => { const b = []; if (t.liveN) b.push(`${t.liveN} playing`); if (t.leftN) b.push(`${t.leftN} to play`); return b.join(' · ') || 'all done'; };
// The popover behind "Projected" in the scorebug: one row per team, the app's number first, then the numbers that add something
// (ESPN's own, the market's), each under its own name; the rule and the market's coverage are footnotes.
function projSpec(me, op, a, b) {
  const ts = [[me, a], [op, b]];
  const hasE = ts.some(([t]) => t.espn != null && t.live != null && Math.abs(t.live - t.espn) > 0.05), hasM = ts.some(([t]) => t.mktN > 0 && t.mkt != null);
  const notes = ["Projected: points so far plus ESPN's projection for the time left (a live defense uses the D/ST model)."];
  if (hasE) notes.push("ESPN: ESPN's own live projection.");
  if (hasM) notes.push(`Market: starters priced from Kalshi props (${ts.filter(([t]) => t.mktN > 0 && t.mkt != null).map(([t, n]) => { const thin = (t.S || []).filter(x => x.mkt && x.mkt.quality === 'thin').length; return `${n} ${t.mktN}${t.mktOf ? ' of ' + t.mktOf : ''}${thin ? `, ${thin} thin` : ''}`; }).join('; ')}), the rest from ESPN.`);
  return { cols: ['Projected', ...(hasE ? ['ESPN'] : []), ...(hasM ? ['Market'] : [])], rows: ts.map(([t, n]) => ({ l: n, c: [f1(proj(t)), ...(hasE ? [t.espn != null ? f1(t.espn) : '–'] : []), ...(hasM ? [t.mktN > 0 && t.mkt != null ? f1(t.mkt) : '–'] : [])] })), notes };
}
// The newest point change of the matchup on screen (the feed's own side rule), never a catch-up item: "what just happened", next to the score.
function lastChange(d) {
  const ids = viewingOther(d) && d.op ? [d.me.id, d.op.id] : null;
  const side = x => ids ? (x.tid === ids[0] ? 'mine' : x.tid === ids[1] ? 'opp' : '') : x.mine ? 'mine' : x.opp ? 'opp' : '';
  const x = (d.feed || []).find(x => x && side(x) && !x.catchup && Math.abs(x.d) >= 0.05);
  if (!x) return '';
  const n = feedNote(x), up = x.d > 0, clk = clockQ(x.clk);
  return `<div class="sb-r4"><b class="${up ? 'up' : 'dn'} nw">${up ? '▲ +' : '▼ −'}${f1(Math.abs(x.d))}</b><b class="${side(x) === 'mine' ? 'cme' : 'copp'} nw">${esc(x.n)}</b><span class="sb-play ell${n && n.note ? ' mut' : ''}"${n ? ` title="${esc(n.tip)}"` : ''}>${n ? esc(n.txt) : ''}</span>${clk ? `<span class="mut nw">${esc(clk)}</span>` : ''}</div>`;
}
// The header's week: the NFL week (snap.week), and "Weeks 14-15 · week 1 of 2" for a matchup that spans several weeks.
const mpOf = d => d.matchupPeriod ?? d.week;
function wkLabel(d) {
  const w = d.mpWeeks;
  return Array.isArray(w) && w.length > 1 ? `Weeks ${w[0]}-${w[w.length - 1]} · week ${Math.max(1, w.indexOf(d.week) + 1)} of ${w.length}` : `Week ${d.week}`;
}
// The week switcher beside the header's week (snap.weekNav = { cur, next }): one button that goes to next week, and from there back to
// the current one. The main process answers with snapshots of that week (snap.ahead) once it has read it; until then the button rests.
let wkBusy = 0;
export function weekNavOf(d) {
  const n = d && d.weekNav;
  if (!n || !Number.isInteger(n.cur) || !Number.isInteger(n.next) || !d.week) return null;
  return d.ahead ? { to: n.cur, text: `‹ Week ${n.cur}`, tip: `Back to this week (Week ${n.cur})` } : { to: n.next, text: `Week ${n.next} ›`, tip: `Look ahead to next week (Week ${n.next}): lineups, projections and free agents` };
}
function renderWeekNav(d) {
  const b = $('wkNav'), v = weekNavOf(d);
  if (!b) return;
  b.hidden = !v;
  if (!v) return;
  if (b.dataset.wk !== String(v.to)) wkBusy = 0;   // the week on screen changed: the switch has landed
  b.textContent = v.text; b.title = v.tip; b.setAttribute('aria-label', v.tip); b.dataset.wk = String(v.to);
  b.disabled = Date.now() - wkBusy < 8000;
  b.onclick = () => { wkBusy = Date.now(); b.disabled = true; setTimeout(() => { if (Date.now() - wkBusy >= 8000) b.disabled = false; }, 8100); window.fl.week(v.to); };
}
// The scorebug's title: the playoff round of the matchup (snap.round: 'Quarterfinal' … 'Championship', 'Consolation') beside the week,
// and "Season over" once ESPN has moved past the league's last week (snap.seasonOver: the game shown is the last one, with its final).
const titleOf = d => `${d.seasonOver ? 'Season over · ' : ''}${d.ahead ? 'Next week · ' : ''}${d.round ? `${d.round} · ` : ''}${wkLabel(d)}`;
const champH = d => { const Z = d.season, c = d.seasonOver && Z && Z.complete && Z.bracket && Z.names ? Z.names[Z.bracket.champ] : null; return c ? `<span class="sb-wk">Champion: <b>${esc(c)}</b> 🏆</span>` : ''; };
/* The scorebug: about 160 px. Row 1 state and week; row 2 the two scores and the live margin between them;
   row 3 what each side has left and one projected number per side (liveproj's rule, ESPN's and the market's own numbers in its popover);
   then the win-chance bar (ESPN's number, the app's model as a tick); last row the newest point change of this matchup with its game clock (absent until something happens). Once it scrolls away, a one-line
   copy (.sbmini) stays under the header (see stickHero). */
function renderHero() {
  const d = S, el = $('hero');
  if (!d.me) { setH(el, emptyHero(d)); el.classList.remove('sb'); return; }
  el.classList.add('sb');
  const me = d.me, op = d.op, mine = !viewingOther(d), all = [...me.S, ...op.S];
  const anyLive = all.some(x => x.g.state === 'LIVE');
  const allDone = !(d.weeksLeft > 0) && all.length > 0 && all.every(x => x.g.state === 'FINAL' || x.g.state === 'BYE');   // a two-week matchup is not over after its first week
  // between game windows (some starters done, some still to play, none live) the matchup is in progress, not upcoming
  const begun = all.some(x => x.g.state === 'FINAL');
  const pill = anyLive ? `<span class="pill"><i></i>LIVE</span>` : allDone ? `<span class="pill off"><i></i>FINAL</span>` : `<span class="pill off"><i></i>${begun ? 'IN PROGRESS' : 'UPCOMING'}</span>`;
  const logo = t => { const ini = esc((t.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()); return t.logo ? `<img src="${esc(t.logo)}" alt="" data-ini="${ini}" data-cls="ph ini">` : `<div class="ph ini" aria-hidden="true">${ini}</div>`; };
  const rec = t => `${esc(t.rec)}${t.streak ? ` · <span class="${String(t.streak)[0] === 'W' ? 'up' : 'dn'}">${esc(t.streak)}</span>` : ''}`;
  const sc = scorePair(me.act, op.act), lead = sc.lead >= 0, a = esc(me.name), b = esc(op.name);
  const pp = scorePair(proj(me), proj(op)), started = anyLive || begun || Math.abs(me.act) + Math.abs(op.act) > 0;
  // No margin pill between the scores: the two scores and the projected margin in row 3 say it. The words stay for screen readers.
  // Every margin is the difference of the two numbers printed beside it, and "tied" means tied to the cent (scorePair; RG-02).
  const ldr = sc.lead > 0 ? me.name : op.name;
  const mgSay = !started ? `Projected margin ${pp.lead >= 0 ? '+' : '−'}${pp.m}`
    : sc.tie ? (allDone ? 'Final, tied' : 'Tied')
    : mine ? `${allDone ? (sc.lead > 0 ? 'Won' : 'Lost') : (sc.lead > 0 ? 'Leading' : 'Trailing')} by ${sc.m}`
    : `${ldr} ${allDone ? 'won' : 'leads'} by ${sc.m}`;
  // win chances through the app's percent rule, never 0% or 100% while the matchup is open (wpPct; RG-04)
  const wp0 = me.winProb != null ? me.winProb : null, w = wp0 != null ? wpPct(wp0, allDone) : null, wo = wp0 != null ? wpPct(1 - wp0, allDone) : null;
  // Win chance: one full-width bar (my share in my colour, the opponent's in theirs). The number is ESPN's and says so; the tick is the
  // app's own model (snap.wp, the two teams' projected totals and their spread), named, only while the matchup is still open.
  const mw = !allDone && typeof d.wp === 'number' && isFinite(d.wp) ? wpPct(d.wp, false) : null;
  const wc = w == null ? '' : `<div class="sb-wp"><span class="sb-wpl">${termH('Win chance', `ESPN's chance to win for ${mine ? 'you' : me.name}: ${w}, ${mine ? 'your opponent' : op.name} ${wo}.${mw != null ? ` The tick on the bar is Fantasy Live's own model: ${mw}.` : ''} Select the bar for the chart.`, 'sb-wl')} <b class="cme">${w}</b> <span class="sb-src">ESPN</span>${mw != null ? `<span class="sb-mdl"><span class="sb-src">MODEL</span> <b>${mw}</b></span>` : ''}</span><button class="sb-wpb" id="tWP" aria-expanded="${showWP}" aria-controls="wpcv" aria-label="${showWP ? 'Hide' : 'Show'} the win chance chart" title="${showWP ? 'Hide' : 'Show'} the win chance chart"><span class="wpbar"><i style="width:${wpW(wp0)}%"></i>${mw != null ? `<u style="left:${wpW(d.wp)}%"></u>` : ''}</span></button><b class="copp sb-wpo">${wo}</b></div>`;
  // DC-14: once the matchup is over the row says the result, not a chance ("Won by 4.2", the winner's colour), and the bench check's
  // one number when the whole roster is final (bench.js has the details in the Lineups card)
  const resW = sc.tie ? 'Tied' : mine ? `${sc.lead > 0 ? 'Won' : 'Lost'} by ${sc.m}` : `${esc(ldr)} won by ${sc.m}`;
  const bl = allDone ? bestLineup(me.S, me.bn) : null, blT = bl && bl.left > 0 ? scorePair(bl.best, bl.scored) : null;
  const res = allDone ? `<div class="sb-res"><span class="sb-src">RESULT</span><b class="${sc.tie ? '' : sc.lead > 0 ? 'cme' : 'copp'}">${resW}</b>${blT ? `<span class="mut ell">Best lineup ${blT.a}: <b class="bnr-left">${blT.m}</b> left on the bench</span>` : bl ? `<span class="mut ell">Best possible lineup started</span>` : ''}</div>` : '';
  const pjLbl = tableH('Projected', projSpec(me, op, mine ? 'You' : me.name, mine ? 'Opponent' : op.name), 'sb-pjl');
  const pj = allDone ? `<span class="sb-pj"></span>` : `<span class="sb-pj">${pjLbl} <b>${pp.a}</b> – <b>${pp.b}</b> <span class="${pp.lead >= 0 ? 'up' : 'dn'}">(${pp.lead >= 0 ? '+' : '−'}${pp.m})</span></span>`;
  const mini = `<div class="sbmini" aria-hidden="true">${pill}<b class="ell">${a}</b><b class="sb-ms">${sc.a}</b><span class="sb-mdash mut">–</span><b class="sb-ms">${sc.b}</b><b class="ell">${b}</b>${allDone ? `<span class="sb-mw"><b class="${sc.tie ? '' : sc.lead > 0 ? 'cme' : 'copp'}">${resW}</b></span>` : w != null ? `<span class="sb-mw"><span class="mut">Win</span> <b class="cme">${w}</b></span>` : ''}</div>`;
  setH(el, `
    <h1 class="vh">${a} vs ${b}, ${esc(titleOf(d))}</h1>
    <div class="sb-r1">${pill}<span class="sb-wk">${esc(titleOf(d))}</span>${champH(d)}</div>
    <div class="sb-r2">
      <div class="sb-tm">${logo(me)}<div class="tmb"><div class="nm">${a}</div><div class="rc">${rec(me)}</div></div><span class="sb-sc ${lead ? 'lead' : 'trail'} cme-u">${sc.a}</span></div>
      <div class="sb-mid"><span class="vh" role="status">${esc(mgSay)}</span></div>
      <div class="sb-tm r">${logo(op)}<div class="tmb"><div class="nm">${b}</div><div class="rc">${rec(op)}</div></div><span class="sb-sc ${lead ? 'trail' : 'lead'} copp-u">${sc.b}</span></div>
    </div>
    <div class="sb-r3"><span class="sb-lf">${left(me)}</span>${pj}<span class="sb-lf r">${left(op)}</span></div>
    ${allDone ? res : wc}
    ${lastChange(d)}
    ${showWP && w != null && !allDone ? '<div id="wpcv"></div>' : ''}
    ${mini}`);
  drawWP();
  stickHero();
}
// The one-line copy of the scorebug shows under the header once the scorebug has scrolled away (Matchup only).
let sbLW = '';
export function stickHero() {
  const el = $('hero'), on = !!el && view === 'match' && el.classList.contains('sb') && el.getClientRects().length > 0;
  const r = on ? el.getBoundingClientRect() : null, hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hh')) || 51;
  // hysteresis: in once the scores are under the header, out once they are back in view
  const stuck = document.body.classList.contains('sbstuck'), s = on && (stuck ? r.bottom < hh + 72 : r.bottom < hh + 40);
  // where the one-line copy goes (the scorebug's own left edge and width); written only when it changes, so a scroll restyles nothing
  const lw = r ? `${Math.round(r.left)}|${Math.round(r.width)}` : sbLW;
  if (lw !== sbLW) { sbLW = lw; document.documentElement.style.setProperty('--sb-l', Math.round(r.left) + 'px'); document.documentElement.style.setProperty('--sb-w', Math.round(r.width) + 'px'); }
  if (s !== stuck) document.body.classList.toggle('sbstuck', s);
}

const ord = x => ({ LIVE: 0, PRE: 1, FINAL: 2, BYE: 3 }[x.g.state] ?? 4);
// Every starter of both teams is done (final or on bye): the matchup is decided and nothing is "needed" any more.
const matchupDone = d => { const all = [...d.me.S, ...d.op.S]; return !(d.weeksLeft > 0) && all.length > 0 && all.every(x => x.g.state === 'FINAL' || x.g.state === 'BYE'); };
// "Final: you won by 12.3" (escaped html; team names when another matchup is being viewed)
function resultText(d) {
  const sc = scorePair(d.me.act, d.op.act), a = esc(d.me.name), b = esc(d.op.name);
  return sc.tie ? 'Final: tied'
    : !viewingOther(d) ? `Final: you ${sc.lead > 0 ? 'won' : 'lost'} by ${sc.m}` : `Final: ${sc.lead > 0 ? a : b} beat ${sc.lead > 0 ? b : a} by ${sc.m}`;
}

// A lineup alert arrives as data ({ lvl, kind, n, slot, ... }, see the SNAPSHOT CONTRACT in main.js), never as HTML: the sentence is
// written here and every string from ESPN goes through esc(). An unknown kind shows nothing.
const alNum = x => (Number.isFinite(Number(x)) ? f1(Number(x)) : '–');
export function alertH(a) {
  if (!a || typeof a !== 'object') return '';
  const n = `<b>${esc(a.n)}</b>`;
  const t = a.kind === 'bye' || a.kind === 'out' ? `${n}${a.slot ? ` (${esc(a.slot)})` : ''} is ${a.kind === 'bye' ? 'on bye' : 'OUT'} and in your lineup: swap in someone who hasn't played yet.`
    : a.kind === 'swap' ? `Start ${n} (proj ${alNum(a.pts)}) over <b>${esc(a.over)}</b> (proj ${alNum(a.overPts)})${a.slot ? ` at ${esc(a.slot)}` : ''}: +${alNum(a.d)}. Neither has kicked off.${swapMktNote(a)}`
    : a.kind === 'mktswap' ? mktSwapText(a)
    : a.kind === 'inj' ? `${n} is listed ${esc(String(a.inj || '').replace(/_/g, ' ').toLowerCase())}. Check the inactives about 90 minutes before kickoff.`
    : a.kind === 'empty' ? `Your ${a.slot ? `<b>${esc(a.slot)}</b> ` : ''}slot is empty and scores nothing.${a.n ? ` Start ${n} (${alNum(a.pts)}) there.` : ''}` : '';
  return t ? `<div class="al ${a.lvl === 'red' ? 'red' : 'warn'}">${t}</div>` : '';
}
function renderInsights() {
  const d = S;
  if (!d.me) { setH($('insights'), ''); setH($('swings'), ''); return; }
  const mine = !viewingOther(d);
  const games = Object.fromEntries((d.games || []).map(g => [g.id, g]));
  const bg = Object.values(d.byGame || {}).map(x => ({ ...x, g: games[x.gid] })).filter(x => x.g && x.g.state !== 'post' && Math.abs(x.net) > 0.3);
  const lbl = g => esc(`${g.away.ab} @ ${g.home.ab}`);
  const roots = bg.filter(x => x.net > 0).sort((a, b) => b.net - a.net).slice(0, 3);
  const sweats = bg.filter(x => x.net < 0).sort((a, b) => a.net - b.net).slice(0, 3);
  const pp = scorePair(proj(d.me), proj(d.op)), done = matchupDone(d);   // the margin of the projected totals the scorebug prints
  let html = `<div class="h"><span>${done ? 'Result' : mine ? 'What you need' : 'What this team needs'}</span></div><div class="ins">`;
  const who = mine ? 'You need' : `${esc(d.me.name)} needs`;
  if (done) { const sc = scorePair(d.me.act, d.op.act); html += `<div class="al ${sc.lead > 0 ? 'good' : sc.lead < 0 ? 'warn' : ''}"><b>${resultText(d)}</b>, ${sc.a} to ${sc.b}. Every player in this matchup has finished.</div>`; }   // nothing is needed once it is over
  else {
    html += pp.lead < 0 ? `<div class="al warn">${who} <b>${pp.m}</b> more points than projected.</div>` : `<div class="al good">${mine ? 'Projected' : esc(d.me.name) + ' projected'} to win by <b>${pp.m}</b>.</div>`;
  }
  html += `</div>`;
  if (roots.length || sweats.length) {
    html += `<div class="h" style="margin-top:14px"><span>Games with the most points left</span><span class="sm hsub">${mine ? 'your points left minus theirs' : `${esc(d.me.name)} points left minus ${esc(d.op.name)}'s`}</span></div>`;
    html += [...roots, ...sweats].map(x => `<div class="root"><span><b>${lbl(x.g)}</b> <span class="mut sm">${esc(x.g.state === 'in' ? clockQ(x.g.detail) : new Date(x.g.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}</span><br><span class="sm mut">${x.me.map(p => esc(p.n)).join(', ') || '—'} <span class="dim">vs</span> ${x.op.map(p => esc(p.n)).join(', ') || '—'}</span></span><b class="${x.net > 0 ? 'up' : 'dn'}">${x.net > 0 ? '+' : ''}${f1(x.net)}</b></div>`).join('');
  }
  setH($('insights'), html);
  // "Who swings it": per player with points still to come, this team's win chance after his quiet game (P10) and his big one (P90),
  // everyone else as projected. The app's own model (gameday.js swingRows, the curve behind the MODEL tick in the scorebug), named.
  const sw = done ? { rows: [] } : swingRows(d.me, d.op), p100 = v => Math.round(v * 100);
  const swRow = r => {
    const x = r.x, a = Math.min(r.lo, r.hi), b = Math.max(r.lo, r.hi), mineP = r.who === 'me';
    return `<tr><td>${x.head ? `<img class="hs" src="${esc(x.head)}" alt="">` : ''}<span class="who ${mineP ? 'cme' : 'copp'}">${mineP ? (mine ? 'YOU' : 'TEAM') : 'OPP'}</span> <b>${esc(x.n)}</b> <span class="mut sm">${esc(x.pos)} · ${esc(x.g.vs)} · ${x.g.state === 'LIVE' ? esc(clockQ(x.g.clock || 'live')) : esc(x.g.kick)}</span></td><td class="r swc"><span class="swg" title="${esc(`${mine ? 'Your' : d.me.name + "'s"} win chance: ${wpPct(r.lo, false)} if ${x.n} has a quiet game, ${wpPct(r.hi, false)} if he has a big one`)}"><b class="${r.lo < r.hi ? 'dn' : 'up'}">${wpPct(r.lo, false)}</b><span class="swb" aria-hidden="true"><i style="left:${p100(a)}%;width:${Math.max(1, p100(b) - p100(a))}%"></i>${sw.base != null ? `<u style="left:${p100(sw.base)}%"></u>` : ''}</span><b class="${r.hi > r.lo ? 'up' : 'dn'}">${wpPct(r.hi, false)}</b></span></td></tr>`;
  };
  setH($('swings'), `<div class="h"><span>Who swings it</span><span class="sm hsub">${termH('win chance', `${mine ? 'Your' : d.me.name + "'s"} chance to win if this one player has a quiet game (left, his low end) or a big one (right, his high end) and everyone else scores as projected. Fantasy Live's model, not ESPN's and not a market.`)} · quiet game / big game · model</span></div>${sw.rows.length ? `<table class="pr swt">${sw.rows.map(swRow).join('')}</table>` : `<div class="mut">Nothing left to play.</div>`}`);
}

// fantasy team avatar (ESPN logo, or initials when a team has none)
const teamLogo = t => { const ini = esc(((t && t.name) || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()); return t && t.logo ? `<img class="tlg" src="${esc(t.logo)}" alt="" data-ini="${ini}" data-cls="tlg ini">` : `<span class="tlg ini" aria-hidden="true">${ini}</span>`; };
function renderLeague() {
  const d = S;
  if (!d.league) { setH($('standings'), ''); return; }
  const byId = {}; for (const m of d.league) { byId[m.h.id] = m.h; byId[m.a.id] = m.a; }
  // DC-07: after the regular season this card has nothing to say (the Season tab has the bracket): it is hidden, not a dead sentence
  const wl = $('w-lg'); if (wl) wl.classList.toggle('wdg-off', !!d.standingsOff);
  if (d.standingsOff) { setH($('standings'), ''); return; }
  // records as W-L, with -T only when there is a tie
  const rec = (w, l, t) => w == null ? '–' : `${w}-${l}${t > 0 ? '-' + t : ''}`;
  setH($('standings'), `<div class="h"><span>Standings if this week plays out</span><span class="sm hsub">${d.playoff ? `top ${d.playoff} make it · ` : ''}ties broken by points for</span></div><table class="stbl stw"><colgroup><col class="c-n"><col><col class="c-r"><col class="c-r"><col class="c-p"><col class="c-p"></colgroup><thead><tr><th>#</th><th>Team</th><th class="r"${mpOf(d) > 1 ? ` title="Record after matchup ${mpOf(d) - 1}"` : ''}>Now</th><th class="r" title="${mpOf(d) ? `Record if matchup ${mpOf(d)} ends as projected` : 'Projected record'}">Proj</th><th class="r" title="PF with this week's projection added">PF</th><th class="r" title="PA with this week's projection added">PA</th></tr></thead><tbody>${d.standings.map((r, i) => `<tr class="${r.id === d.myId ? 'me-row' : ''} ${i === d.playoff - 1 ? 'cut' : ''}"><td>${i + 1}</td><td><span class="tnm">${teamLogo(byId[r.id] || r)}<span class="ell">${esc(r.name)}</span></span></td><td class="r mut nw">${rec(r.w, r.l, r.t)}</td><td class="r nw"><b>${rec(r.pw, r.pl, r.pt)}</b></td><td class="r">${fmt0(r.pf)}</td><td class="r mut">${fmt0(r.pa)}</td></tr>`).join('')}</tbody></table>`);
}

/* ---------- head-to-head lineup ---------- */
// Lineup rows in this slot order; a slot label not listed here (an unknown ESPN slot, "Slot 24") follows at the end, never dropped.
const SLOT_ORD = ['QB', 'TQB', 'RB', 'RB/WR', 'WR', 'WR/TE', 'TE', 'FLEX', 'OP', 'DT', 'DE', 'DL', 'LB', 'CB', 'S', 'DB', 'DP', 'D/ST', 'K', 'P', 'HC'];
const slotOrder = (a, b) => [...SLOT_ORD, ...[...new Set([...a, ...b].map(x => x.slotName))].filter(n => !SLOT_ORD.includes(n))];
export function mktTip(m) {
  const from = Array.isArray(m.coverage) ? m.coverage.filter(c => c.src === 'market').map(c => c.label) : m.cov || [];
  return `Kalshi props: ${from.join(', ') || 'none'}. Rest ESPN.`;
}
const BAND_TIP = 'P10–P90: 80% of simulated outcomes fall in this range';
function mktLine(x) {
  const m = x.mkt; if (!m) return '';
  return `<div class="sm cmk mkl" ${RB} data-mkp="${esc(x.id)}" title="${esc(mktTip(m))} Click for math.">Market ${f1(m.mean)}${m.quality === 'thin' ? `<i class="mtag thin" title="${THIN_TIP}">thin market</i>` : ''}</div><div class="sm dim">${termH('likely range', BAND_TIP, '', '', false)} ${f1(m.p10 ?? m.floor)}–${f1(m.p90 ?? m.ceil)}</div>`;
}
export function pts(x) {
  if (x.g.state === 'PRE') return `<span class="pts dim">–</span><div class="mut sm">Projected ${f1(x.proj)}</div>${mktLine(x)}`;
  if (x.g.state === 'BYE') return `<span class="pts dim">BYE</span>`;
  return `<span class="pts">${f1(x.act)}</span><div class="mut sm">${x.g.state === 'LIVE' ? 'Projected ' + f1(x.live) : 'final'}</div>${x.g.state === 'LIVE' ? mktLine(x) : ''}`;
}
export function gameOfAb(ab) { return (S.games || []).find(g => g.home.ab === ab || g.away.ab === ab); }
function phase(x) {
  const g0 = gameOfAb(x.g.ab), g = g0 && mg(g0);   // possession and red zone from the same source as the game card
  if (x.g.state === 'BYE' || !g) return x.g.state === 'BYE' ? { t: 'BYE', c: 'BYE' } : null;
  if (x.out && g.state === 'pre') return { t: 'OUT', c: 'OUT' };
  const sn = g.stName || '';
  if (/DELAY|SUSPENDED/.test(sn)) return { t: /RAIN|WEATHER/.test((g.stDesc || '') + sn) ? 'WEATHER DELAY' : 'DELAYED', c: 'OUT' };
  if (/POSTPONED|CANCELED/.test(sn)) return { t: 'POSTPONED', c: 'OUT' };
  if (g.state === 'post') return { t: 'FINAL', c: 'FINAL' };
  if (g.state === 'in') {
    if (g.half) return { t: 'HALFTIME', c: 'PRE' };
    if (/END_PERIOD/.test(sn)) return { t: 'END Q' + g.period, c: 'PRE' };
    const tid = g.home.ab === x.g.ab ? g.home.id : g.away.id, has = g.sit && g.sit.poss != null && g.sit.poss !== '', off = has && String(g.sit.poss) === String(tid);
    if (x.pos === 'K') return { t: 'PLAYING', c: 'LIVE' };
    if (x.pos === 'D/ST') return has ? (off ? { t: 'SIDELINE', c: 'LIVE' } : { t: 'ON FIELD', c: 'FIELD' }) : { t: 'PLAYING', c: 'LIVE' };
    if (!has) return { t: 'PLAYING', c: 'LIVE' };
    return off ? (g.sit.red ? { t: 'RED ZONE', c: 'RZ' } : { t: 'ON FIELD', c: 'FIELD' }) : { t: 'SIDELINE', c: 'LIVE' };
  }
  const m = (new Date(g.date).getTime() - Date.now()) / 60000;
  if (m <= 0) return { t: 'KICKOFF', c: 'PRE' };   // not started yet: neutral, never the on-field warning colour
  if (m <= 8) return { t: 'ANTHEM', c: 'PRE' };
  if (m <= 60) return { t: 'WARMING UP', c: 'PRE' };
  if (m <= 90) return { t: 'LOCKER ROOM', c: 'PRE' };
  if (m <= 120) return { t: 'AT STADIUM', c: 'PRE' };
  if (m <= 150) return { t: 'BUS TO STADIUM', c: 'PRE' };
  return null;
}
export function stat(x) {
  const ph = phase(x);
  const when = x.g.state === 'PRE' ? x.g.kick : x.g.state === 'LIVE' ? clockQ(x.g.clock || 'live') : x.g.state === 'FINAL' ? 'Final' : '';
  const chip = ph ? `<span class="chip ${ph.c}">${ph.t}</span>` : '';
  const brk = x.brk && x.g.state !== 'PRE' ? `<div class="bl2">${esc(x.brk.head)}</div><div class="brk">${x.brk.items.map(i => `<span class="${i.pts > 0 ? 'up' : i.pts < 0 ? 'dn' : 'mut'}">${esc(i.text ?? i.l)} ${i.pts > 0 ? '+' : ''}${(Math.round(i.pts * 10) / 10)}</span>`).join('')}</div>` : '';
  return `${chip}<span class="mut sm">${esc(x.g.vs)} · ${esc(when)}</span>${brk || (x.box && x.box.line ? `<div class="bl2">${esc(x.box.line)}</div>` : '')}`;
}
// One lineup row side, 44 px: line 1 name, position · team, injury, a 6 px state dot, the opponent and the game clock (the clock never
// shrinks; when the line is too narrow the opponent drops out whole, then the name is cut); line 2 the stat line (one line,
// cut with an ellipsis, the whole of it in the tooltip). The state words (red zone, on field, ...) stay in the dot's label and tooltip;
// words that change what the reader must do (OUT, BYE, delays) stay visible.
const LOUD = new Set(['OUT', 'BYE', 'DELAYED', 'WEATHER DELAY', 'POSTPONED']);
function rowWho(x) {
  const ph = phase(x), when = x.g.state === 'PRE' ? x.g.kick : x.g.state === 'LIVE' ? clockQ(x.g.clock || 'live') : x.g.state === 'FINAL' ? 'Final' : '';
  const word = ph ? ph.t : x.g.state === 'LIVE' ? 'playing' : x.g.state === 'PRE' ? 'yet to play' : x.g.state === 'FINAL' ? 'final' : '';
  const bye = x.g.state === 'BYE';   // a bye says so once, in its chip (no dot, no "bye" opponent, a dash for points)
  const dc = ph ? ph.c : x.g.state, dot = bye || (x.g.state === 'FINAL' && (!ph || ph.c === 'FINAL')) ? '' : `<i class="sdot ${esc(dc)}" role="img" aria-label="${esc(word)}" title="${esc(word)}"></i>`;
  const loud = ph && LOUD.has(ph.t) ? `<span class="chip ${esc(ph.c)}">${esc(ph.t)}</span>` : '';
  const line = x.brk && x.g.state !== 'PRE' ? x.brk.head : x.box && x.box.line ? x.box.line : '';
  const full = x.brk && x.g.state !== 'PRE' ? `${x.brk.head}: ${x.brk.items.map(i => `${i.text ?? i.l} ${i.pts > 0 ? '+' : ''}${Math.round(i.pts * 10) / 10}`).join(', ')}` : line;
  return `<div class="lr1"><span class="lnk ell" ${RB} data-pid="${esc(x.id)}"><b>${esc(x.n)}</b></span><span class="lr-t">${esc(x.pos)} · ${esc(x.g.ab)}</span>${x.inj && x.inj !== 'ACTIVE' ? `<span class="inj" title="${esc(String(x.inj).replace(/_/g, ' ').toLowerCase())}">${esc(x.inj[0])}</span>` : ''}${loud}${dot}${bye ? '' : `<span class="lr-o">&#8203;<span class="lr-c">${esc(x.g.vs)}${when ? ' ·' : ''}</span></span>${when ? `<span class="lr-k" title="${esc(x.g.vs)}">${esc(when)}</span>` : ''}`}</div>
    <div class="lr2 ell"${full ? ` title="${esc(full)}"` : ''}>${esc(line) || '&nbsp;'}</div>`;
}
// points (18 px) and one secondary number under them: "proj 17.0" before and during the game, nothing once final. When a market projection
// exists, "proj" opens one popover with the market number, its likely range and whether it is thin (one tab stop per player).
// The table behind "proj": ESPN, the market and the likely range, as so far / rest of game / total once the game is on.
// With a weather factor (player.wx) the ESPN line is shown as ESPN's own number and, under it, the number the app counts.
const DONE_TIP = "Market: every Kalshi price for more from him is at the floor, so only his points so far are counted. A reading of the market, not injury news.";
function projTable(x, p, m) {
  const live = x.g.state === 'LIVE', w = x.wx, tag = m && m.quality === 'thin' ? 'thin' : '';
  const rng = m ? `${f1(m.p10 ?? m.floor)}–${f1(m.p90 ?? m.ceil)}` : '';
  const from = m ? (Array.isArray(m.coverage) ? m.coverage.filter(c => c.src === 'market').map(c => c.label) : m.cov || []) : [];
  // the market prices nothing more for him (player.done, LD-01): only his points so far count; a market reading, not injury news
  const notes = [...(x.done === 'market' ? [DONE_TIP] : []), ...(w ? [`Weather: ${wxWord(w.k)} takes ${wxPct(w.m)} for a ${x.pos}, applied to ESPN's projection${m ? ' only; the market number is not adjusted' : ''} (${WX_SRC}).`] : []),
    ...(m ? [`Market: Kalshi props (${from.join(', ')}), everything else from ESPN.${tag ? ' Thin: few or wide prices.' : ''}`, 'Likely range: 80% of simulated outcomes (P10–P90).'] : [])];
  const wl = x.done === 'market' ? 'Counted' : w ? 'ESPN + weather' : 'ESPN';
  return live
    ? { cols: ['So far', 'Rest', 'Total'], rows: [{ l: wl, c: [f1(x.act), f1(p - x.act), f1(p)] }, ...(m ? [{ l: 'Market', k: 'pt-mk', tag, c: [f1(x.act), f1(Math.max(0, m.mean - x.act)), f1(m.mean)] }, { l: 'Likely range', k: 'pt-rg', c: ['', '', rng] }] : [])], notes }
    : { cols: ['Projected'], rows: [{ l: 'ESPN', c: [f1(x.proj)] }, ...(w ? [{ l: `With ${wxWord(w.k)} ${wxPct(w.m)}`, c: [f1(p)] }] : []), ...(m ? [{ l: 'Market', k: 'pt-mk', tag, c: [f1(m.mean)] }, { l: 'Likely range', k: 'pt-rg', c: [rng] }] : [])], notes };
}
function rowPts(x) {
  if (x.g.state === 'BYE') return `<span class="pts dim" title="Bye week: no game">–</span>`;
  const p = x.g.state === 'PRE' ? (x.wx ? x.live : x.proj) : x.live, m = x.g.state !== 'FINAL' && x.mkt;
  const sec = x.g.state === 'FINAL' ? '' : m || x.wx || x.done ? tableH(`proj ${f1(p)}`, projTable(x, p, m || null), 'lr-p lr-pm' + (x.wx ? ' lr-wx' : '') + (x.done ? ' lr-done' : '')) : `<span class="lr-p">proj ${f1(p)}</span>`;
  return `<span class="pts${x.g.state === 'PRE' ? ' dim' : ''}">${x.g.state === 'PRE' ? '–' : f1(x.act)}</span>${sec}`;
}
function pcell(x, right) {
  if (!x) return `<td class="pc2 ${right ? 'rt' : ''}"><span class="dim">—</span></td><td class="pp ${right ? 'lt' : ''}"></td>`;
  const img = x.head ? `<img class="hs2" src="${esc(x.head)}" alt="" data-pid="${esc(x.id)}">` : `<div class="hs2 ph2" aria-hidden="true"></div>`;
  return right ? `<td class="pp lt">${rowPts(x)}</td><td class="pc2 rt"><div class="cell r">${img}<div class="lrb">${rowWho(x)}</div></div></td>` : `<td class="pc2"><div class="cell">${img}<div class="lrb">${rowWho(x)}</div></div></td><td class="pp">${rowPts(x)}</td>`;
}
function pairs(a, b, slots) {
  const rows = [];
  for (const sl of slots) {
    const A = a.filter(x => x.slotName === sl), B = b.filter(x => x.slotName === sl);
    for (let i = 0; i < Math.max(A.length, B.length); i++) rows.push([sl, A[i], B[i]]);
  }
  return rows;
}
function renderH2H() {
  const el = $('h2h');
  if (!S.me) { setH(el, ''); return; }
  // lineup advice (a starter on bye or out, a better start, an injury tag) is about my lineup only and comes first: it must be seen
  const al = !viewingOther(S) && !matchupDone(S) ? (Array.isArray(S.alerts) ? S.alerts : []).map(alertH).join('') : '';
  const bnr = benchH(S);   // points left on the bench, once every player of this team is final (bench.js)
  setH(el, bnr + (al ? `<div class="lnal ins">${al}</div>` : '') + `<div class="h"><span>Lineups</span></div>` + h2hTable(S.me, S.op, showBench) + `<div style="text-align:center;margin-top:8px"><button class="seg" id="tBench">${showBench ? 'Hide bench' : 'Show bench'}</button>${compareBtnH(S)}</div>`);
  $('tBench').onclick = () => { showBench = !showBench; renderH2H(); };
}
function h2hTable(me, op, bench) {
  const rows = pairs(me.S, op.S, slotOrder(me.S, op.S));
  const cls = x => { const p = x && phase(x); return p && p.c === 'RZ' ? 'rz' : p && p.c === 'FIELD' ? 'of' : ''; };
  const row = ([sl, a, b], bench) => `<tr class="${a && a.g.state === 'LIVE' || b && b.g.state === 'LIVE' ? 'lv' : ''}">${pcell(a, false).replace('<td class="pc2', `<td class="${cls(a)} pc2`)}<td class="sl">${esc(bench ? 'BN' : sl)}</td>${pcell(b, true).replace('<td class="pc2', `<td class="${cls(b)} pc2`)}</tr>`;
  const bn = [];
  const A = [...(me.bn || [])].sort((x, y) => y.live - x.live), B = [...(op.bn || [])].sort((x, y) => y.live - x.live);
  for (let i = 0; i < Math.max(A.length, B.length); i++) bn.push(['BN', A[i], B[i]]);
  return `<table class="h2h"><thead><tr><th>${esc(me.name)}</th><th class="pp">pts</th><th class="sl"><span class="vh">Slot</span></th><th class="pp lt">pts</th><th class="rt">${esc(op.name)}</th></tr></thead><tbody>
    ${rows.map(r => row(r)).join('')}
    <tr class="tot"><td><b>Total</b> <span class="mut sm">Projected ${f1(proj(me))}</span></td><td class="pp"><span class="pts big2">${f1(me.act)}</span></td><td class="sl"></td><td class="pp lt"><span class="pts big2">${f1(op.act)}</span></td><td class="rt"><span class="mut sm">Projected ${f1(proj(op))}</span> <b>Total</b></td></tr>
    ${bench ? bn.map(r => row(r, true)).join('') : ''}
    </tbody></table>`;
}

/* ---------- ESPN win-probability chart ---------- */
// The crosshair is part of the chart markup and its position is a time, so the same patch that grows the axis moves it:
// nothing is rebuilt per snapshot and the tooltip stays on the moment the reader is pointing at.
const WP_GAP = 150000, WP_DAY_SPAN = 20 * 3.6e6;
// Where the line breaks: a real gap (sleep, app closed), never the normal spacing of the samples. Older history is thinned to one point
// every couple of minutes, so a gap only counts when it is over WP_GAP and over three times the usual spacing of the samples around it.
export function wpBreaks(h) {
  const g = h.map((p, i) => (i ? p.t - h[i - 1].t : 0));
  return h.map((_, i) => {
    if (!i) return true;
    if (g[i] <= WP_GAP) return false;
    const near = []; for (let j = Math.max(1, i - 6); j <= Math.min(h.length - 1, i + 6); j++) if (j !== i) near.push(g[j]);
    near.sort((a, b) => a - b);
    return g[i] > 3 * (near.length ? near[near.length >> 1] : 0);
  });
}
let wpRange = 'ALL', wpHover = null, wpGeo = null, wpRaf = 0;
const wpAt = (pts, t) => { let v = null; for (const p of pts) { if (p[0] <= t) v = p[1]; else break; } return v; };
const cut = (t, n) => { const x = String(t || ''); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
function drawWP() {
  const wrap = $('wpcv'); if (!wrap || !S || !S.me) return;
  let h = (S.hist || []).filter(p => p.wp != null);
  const now = Date.now(), mine = !viewingOther(S);
  if (S.me.winProb != null) h = h.concat([{ t: now, wp: S.me.winProb, me: S.me.act, op: S.op.act }]);
  if (wpRange !== 'ALL') { const c = now - { '1H': 3.6e6, '3H': 3 * 3.6e6, '1D': 24 * 3.6e6 }[wpRange]; const b4 = h.filter(p => p.t < c).pop(); h = (b4 ? [{ ...b4, t: c }] : []).concat(h.filter(p => p.t >= c)); }
  const W = Math.max(300, wrap.clientWidth || 800), H = 150, pl = 38, pr = 128, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const t0 = h.length ? h[0].t : now - 60000, t1 = Math.max(now, t0 + 60000);
  const X = t => pl + iw * (t - t0) / (t1 - t0), Y = p => pt + ih * (1 - p);
  wpGeo = { W, pl, iw, t0, t1 };
  // a real gap (sleep, app closed): ESPN keeps no history of this number, so the last reading is carried across it as a thinner
  // dashed stretch. The line stays in one piece and still shows which part was read and which was not.
  const brk = wpBreaks(h);
  const step = f => h.map((p, i) => brk[i] ? `M${X(p.t)},${Y(f(p))}h.1` : `H${X(p.t)}V${Y(f(p))}`).join('');
  const carry = f => h.map((p, i) => i && brk[i] ? `M${X(h[i - 1].t)},${Y(f(h[i - 1]))}H${X(p.t)}V${Y(f(p))}` : '').join('');
  const gapP = (f, col) => { const d = carry(f); return d ? `<path class="wpgap" d="${d}" fill="none" stroke="${col}" stroke-width="1.6" stroke-dasharray="5 4" opacity=".7"/>` : ''; };
  const grid = [0, .5, 1].map(p => `<line x1="${pl}" x2="${pl + iw}" y1="${Y(p)}" y2="${Y(p)}" ${p === .5 ? `stroke="${C('axis2')}"` : `stroke="${C('grid')}" stroke-dasharray="2 4"`}/><text x="${pl - 5}" y="${Y(p) + 4}" text-anchor="end" font-size="12" fill="${C('axis')}">${p * 100}%</text>`).join('');
  // over most of a day the axis names the day: "Thu 8 PM", not a row of clock times that look out of order
  const days = t1 - t0 > WP_DAY_SPAN, tickLbl = t => days ? new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric' }).replace(',', '') : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  let ticks = ''; for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; ticks += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" font-size="12" fill="${C('axis')}">${esc(tickLbl(t))}</text>`; }
  const ptsMe = h.map(p => [p.t, p.wp]), ptsOp = h.map(p => [p.t, 1 - p.wp]);
  // direct labels at the end of each line: who the line is, and where it stands now
  let ends = '';
  if (h.length) {
    const w = h[h.length - 1].wp; let ym = Y(w), yo = Y(1 - w);
    if (Math.abs(ym - yo) < 16) { const mid = (ym + yo) / 2, up = ym < yo ? -1 : 1; ym = mid + up * 8; yo = mid - up * 8; }
    const lab = (y, txt, col) => `<text x="${pl + iw + 10}" y="${y + 4}" font-size="12" font-weight="700" fill="${col}">${esc(txt)}</text>`;
    const dec = matchupDone(S);
    ends = lab(ym, `${mine ? 'You' : cut(S.me.name, 11)} ${wpPct(w, dec)}`, C('me')) + lab(yo, `${mine ? 'Opp' : cut(S.op.name, 11)} ${wpPct(1 - w, dec)}`, C('opp'));
  }
  let cross = '', tip = '';
  if (wpHover != null && h.length) {
    const t = Math.max(t0, Math.min(t1, wpHover)), x = X(t), rows = [[S.me.name, C('me'), wpAt(ptsMe, t)], [S.op.name, C('opp'), wpAt(ptsOp, t)]].filter(r => r[2] != null);
    let q = null; for (const p of h) { if (p.t <= t) q = p; else break; }
    cross = `<line class="hvx" x1="${x}" x2="${x}" y1="${pt}" y2="${pt + ih}" stroke="${C('mut')}" stroke-dasharray="3 3"/>` + rows.map(r => `<circle class="hvx" cx="${x}" cy="${Y(r[2])}" r="4.5" fill="${r[1]}" stroke="${C('ring')}" stroke-width="1.5"/>`).join('');
    const pos = x / W > 0.6 ? `right:${((1 - x / W) * 100).toFixed(2)}%;margin-right:12px` : `left:${(x / W * 100).toFixed(2)}%;margin-left:12px`;
    tip = `<div class="ctip" style="${pos};top:10px"><div class="mut">${esc(new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div>${rows.map(r => `<div><i style="background:${r[1]}"></i>${esc(r[0])} <b>${wpPct(r[2], matchupDone(S) && t >= h[h.length - 1].t)}</b></div>`).join('')}${q && q.me != null ? `<div class="mut">Score ${f1(q.me)} – ${f1(q.op)}</div>` : ''}</div>`;
  }
  setH(wrap, `<div class="segs wpr-segs">${['1H', '3H', '1D', 'ALL'].map(r => `<button class="seg wpr ${r === wpRange ? 'on' : ''}" data-r="${r}"${SEG(r === wpRange)}>${r}</button>`).join('')}</div>
    <div id="wpsvg" class="wpsvg"><svg class="chart-svg" style="height:${H}px" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Win chance over time for both teams">${grid}${ticks}
    <path d="${step(p => 1 - p.wp)}" fill="none" stroke="${C('opp')}" stroke-width="2" stroke-linecap="round"/><path d="${step(p => p.wp)}" fill="none" stroke="${C('me')}" stroke-width="2.6" stroke-linecap="round"/>${gapP(p => 1 - p.wp, C('opp'))}${gapP(p => p.wp, C('me'))}
    ${h.length ? `<circle cx="${X(t1)}" cy="${Y(h[h.length - 1].wp)}" r="4.5" fill="${C('me')}"/>` : ''}${ends}
    ${h.length < 3 ? `<text x="${pl + iw / 2}" y="${pt + 16}" text-anchor="middle" font-size="12" fill="${C('axis')}">Builds up while the app is open (ESPN updates its odds every few seconds)</text>` : ''}${cross}</svg>${tip}</div>`);
}
const schedWP = () => { if (!wpRaf) wpRaf = requestAnimationFrame(() => { wpRaf = 0; try { drawWP(); } catch (e) { logOnce('wp', e); } }); };

/* ---------- section nav under the hero: Lineups · Game · Markets · Props · League ---------- */
// Targets are found by id, so it works with any widget order the user dragged to. The current section is the one the reading line is in.
const SECS = [['w-h2h', 'Lineups'], ['w-market', 'Game'], ['mk-chart', 'Markets'], ['w-props', 'Props'], ['w-lg', 'League']];
let secOn = null, secRaf = 0, secLock = 0;   // secLock: after a click the pill stays on what was clicked until the scroll it started has stopped (each scroll event extends it)
const secLive = id => { const e = $(id); return e && e.getClientRects().length && e.offsetHeight > 20 ? e : null; };
function renderSecNav() {
  const el = $('secnav'); if (!el) return;
  const list = S && S.me ? SECS.filter(([id]) => secLive(id)) : [];
  if (!list.length) { setH(el, ''); return; }
  if (!list.some(x => x[0] === secOn)) secOn = list[0][0];
  setH(el, list.map(([id, lbl]) => `<button class="seg${id === secOn ? ' on' : ''}" data-sec="${id}"${id === secOn ? ' aria-current="true"' : ''}>${lbl}</button>`).join(''));
}
function spySections() {
  secRaf = 0;
  const nav = $('secnav'); if (!nav || !nav.firstChild || document.hidden || Date.now() < secLock) return;
  const line = nav.getBoundingClientRect().bottom + 24;
  // the section whose top is last above the reading line; "Markets" sits inside "Game", so the later start wins
  let best = null, bd = 1e9, bt = -1e9;
  for (const [id] of SECS) {
    const e = secLive(id); if (!e) continue;
    const r = e.getBoundingClientRect(), d = r.top <= line + 12 && r.bottom > line ? 0 : r.top > line ? r.top - line : 1e6 + line - r.bottom;
    if (d < bd || (d === 0 && bd === 0 && r.top > bt)) { bd = d; bt = r.top; best = id; }
  }
  if (best && best !== secOn) { secOn = best; renderSecNav(); }
}
export function initMatchup() {
  document.addEventListener('click', e => {
    if (e.target.closest('#tWP')) { showWP = !showWP; try { localStorage.setItem('showWP', showWP ? '1' : '0'); } catch {} try { renderHero(); } catch (er) { logOnce('hero', er); } return; }
    const r = e.target.closest('.wpr'); if (r) { wpRange = r.dataset.r; schedWP(); return; }
    const sc = e.target.closest('[data-sec]'); if (sc) { const t = $(sc.dataset.sec); if (t) { secOn = sc.dataset.sec; renderSecNav(); secLock = Date.now() + 500; t.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); } }
  });
  document.addEventListener('mousemove', e => {
    const svg = wpGeo && e.target.closest && e.target.closest('#wpsvg svg'); if (!svg) return;
    const r = svg.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width * wpGeo.W - wpGeo.pl) / wpGeo.iw;
    wpHover = wpGeo.t0 + Math.max(0, Math.min(1, f)) * (wpGeo.t1 - wpGeo.t0); schedWP();
  });
  document.addEventListener('mouseout', e => {
    if (wpHover == null || !e.target.closest || !e.target.closest('#wpsvg svg')) return;
    if (e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#wpsvg svg')) return;
    wpHover = null; schedWP();
  });
  window.addEventListener('resize', schedWP);
  // the strip has no visible scrollbar room: the wheel scrolls it sideways
  $('strip').addEventListener('wheel', e => { const s = $('strip'); if (s.scrollWidth > s.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { s.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  window.addEventListener('resize', () => { if (S) renderStrip(); });
  // checked on every scroll event (one rectangle read; no frame callback, which a window in the background may hold back)
  const sbCheck = () => { try { stickHero(); } catch (e) { logOnce('sticky', e); } };
  window.addEventListener('scroll', sbCheck, { passive: true }); window.addEventListener('resize', sbCheck);
  // Command center (styles.css, body.cmd): three columns that scroll on their own, from a window 1955 px wide at 100% text (1500 in full
  // screen), decided on window pixels so the preload's zoom steps cannot switch it off again as the window widens (RG-06; zoom.js cmdOn,
  // which also keeps it off while a large Text size leaves the columns too little room). Decided here, not in a media query, because full
  // screen counts.
  const cmdCheck = () => {
    const fs = (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) || (window.screen && window.innerHeight >= window.screen.height - 1 && window.innerWidth >= window.screen.width - 1);
    const zi = (window.fl && window.fl.zoomInfo && window.fl.zoomInfo()) || { z: 1, user: 1 };
    const on = cmdOn(window.innerWidth * zi.z, zi.user, fs);
    if (document.body.classList.contains('cmd') === on) return;
    document.body.classList.toggle('cmd', on);
    document.body.classList.remove('sbstuck');
    if (S) { try { render(); } catch (e) { logOnce('cmd', e); } }
  };
  window.addEventListener('resize', cmdCheck); cmdCheck();
  window.addEventListener('scroll', () => { if (Date.now() < secLock) { secLock = Date.now() + 250; return; } if (!secRaf) secRaf = requestAnimationFrame(spySections); }, { passive: true });
}

/* ---------- league strip: one row of matchup chips; select one to switch the whole Matchup page to it ---------- */
let pendingFocus = null, stripShown = null, stripLeg = true;   // stripLeg: the status legend is shown while the strip has room for it
const LEG_W = 230, LONG_NAME = 24;
export function focusTeam(tid) {
  pendingFocus = tid; setSelGame(null); showBench = false;
  setView('match'); window.fl.focus(tid); renderStrip(); window.scrollTo(0, 0);
}
// live / final / upcoming for one fantasy matchup, from the state of both rosters' games
function stripStatus(m) {
  const all = [...(m.h.S || []), ...(m.a.S || [])];
  if (all.some(x => x.g.state === 'LIVE')) return ['live', 'live'];
  if (!(S.weeksLeft > 0) && all.length && all.every(x => x.g.state === 'FINAL' || x.g.state === 'BYE')) return ['done', 'final'];
  return ['pre', 'upcoming'];
}
function renderStrip() {
  const el = $('strip'); if (!el) return;
  if (!S || !S.league) { setH(el, ''); return; }
  const fid = pendingFocus != null ? pendingFocus : (S.focusId || S.myId);
  if (pendingFocus != null && S.focusId === pendingFocus) pendingFocus = null;
  const has = m => m.h.id === S.myId || m.a.id === S.myId;
  const lg = [...S.league].sort((a, b) => has(b) - has(a));
  const chip = m => {
    const on = m.h.id === fid || m.a.id === fid, mine = has(m), [st, stTxt] = stripStatus(m);
    const [t1, t2] = mine && m.a.id === S.myId ? [m.a, m.h] : [m.h, m.a];   // my team is always the first row of my chip
    const tie = f1(t1.act) === f1(t2.act) && t1.act !== t2.act, sc = t => tie ? (Math.round(t.act * 100) / 100).toFixed(2) : f1(t.act);
    const w1 = t1.winProb != null ? t1.winProb : t2.winProb != null ? 1 - t2.winProb : null;
    // a very long name gives way to the team's abbreviation when it has one; the full names are always in the title and the label
    const shown = t => { const ab = t.ab || t.abbrev; return ab && String(t.name).length > LONG_NAME ? ab : t.name; };
    const row = (t, lead) => `<span class="mc-r${lead ? ' lead' : ''}"><span class="mc-n">${t.id === S.myId ? '<i class="mc-you">YOU</i>' : ''}<span class="ell">${esc(shown(t))}</span></span><b>${sc(t)}</b></span>`;
    const lead1 = t1.act >= t2.act;
    const wt = w1 != null ? wpPct(w1, st === 'done') : '';   // never 0% / 100% while the matchup is open (RG-04)
    const label = `${t1.name} ${sc(t1)}, ${t2.name} ${sc(t2)}, ${stTxt}${w1 != null ? `, win chance ${wt} for ${t1.name}` : ''}${mine ? ', your matchup' : ''}`;
    return `<button class="mc${on ? ' on' : ''}${mine ? ' mine' : ''}" data-mu="${esc(mine ? S.myId : m.h.id)}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(`${t1.name} ${sc(t1)}, ${t2.name} ${sc(t2)} (${stTxt})${t1.live != null && t2.live != null ? ` · projected ${f1(t1.live)} to ${f1(t2.live)}` : ''}: view this matchup${w1 != null ? ` · win chance ${t1.name} ${wt}` : ''}`)}"><span class="mc-st ${st}" role="img" aria-label="${stTxt}"></span><span class="mc-tms">${row(t1, lead1)}${row(t2, !lead1)}</span>${w1 != null ? `<span class="mc-wp" aria-hidden="true"><i style="width:${wpW(w1)}%"></i></span>` : ''}</button>`;
  };
  const legend = `<span class="mc-leg" aria-hidden="true"><span><i class="mc-st live"></i>live</span><span><i class="mc-st done"></i>final</span><span><i class="mc-st pre"></i>upcoming</span></span>`;
  // the way back from someone else's matchup: one small button at the start of the strip (my chip, marked YOU, does the same)
  const back = viewingOther(S) && S.myId != null && fid !== S.myId ? `<button class="seg mc-back" data-mu="${esc(S.myId)}" title="Back to your matchup"><span aria-hidden="true">‹</span> My matchup</button>` : '';
  setH(el, back + lg.map(chip).join('') + (stripLeg ? legend : ''));
  // the legend is only for a strip with room: the chips' own width plus the legend's must fit (a scroll container's scrollWidth never shrinks below its width)
  const used = [...el.querySelectorAll('.mc, .mc-back')].reduce((w, c) => w + c.offsetWidth + 8, 32), room = used + LEG_W <= el.clientWidth;
  if (room !== stripLeg) { stripLeg = room; setH(el, back + lg.map(chip).join('') + (stripLeg ? legend : '')); }
  if (stripShown !== fid) { stripShown = fid; const on = el.querySelector('.mc.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}
