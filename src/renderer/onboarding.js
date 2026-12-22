/* First run, team picker, honest empty states, the status banner, the "You:" chip and the quick tour. */

import { setH, $, esc, TILE } from './core.js';
import { S } from './state.js';
import { openSettings, renderUpdate } from './settings.js';
import { parseLeague, nflSeason } from './leagueid.js';

const BAD_AUTH = ['notMember', 'expired', 'leagueNotFound', 'error'];
const LOADING_SLOW_MS = 15000;
const bootAt = Date.now();

export const authOf = d => !d ? 'ok' : d.needLogin ? 'signedOut' : d.auth || 'ok';
const teamName = (d, id) => { const t = (d.teams || []).find(x => x.id === id) || (d.standings || []).find(x => x.id === id); return t ? t.name : null; };
const inits = n => esc((n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase());
const btn = (k, label, cls = '') => `<button${cls ? ` class="${cls}"` : ''} data-fl="${k}">${label}</button>`;

/* ---------- banner, header chip ---------- */
// Known error patterns in plain words; anything else is shown as the source sent it.
function plainErr(e) {
  const t = String(e ?? '').trim(), src = (/^(ESPN|NFL|Kalshi|Polymarket)/i.exec(t) || [])[1] || 'A data source';
  if (/\b429\b|too many requests|rate.?limit/i.test(t)) return `${src} is limiting requests.`;
  if (/time(?:d)?[ -]?out|ETIMEDOUT|aborted/i.test(t)) return `${src} is slow to respond.`;
  return /[.!?]$/.test(t) ? t : t + '.';
}
const plainErrs = E => [...new Set(E.map(plainErr))].map(esc).join(' ');
function bannerOf(d, a) {
  const E = d.errors || [], wrap = (txt, btns = '') => `<span class="bn"><span class="bn-t">${txt}</span>${btns ? `<span class="bn-b">${btns}</span>` : ''}</span>`;
  if (a === 'signedOut') return { cls: '', html: '' };
  if (a === 'noLeague') return { cls: '', html: '' };   // the hero asks for the league
  if (a === 'expired') return { cls: 'err', html: wrap(`Your ESPN sign-in has expired. Sign in again to keep following league ${esc(d.leagueId)}.`, btn('switch', 'Sign in again')) };
  if (a === 'notMember') return { cls: 'err', html: wrap(`You're signed in to ESPN, but this account isn't in league ${esc(d.leagueId)}. Sign in with a different account or change the league.`, btn('switch', 'Switch account') + btn('league', 'Change league')) };
  // CO-12: a missing season is not blamed on the league id. With the season on auto the previous season was tried as well (seasonBack).
  if (a === 'leagueNotFound') return { cls: 'err', html: d.seasonBack
    ? wrap(`League ${esc(d.leagueId)} wasn't found on ESPN for ${esc(d.seasonYear + 1)} or ${esc(d.seasonYear)}. Check the league ID.`, btn('league', 'Change league'))
    : d.seasonAuto === false
      ? wrap(`League ${esc(d.leagueId)} has no ${esc(d.seasonYear)} season on ESPN. Pick another season, or check the league ID.`, btn('league', 'Change season or league'))
      : wrap(`League ${esc(d.leagueId)} wasn't found for ${esc(d.seasonYear)}. Check the league ID.`, btn('league', 'Change league')) };
  // The banner states what is happening, never how old the data is, and offers no retry button: the app reconnects by itself.
  // main only reports a source as failing (stale, errors) after a sustained period without a success, so a short blip never shows here.
  if (a === 'error') return { cls: 'err', html: wrap(`${E.length ? plainErrs(E.slice(0, 1)) : "ESPN couldn't be reached."} Reconnecting.`) };
  if (d.stale) return { cls: 'note', html: wrap(`Reconnecting to ESPN.${E.length ? ' ' + plainErrs(E) : ''}`) };
  if (E.length) return { cls: 'err', html: wrap(`${plainErrs(E)}${Object.values(d.sources || {}).some(x => x && x.ok === false) ? ' Reconnecting.' : ''}`) };
  if (d.seasonBack) return { cls: 'note', html: wrap(`League ${esc(d.leagueId)} has not been set up for ${esc(d.seasonYear + 1)} on ESPN yet, so this is the ${esc(d.seasonYear)} season.`) };
  // AL-03: a past season chosen in Settings (or kept from an old link) is said once, with the current season one click away
  if (pastSeason(d)) return { cls: 'note', html: wrap(`You're following the ${esc(d.seasonYear)} season of this league.`, btn('curSeason', 'Follow the current season') + btn('keepSeason', `Keep ${esc(d.seasonYear)}`)) };
  if (d.needTeam && d.me) return { cls: 'note', html: wrap(`You haven't picked your team yet, so nothing here is marked as yours.`, btn('teamset', 'Pick your team')) };
  return { cls: '', html: '' };
}
const keepKey = d => `${d.leagueId}:${d.seasonYear}`;
const keptSeason = d => { try { return localStorage.getItem('fl.keepSeason') === keepKey(d); } catch { return true; } };
const pastSeason = d => !!d && d.seasonAuto === false && Number(d.seasonYear) < nflSeason() && !keptSeason(d);
function paintBanner(d, a) { const b = bannerOf(d, a), el = $('banner'); if (el.className !== b.cls) el.className = b.cls; setH(el, b.html); }

export function renderChrome(d) {
  const a = authOf(d);
  $('bLogin').style.display = a === 'signedOut' ? '' : 'none';
  paintBanner(d, a);
  const mine = d.myId != null ? teamName(d, d.myId) : null;
  setH($('youChip'), mine ? `You: ${esc(mine)}` : '');
  renderUpdate(d);
  if (lg.shown != null && d.leagueId === lg.shown) lg.shown = null;
  maybeTour(d, a);
  if (tour && tourBlocked() !== tour.blk) paintTour();   // a banner or the picker came up (or went away) mid-tour
}

/* ---------- hero states when there is no matchup to show ---------- */
let lg = { open: false, val: '', err: '', shown: null };   // inline league-id editor on the welcome panel
let pick = null, loadSince = null;

// The league box takes the league number or the league's ESPN web address pasted whole (leagueid.js). With no league chosen yet (there is
// no default league, CO-04) it is always open and is the first thing the panel asks for.
const LG_HINT = 'Paste your league\'s web address from ESPN (it has leagueId= in it), or type the league ID.';
function leagueRow(d) {
  const none = !(lg.shown ?? d.leagueId);
  if (!lg.open && !none) return `<div class="onb-lg"><span class="mut">League ID</span> <b>${esc(lg.shown ?? d.leagueId)}</b>${btn('lgEdit', 'Edit', 'link')}</div>`;
  return `<div class="onb-lg"><label for="onbLg" class="mut">${none ? 'Your ESPN league' : 'League'}</label><input id="onbLg" type="text" spellcheck="false" autocomplete="off" placeholder="https://fantasy.espn.com/football/league?leagueId=…" value="${esc(lg.val)}" aria-describedby="onbLgH">${btn('lgSave', 'Save', 'primary')}${none ? '' : btn('lgCancel', 'Cancel')}</div><div id="onbLgH" class="onb-hint${lg.err ? ' bad' : ''}">${esc(lg.err || LG_HINT)}</div>`;
}
function welcome(d) {
  const row = leagueRow(d), none = !(lg.shown ?? d.leagueId);
  // no league yet: step 1 is the league, step 2 the sign-in; with a league the sign-in leads and the league is a small line below it
  return `<div class="onb"><div class="onb-mark" aria-hidden="true">${TILE}</div>
    <h1>Welcome to Fantasy Live</h1>
    <p class="onb-lead">A live game-day screen for your ESPN fantasy football league.</p>
    <ul class="onb-pts"><li>Your matchup, scored play by play as it happens</li><li>Your win chance from ESPN, with live Kalshi and Polymarket prices for every NFL game and your players' props</li><li>Projected standings and playoff odds for the season</li></ul>
    ${none ? row : ''}
    <div class="onb-cta">${btn('login', 'Sign in to ESPN', 'primary big')}</div>
    <p class="mut sm">You sign in on ESPN's own page. Fantasy Live never stores your password: it keeps only ESPN's sign-in cookie, on this computer, and sends it only to ESPN.</p>
    ${none ? '' : row}</div>`;
}

// AL-07: a login that manages several teams picks among those (snap.ownTeams). AL-11: a team whose name another team shares shows its
// manager's ESPN display name (snap.teams[].mgr), else its abbreviation, under the name.
function picker(d) {
  const own = Array.isArray(d.ownTeams) && d.ownTeams.length > 1 ? d.ownTeams : null;
  const T = (d.teams || []).filter(t => !own || own.includes(t.id)), picked = pick && Date.now() - pick.t < 6000 ? pick : null;
  if (!T.length) return loading(d);
  const pn = picked ? teamName(d, picked.id) : null, dup = n => (d.teams || []).filter(t => t.name === n).length > 1;
  const sub = t => (t.mgr || dup(t.name) ? `<span class="onb-mgr mut sm">${esc(t.mgr || t.abbrev || '')}</span>` : '');
  return `<div class="onb onb-wide" aria-busy="${picked ? 'true' : 'false'}"><h2>${pn ? `Loading ${esc(pn)}…` : 'Which team is yours?'}</h2>
    <p class="onb-lead">${own ? `Your ESPN login manages ${own.length} teams in this league.` : 'Your ESPN login doesn\'t own a team in this league.'} Pick yours to see your matchup. You can change this later in Settings.</p>
    <div class="onb-teams">${T.map(t => `<button class="onb-team${picked && picked.id === t.id ? ' sel' : ''}" data-fl="pick" data-id="${esc(t.id)}"${picked ? ' disabled' : ''}>${t.logo ? `<img class="onb-av" src="${esc(t.logo)}" alt="" data-ini="${inits(t.name)}" data-cls="onb-av ini">` : `<span class="onb-av ini">${inits(t.name)}</span>`}<span class="onb-tn">${esc(t.name)}${sub(t)}</span></button>`).join('')}</div>
    <div class="onb-cta">${btn('switch', 'Switch account')}${btn('league', 'Change league')}</div></div>`;
}

function loading(d) {
  if (loadSince == null) loadSince = Date.now();
  const slow = Date.now() - loadSince > LOADING_SLOW_MS, why = d.sources && d.sources.espn && d.sources.espn.err;
  return `<div class="empty">${slow ? `Still loading. ESPN may be slow.${why ? ` <span class="mut">(${esc(why)})</span>` : ''}` : 'Loading your matchup…'}</div>`;
}

export function emptyHero(d) {
  const a = authOf(d);
  if (a !== 'ok' || d.needTeam || d.bye) loadSince = null;
  if (a === 'signedOut') return welcome(d);
  if (a === 'noLeague') return `<div class="onb onb-st"><h2>Which league do you want to follow?</h2><p class="onb-lead">You're signed in to ESPN. Open your league on ESPN, copy the page's web address and paste it here.</p>${leagueRow(d)}</div>`;
  if (BAD_AUTH.includes(a)) return `<div class="onb onb-st"><h2>No matchup to show yet</h2><p class="onb-lead">${a === 'error' ? 'ESPN could not be reached. The app keeps trying.' : 'Your matchup will appear here once the problem at the top of the page is fixed.'}</p></div>`;
  // AL-02: a league that is not head-to-head points (snap.leagueType) has no matchup to draw
  if (d.leagueType) return `<div class="onb onb-st"><h2>This league scores by ${esc(TYPE_WORD[d.leagueType] || 'another format')}.</h2><p class="onb-lead">Fantasy Live follows head-to-head points leagues, so it has no matchup to show for this one. The Free agents tab still lists who is available.</p>${btn('league', 'Change league')}</div>`;
  if (d.needTeam) return picker(d);
  // AL-10: before the draft there are no lineups
  if (d.predraft) return `<div class="onb onb-st"><h2>Your league hasn't drafted yet.</h2><p class="onb-lead">${d.predraft.at ? `The draft is on ${esc(new Date(d.predraft.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}. ` : ''}Your matchup appears here after the draft.</p></div>`;
  if (d.bye) {
    // AL-01 / TB-03: no game because the season is over, or a first-round playoff bye
    const me = esc((d.myId != null && teamName(d, d.myId)) || 'Your team'), Z = d.season, c = Z && Z.complete && Z.bracket && Z.names ? Z.names[Z.bracket.champ] : null;
    if (d.seasonOver) return `<div class="onb onb-st"><h2>The season is over.</h2><p class="onb-lead">${c ? `Champion: <b>${esc(c)}</b> 🏆. ` : ''}${me} had no game in the last week. The Season tab has the final standings and the bracket.</p></div>`;
    if (Z && Z.phase === 'playoffs' && Z.bracket && (Z.bracket.byes || []).includes(d.myId) && d.matchupPeriod === Z.regN + 1) return `<div class="onb onb-st"><h2>${me} has a first-round bye.</h2><p class="onb-lead">Your playoff run starts next week: the Season tab shows who you are likely to meet. Click a matchup in the strip at the top to watch it live.</p></div>`;
    // the week switcher: next week's matchup is not set yet (a playoff round is set once the round before it is final)
    if (d.tbd) return `<div class="onb onb-st"><h2>Week ${esc(d.week)}'s matchup is not set yet.</h2><p class="onb-lead">ESPN sets it once this week's games are final. ${me}'s players, their Week ${esc(d.week)} games and projections are on the Players and Projections tabs, and Free agents shows who to add for Week ${esc(d.week)}.</p></div>`;
    return `<div class="onb onb-st"><h2>${me} has no matchup this week.</h2><p class="onb-lead">Click a matchup in the strip at the top to watch it live.</p></div>`;
  }
  return loading(d);
}

const TYPE_WORD = { TOTAL_POINTS: 'total points', H2H_CATEGORY: 'head-to-head categories', H2H_MOST_CATEGORIES: 'head-to-head categories', ROTO: 'rotisserie categories' };
const WHAT = { players: 'your players', market: 'market projections', season: 'the season simulation' };
export function emptyMsg(kind) {
  const d = S, a = authOf(d), what = WHAT[kind];
  if (!d) return 'Starting up…';
  if (a === 'signedOut') return `Sign in to ESPN to see ${what}.`;
  if (a === 'noLeague') return `Choose your league on the Matchup tab to see ${what}.`;
  if (BAD_AUTH.includes(a)) return `Can't show ${what} yet. Fix the problem shown at the top of the page first.`;
  if (d.leagueType) return `Fantasy Live follows head-to-head points leagues, so there is nothing to show here for this league.`;
  if (d.needTeam) return `Pick your team on the Matchup tab to see ${what}.`;
  if (d.predraft) return `Nothing to show here until your league has drafted.`;
  if (kind === 'season') return 'Running the season simulation. This usually takes a few seconds.';
  if (d.tbd) return `Week ${d.week}'s matchup is not set yet, so there is nothing to show here.`;
  if (d.bye) return `Your team has no matchup this week, so there is nothing to show here. Click a matchup on the Matchup tab to look at another team.`;
  return `Loading ${what}…`;
}

function paintHero() { if (S && !S.me) setH($('hero'), emptyHero(S)); }

/* called once a second while there is no matchup on screen: keeps the start-up and slow-loading messages current */
export function refreshLive() {
  if (!S) { setH($('hero'), `<div class="empty">${Date.now() - bootAt > LOADING_SLOW_MS ? 'Connecting. The app keeps trying by itself.' : 'Starting up…'}</div>`); return; }
  paintBanner(S, authOf(S));
  paintHero();
}

/* ---------- quick tour ---------- */
const STEPS = [
  ['nMatch', 'Matchup', 'Your live score, win odds, lineups and the field for every game in play.'],
  ['nPlayers', 'Players', 'Every player in your matchup, with game logs and prop prices.'],
  ['nMarket', 'Projections', 'What Kalshi prop prices say each player will score this week.'],
  ['nFA', 'Free agents', 'Who to pick up this week, ranked for your scoring.'],
  ['nSeason', 'Season', 'Simulated standings, playoff odds and the bracket.']
];
let tour = null;
const tourSeen = () => { try { return localStorage.getItem('fl.tour') === '1'; } catch { return true; } };

const dialogShown = () => !$('modal').classList.contains('hid');
// The tour starts only on a good first screen: signed in, a team set, a matchup on screen, no banner (an error or a prompt) and no
// dialog. It never covers the team picker or the banner (DS-06); if one comes up mid-tour the tour hides and waits.
const bannerShown = () => !!$('banner').textContent.trim();
const tourBlocked = () => dialogShown() || bannerShown() || !!(S && S.needTeam);
function maybeTour(d, a) { if (!tour && a === 'ok' && !d.needTeam && d.myId != null && d.me && !(d.errors || []).length && !bannerShown() && !dialogShown() && !tourSeen()) startTour(); }
export function startTour() {
  try { localStorage.setItem('fl.tour', '1'); } catch {}
  tour = { i: 0 }; paintTour();
}
function endTour() { tour = null; paintTour(); }
function paintTour() {
  const el = $('tour');
  document.querySelectorAll('.tour-on').forEach(x => x.classList.remove('tour-on'));
  const a = tour && $(STEPS[tour.i][0]);
  if (!a) { tour = null; el.classList.add('hid'); setH(el, ''); return; }
  // never over a dialog or the team picker: the tour waits and comes back when they are gone
  tour.blk = tourBlocked();
  if (tour.blk) { el.classList.add('hid'); return; }
  const [, name, txt] = STEPS[tour.i], last = tour.i === STEPS.length - 1;
  a.classList.add('tour-on');
  setH(el, `<div class="tour-h">${tour.i + 1} of ${STEPS.length} · ${esc(name)}</div><p>${esc(txt)}</p><div class="tour-b">${last ? '<span></span>' : btn('tourSkip', 'Skip', 'link')}${btn('tourNext', last ? 'Done' : 'Next', 'primary')}</div>`);
  el.classList.remove('hid');
  const r = a.getBoundingClientRect(), w = Math.min(280, innerWidth - 16), left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
  el.style.width = w + 'px'; el.style.left = left + 'px'; el.style.top = Math.round(r.bottom + 10) + 'px'; el.style.setProperty('--ax', Math.max(14, Math.min(w - 14, Math.round(r.left + r.width / 2 - left))) + 'px');
  const nb = el.querySelector('[data-fl="tourNext"]'); if (nb && !el.contains(document.activeElement)) nb.focus();
}

/* ---------- events ---------- */
async function act(k, b) {
  try {
    if (k === 'login') await window.fl.login();
    else if (k === 'switch') { await window.fl.logout(); await window.fl.login(); }
    else if (k === 'league') openSettings('sLeague');
    else if (k === 'teamset') openSettings('sTeam');
    else if (k === 'pick') { pick = { id: Number(b.dataset.id), t: Date.now() }; paintHero(); await window.fl.setCfg({ teamId: pick.id }); }
    else if (k === 'lgEdit') { lg = { open: true, val: String((lg.shown ?? (S && S.leagueId)) ?? ''), err: '', shown: lg.shown }; paintHero(); const i = $('onbLg'); if (i) { i.focus(); i.select(); } }
    else if (k === 'lgCancel') { lg.open = false; lg.err = ''; paintHero(); }
    else if (k === 'lgSave') await saveLeague();
    else if (k === 'curSeason') await window.fl.setCfg({ season: 0 });
    else if (k === 'keepSeason') { try { localStorage.setItem('fl.keepSeason', keepKey(S)); } catch {} paintBanner(S, authOf(S)); }
    else if (k === 'tourNext') { if (tour.i >= STEPS.length - 1) endTour(); else { tour.i++; paintTour(); } }
    else if (k === 'tourSkip') endTour();
  } catch {}
}
async function saveLeague() {
  const r = parseLeague(lg.val), n = r.leagueId;
  if (!n) { lg.err = r.err; paintHero(); return; }
  lg.open = false; lg.err = '';
  // the current NFL season in a pasted link means "auto"; an older one is ignored here (AL-03: links in old chats and e-mails carry last
  // season's seasonId; Settings is the place to pick a past season); without one the season setting is left alone
  const patch = {}; if (S && n !== S.leagueId) patch.leagueId = n;
  if (r.season != null && r.season >= nflSeason()) { const sn = r.season === nflSeason() ? 0 : r.season; if (!S || sn !== (S.seasonAuto === false ? S.seasonYear : 0)) patch.season = sn; }
  if (Object.keys(patch).length) { if (patch.leagueId) lg.shown = n; await window.fl.setCfg(patch); }
  paintHero();
}

export function initOnboarding() {
  document.addEventListener('click', e => { const b = e.target.closest('[data-fl]'); if (b) act(b.dataset.fl, b); });
  document.addEventListener('input', e => { if (e.target.id === 'onbLg') lg.val = e.target.value; });
  document.addEventListener('keydown', e => {
    if (e.target.id === 'onbLg') { if (e.key === 'Enter') { e.preventDefault(); act('lgSave'); } else if (e.key === 'Escape') act('lgCancel'); return; }
    if (!tour || !$('modal').classList.contains('hid')) return;
    if (e.key === 'Escape') endTour();
    else if (e.key === 'Enter' && !e.target.closest('button, input, select, textarea, a, [role="button"], [role="tab"], [tabindex]')) act('tourNext');
  });
  window.addEventListener('resize', () => { if (tour) paintTour(); });
  document.addEventListener('fldialog', () => { if (tour) paintTour(); });
}
