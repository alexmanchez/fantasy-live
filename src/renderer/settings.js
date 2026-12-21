/* Settings dialog and the theme toggle. */

import { rzSoundOn, setRzSound } from './redzone.js';
import { setH, $, esc } from './core.js';
import { S } from './state.js';
import { celebrate, getCelebMode, setCelebMode } from './celebrations.js';
import { authOf, startTour } from './onboarding.js';
import { openDialog } from './dialog.js';
import { motionPref, setMotionPref } from './motion.js';
import { tickerOn, setTickerOn } from './feed.js';
import { parseLeague, nflSeason } from './leagueid.js';
import { setCouch } from './couch.js';
import { resetLayout } from './layout.js';

// the switch is on when Daylight is on (its moon and sun say which theme is which; no word beside it)
const themeLbl = () => { const light = document.documentElement.dataset.theme === 'light'; $('thFlip').setAttribute('aria-checked', light ? 'true' : 'false'); };

const layHtml = confirm => confirm
  ? `<span>Reset the widget layout? The page reloads.</span><button id="sLayYes" class="danger">Yes, reset</button><button id="sLayNo">Keep my layout</button>`
  : `<button id="sCel">Preview touchdown celebration</button><button id="sLay">Reset widget layout</button><button id="sTour">Show the tour again</button>`;

const acctHtml = (signedIn, confirm) => confirm
  ? `<span>Sign out of ESPN on this computer?</span><button id="sOutYes" class="danger">Yes, sign out</button><button id="sOutNo">Keep signed in</button>`
  : signedIn ? `<span class="st"><i class="dot ok"></i>Signed in</span><button id="sOut">Sign out</button>`
    : `<span class="st"><i class="dot"></i>Not signed in</span><button id="sIn" class="primary">Sign in</button>`;

// Text size (AC-01): multiplies into the automatic zoom of large windows (preload.js); saved by the main process (textsize.js), which also
// takes Ctrl / Cmd + "+", "-" and "0".
const TEXT_SIZES = [0.9, 1, 1.15, 1.3, 1.5];
const zoomKeys = /Mac/.test(navigator.platform || '') ? 'Cmd + and Cmd − change it from anywhere, Cmd 0 goes back to 100%.' : 'Ctrl + and Ctrl − change it from anywhere, Ctrl 0 goes back to 100%.';

// A newer release on GitHub (snap.update / cfg:get update, checked by the main process): a small dot and link in the top bar and one
// line in Settings. Both open the release page through the `open` IPC; nothing is downloaded or installed (RL-04, CO-16).
const updLine = u => u && u.v ? `Version ${esc(u.v)} is available. <button class="link" data-upd="1">Open the release page</button>` : 'You have the latest version.';
export function renderUpdate(d) {
  const el = $('newVer'), u = d && d.update; if (!el) return;
  setH(el, u && u.v ? `<button class="newv" data-upd="1" title="Fantasy Live ${esc(u.v)} is available. Opens the release page on GitHub."><i aria-hidden="true"></i>New version</button>` : '');
}
let updUrl = '';
const openUpd = () => { const u = (S && S.update && S.update.url) || updUrl; if (u) window.fl.open(u); };
// the season in a pasted league link: the current NFL season means "Current season (auto)"
const seasonOf = r => (r.season == null ? null : r.season === nflSeason() ? 0 : r.season);

export async function openSettings(focusId) {
  const c = await window.fl.getCfg();
  const signedIn = authOf(S) !== 'signedOut', teams = (S && S.teams) || [];
  const upd = c.update || (S && S.update) || null; if (upd && upd.url) updUrl = upd.url;
  const cur = nflSeason(), years = [cur, cur - 1, cur - 2];   // up to the NFL season in progress or last played, never next year's (CO-12)
  if (c.season && !years.includes(c.season)) years.push(c.season);
  const opt = (v, label, cur) => `<option value="${esc(v)}"${Number(v) === Number(cur) ? ' selected' : ''}>${esc(label)}</option>`;
  const seasonOpts = cur => opt(0, `Current season (auto, ${years[0]})`, cur) + years.map(y => opt(y, y + ' season', cur)).join('');
  // Team names exist only once the league has loaded; until then (or after the league or season is edited) only "Detect" is offered, never a raw team number
  const teamOpts = changed => [opt(0, 'Detect from my ESPN login', changed ? 0 : c.teamId), ...(changed ? [] : teams.map(t => opt(t.id, t.name, c.teamId)))].join('');
  const teamHint = changed => changed ? 'Pick your team after the new league loads.' : teams.length ? '' : 'Your team list appears once your league has loaded. Until then your team is detected from your ESPN login.';
  const celeb = getCelebMode(), cOpt = (v, label) => `<option value="${v}"${v === celeb ? ' selected' : ''}>${label}</option>`;
  const dlg = openDialog(`<div class="dlg set"><h2 id="sTitle">Settings</h2>
    <section class="sg" aria-labelledby="sgA"><h3 id="sgA">Account</h3><div class="srow" id="sAcct">${acctHtml(signedIn, false)}</div></section>
    <section class="sg" aria-labelledby="sgL"><h3 id="sgL">League</h3>
      <label for="sLeague">League ID</label><input id="sLeague" type="text" spellcheck="false" autocomplete="off" value="${esc(c.leagueId || '')}" placeholder="Paste your ESPN league link" aria-describedby="sLeagueH">
      <div id="sLeagueH" class="hint">Paste your league's web address from ESPN, or type the number after leagueId= in it.</div>
      <label for="sSeason">Season</label><select id="sSeason">${seasonOpts(c.season)}</select>
      <label for="sTeam">Your team</label><select id="sTeam" aria-describedby="sTeamH">${teamOpts(false)}</select><div id="sTeamH" class="hint">${teamHint(false)}</div></section>
    <section class="sg" aria-labelledby="sgN"><h3 id="sgN">Alerts</h3><div class="ck"><input type="checkbox" id="sNot"${c.notify ? ' checked' : ''}><label for="sNot">Desktop alerts for big plays and lead changes</label></div><div class="ck"><input type="checkbox" id="sRz"${rzSoundOn() ? ' checked' : ''}><label for="sRz">Play a short sound when one of your games enters the red zone</label></div></section>
    <section class="sg" aria-labelledby="sgD"><h3 id="sgD">Display</h3>
      <label for="sText">Text size</label><select id="sText" aria-describedby="sTextH">${TEXT_SIZES.map(v => `<option value="${v}"${Math.abs(v - (c.textSize || 1)) < 1e-9 ? ' selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}</select>
      <div id="sTextH" class="hint">${zoomKeys}</div>
      <label for="sCeleb">Touchdown celebrations</label><select id="sCeleb">${cOpt('all', 'Both teams')}${cOpt('mine', 'Mine only')}${cOpt('off', 'Off')}</select>
      <div class="ck"><input type="checkbox" id="sMotion"${motionPref() ? ' checked' : ''}><label for="sMotion">Reduce motion: no scrolling ticker, no animations</label></div>
      <div class="ck"><input type="checkbox" id="sTicker"${tickerOn() ? ' checked' : ''}><label for="sTicker">Show the Big Plays ticker</label></div>
      <div class="srow" id="sLayRow" style="margin-top:10px">${layHtml(false)}</div>
      <div class="srow"><button id="sCouch">Couch mode</button><span class="hint">A big-screen view of your matchup for a TV. F9 turns it on and off, Esc leaves it.</span></div></section>
    <section class="sg" aria-labelledby="sgV"><h3 id="sgV">About</h3><div class="srow" id="sVer"><span>Fantasy Live ${esc(c.version || '')}</span><span class="hint">${updLine(upd)}</span></div></section>
    <div id="sErr" class="hint bad" role="alert"></div>
    <div class="btns"><button id="sCancel">Cancel</button><button class="primary" id="sSave">Save</button></div></div>`, { labelledBy: 'sTitle', focus: typeof focusId === 'string' ? focusId : 'sLeague' });
  const close = () => dlg.close();
  let teamTouched = false;   // with no team list the select only shows "Detect": leave the saved team alone unless the user picked one
  const leagueChanged = () => { const r = parseLeague($('sLeague').value); return !!r.leagueId && r.leagueId !== c.leagueId || Number($('sSeason').value) !== c.season; };
  // a pasted link with a season in it sets the season select, so the user sees what will be saved
  const takeSeason = () => { const sn = seasonOf(parseLeague($('sLeague').value)), sel = $('sSeason'); if (sn == null || Number(sel.value) === sn) return; if (sn && !years.includes(sn)) years.push(sn); setH(sel, seasonOpts(sn)); sel.value = String(sn); };
  const syncTeam = () => { const ch = leagueChanged(), sel = $('sTeam'); if (sel.disabled === ch) return; setH(sel, teamOpts(ch)); sel.disabled = ch; setH($('sTeamH'), teamHint(ch)); };
  dlg.el.addEventListener('input', e => { if (e.target.id === 'sLeague') { takeSeason(); syncTeam(); } });
  dlg.el.addEventListener('change', e => { if (e.target.id === 'sTeam') teamTouched = true; });
  dlg.el.addEventListener('change', e => { if (e.target.id === 'sSeason' || e.target.id === 'sLeague') syncTeam(); });
  const acct = (confirm, focus) => { setH($('sAcct'), acctHtml(signedIn, confirm)); const f = $(focus); if (f) f.focus(); };
  const save = async () => {
    const patch = {}, r = parseLeague($('sLeague').value), n = r.leagueId;
    if (!n) { setH($('sErr'), esc(r.err)); $('sLeague').focus(); return; }
    if (n !== c.leagueId) patch.leagueId = n;
    if (Number($('sSeason').value) !== c.season) patch.season = Number($('sSeason').value);
    if (teamTouched && Number($('sTeam').value) !== c.teamId) patch.teamId = Number($('sTeam').value);
    if (leagueChanged()) patch.teamId = 0;                  // the old league's team id means nothing in the new league
    if ($('sNot').checked !== !!c.notify) patch.notify = $('sNot').checked;
    if (Number($('sText').value) !== (c.textSize || 1)) patch.textSize = Number($('sText').value);
    setRzSound($('sRz').checked); setCelebMode($('sCeleb').value); setMotionPref($('sMotion').checked); setTickerOn($('sTicker').checked);
    if (Object.keys(patch).length) await window.fl.setCfg(patch);
    close();
  };
  dlg.el.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.upd) openUpd();
    else if (b.id === 'sCancel') close();
    else if (b.id === 'sSave') await save();
    else if (b.id === 'sIn') { close(); window.fl.login(); }
    else if (b.id === 'sOut') acct(true, 'sOutNo');
    else if (b.id === 'sOutNo') acct(false, 'sOut');
    else if (b.id === 'sOutYes') { await window.fl.logout(); close(); }
    else if (b.id === 'sLay') { setH($('sLayRow'), layHtml(true)); $('sLayNo').focus(); }
    else if (b.id === 'sLayNo') { setH($('sLayRow'), layHtml(false)); $('sLay').focus(); }
    else if (b.id === 'sLayYes') { resetLayout(); location.reload(); }
    else if (b.id === 'sTour') { close(); startTour(); }
    else if (b.id === 'sCouch') { close(); setCouch(true); }
    else if (b.id === 'sCel') { close(); const p = (S && S.me && S.me.S.find(x => x.head)) || {}; celebrate({ n: p.n || 'Your player', pos: p.pos || 'WR', ab: (p.g && p.g.ab) || '', head: p.head, d: 6.0, play: `${p.full || p.n || 'Player'} 34 Yd pass reception, TOUCHDOWN`, team: S && S.me ? S.me.name : '', tot: S && S.me ? S.me.act : 0, oppTot: S && S.op ? S.op.act : 0, oppName: S && S.op ? S.op.name : '', kind: 'TOUCHDOWN!' }); }
  };
}

export function initTheme() {
  themeLbl();
  document.addEventListener('click', e => { if (e.target.closest('#newVer [data-upd]')) openUpd(); });
  $('thFlip').onclick = () => {
    const light = document.documentElement.dataset.theme !== 'light';
    if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('fl.theme', light ? 'light' : 'dark'); } catch {}
    themeLbl();
  };
}
