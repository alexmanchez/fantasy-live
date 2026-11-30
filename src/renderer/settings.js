/* Settings dialog and the theme toggle. */

import { setH, $, esc } from './core.js';
import { S } from './state.js';
import { celebrate, getCelebMode, setCelebMode } from './celebrations.js';
import { authOf, startTour } from './onboarding.js';
import { openDialog } from './dialog.js';
import { motionPref, setMotionPref } from './motion.js';

// the switch is on when Daylight is on; the visible name beside it says which theme is showing
const themeLbl = () => { const light = document.documentElement.dataset.theme === 'light'; $('thFlip').setAttribute('aria-checked', light ? 'true' : 'false'); $('thName').textContent = light ? 'Daylight' : 'Primetime'; };

const acctHtml = (signedIn, confirm) => confirm
  ? `<span>Sign out of ESPN on this computer?</span><button id="sOutYes" class="danger">Yes, sign out</button><button id="sOutNo">Keep signed in</button>`
  : signedIn ? `<span class="st"><i class="dot ok"></i>Signed in</span><button id="sOut">Sign out</button>`
    : `<span class="st"><i class="dot"></i>Not signed in</span><button id="sIn" class="primary">Sign in</button>`;

export async function openSettings(focusId) {
  const c = await window.fl.getCfg();
  const signedIn = authOf(S) !== 'signedOut', teams = (S && S.teams) || [];
  const years = [new Date().getFullYear() - 2, new Date().getFullYear() - 1, new Date().getFullYear()].reverse();
  if (c.season && !years.includes(c.season)) years.push(c.season);
  const opt = (v, label, cur) => `<option value="${esc(v)}"${Number(v) === Number(cur) ? ' selected' : ''}>${esc(label)}</option>`;
  const teamOpts = [opt(0, 'Detect from my ESPN login', c.teamId), ...teams.map(t => opt(t.id, t.name, c.teamId))];
  if (c.teamId && !teams.some(t => t.id === c.teamId)) teamOpts.push(opt(c.teamId, 'Team ' + c.teamId, c.teamId));
  const celeb = getCelebMode(), cOpt = (v, label) => `<option value="${v}"${v === celeb ? ' selected' : ''}>${label}</option>`;
  const dlg = openDialog(`<div class="dlg set"><h2 id="sTitle">Settings</h2>
    <section class="sg" aria-labelledby="sgA"><h3 id="sgA">Account</h3><div class="srow" id="sAcct">${acctHtml(signedIn, false)}</div></section>
    <section class="sg" aria-labelledby="sgL"><h3 id="sgL">League</h3>
      <label for="sLeague">League ID</label><input id="sLeague" type="number" min="1" inputmode="numeric" value="${esc(c.leagueId)}" aria-describedby="sLeagueH">
      <div id="sLeagueH" class="hint">Find it in your ESPN league web address: the number after leagueId=.</div>
      <label for="sSeason">Season</label><select id="sSeason">${opt(0, 'Current season (auto)', c.season)}${years.map(y => opt(y, y + ' season', c.season)).join('')}</select>
      <label for="sTeam">Your team</label><select id="sTeam">${teamOpts.join('')}</select></section>
    <section class="sg" aria-labelledby="sgN"><h3 id="sgN">Alerts</h3><div class="ck"><input type="checkbox" id="sNot"${c.notify ? ' checked' : ''}><label for="sNot">Desktop alerts for big plays and lead changes</label></div></section>
    <section class="sg" aria-labelledby="sgD"><h3 id="sgD">Display</h3>
      <label for="sCeleb">Touchdown celebrations</label><select id="sCeleb">${cOpt('all', 'All plays')}${cOpt('mine', 'My players only')}${cOpt('off', 'Off')}</select>
      <div class="ck"><input type="checkbox" id="sMotion"${motionPref() ? ' checked' : ''}><label for="sMotion">Reduce motion: no scrolling ticker, no animations</label></div>
      <div class="srow" style="margin-top:10px"><button id="sCel">Preview touchdown celebration</button><button id="sLay">Reset widget layout</button><button id="sTour">Show the tour again</button></div></section>
    <div id="sErr" class="hint bad" role="alert"></div>
    <div class="btns"><button id="sCancel">Cancel</button><button class="primary" id="sSave">Save</button></div></div>`, { labelledBy: 'sTitle', focus: typeof focusId === 'string' ? focusId : 'sLeague' });
  const close = () => dlg.close();
  const acct = (confirm, focus) => { setH($('sAcct'), acctHtml(signedIn, confirm)); const f = $(focus); if (f) f.focus(); };
  const save = async () => {
    const patch = {}, lg = $('sLeague').value.trim(), n = Number(lg);
    if (lg === '' || !Number.isInteger(n) || n <= 0) { setH($('sErr'), 'Enter the league number, digits only.'); $('sLeague').focus(); return; }
    if (n !== c.leagueId) patch.leagueId = n;
    if (Number($('sSeason').value) !== c.season) patch.season = Number($('sSeason').value);
    if (Number($('sTeam').value) !== c.teamId) patch.teamId = Number($('sTeam').value);
    if ($('sNot').checked !== !!c.notify) patch.notify = $('sNot').checked;
    setCelebMode($('sCeleb').value); setMotionPref($('sMotion').checked);
    if (Object.keys(patch).length) await window.fl.setCfg(patch);
    close();
  };
  dlg.el.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'sCancel') close();
    else if (b.id === 'sSave') await save();
    else if (b.id === 'sIn') { close(); window.fl.login(); }
    else if (b.id === 'sOut') acct(true, 'sOutNo');
    else if (b.id === 'sOutNo') acct(false, 'sOut');
    else if (b.id === 'sOutYes') { await window.fl.logout(); close(); }
    else if (b.id === 'sLay') { try { localStorage.removeItem('fl.layout'); localStorage.removeItem('fl.gameOrder'); } catch {} location.reload(); }
    else if (b.id === 'sTour') { close(); startTour(); }
    else if (b.id === 'sCel') { close(); const p = (S && S.me && S.me.S.find(x => x.head)) || {}; celebrate({ n: p.n || 'Your player', pos: p.pos || 'WR', ab: (p.g && p.g.ab) || '', head: p.head, d: 6.0, play: `${p.full || p.n || 'Player'} 34 Yd pass reception, TOUCHDOWN`, team: S && S.me ? S.me.name : '', tot: S && S.me ? S.me.act : 0, oppTot: S && S.op ? S.op.act : 0, oppName: S && S.op ? S.op.name : '', kind: 'TOUCHDOWN!' }); }
  };
}

export function initTheme() {
  themeLbl();
  $('thFlip').onclick = () => {
    const light = document.documentElement.dataset.theme !== 'light';
    if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('fl.theme', light ? 'light' : 'dark'); } catch {}
    themeLbl();
  };
}
