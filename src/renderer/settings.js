/* Settings dialog and the theme toggle. */

import { setH, $, esc } from './core.js';
import { S } from './state.js';
import { celebrate } from './celebrations.js';

const themeLbl = () => { $('thFlip').setAttribute('aria-checked', document.documentElement.dataset.theme === 'light' ? 'true' : 'false'); };

export async function openSettings() {
  const c = await window.fl.getCfg();
  const m = $('modal');
  m.classList.remove('hid');
  setH(m, `<div class="dlg"><h2>Settings</h2>
    <label>League ID</label><input id="sLeague" value="${esc(c.leagueId)}">
    <label>Season</label><input id="sSeason" value="${esc(c.season)}">
    <label>Your team ID (0 = detect from your ESPN login)</label><input id="sTeam" value="${esc(c.teamId)}">
    <label>Refresh every (seconds)</label><input id="sRef" value="${esc(c.refresh)}">
    <div class="ck"><input type="checkbox" id="sNot" ${c.notify ? 'checked' : ''}><span>Desktop alerts for big plays and lead changes</span></div>
    <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button id="sCel">Preview touchdown celebration</button><button id="sLay">Reset widget layout</button></div>
    <div class="btns"><button id="sOut">Sign out of ESPN</button><span><button id="sCancel">Cancel</button> <button class="primary" id="sSave">Save</button></span></div></div>`);
  const close = () => { m.classList.add('hid'); setH(m, ''); };
  $('sCancel').onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  $('sOut').onclick = async () => { await window.fl.logout(); close(); };
  $('sLay').onclick = () => { try { localStorage.removeItem('fl.layout'); localStorage.removeItem('fl.gameOrder'); } catch {} location.reload(); };
  $('sCel').onclick = () => { close(); const p = (S && S.me && S.me.S.find(x => x.head)) || {}; celebrate({ n: p.n || 'Your player', pos: p.pos || 'WR', ab: (p.g && p.g.ab) || '', head: p.head, d: 6.0, play: `${p.full || p.n || 'Player'} 34 Yd pass reception, TOUCHDOWN`, team: S && S.me ? S.me.name : '', tot: S && S.me ? S.me.act : 0, oppTot: S && S.op ? S.op.act : 0, oppName: S && S.op ? S.op.name : '', kind: 'TOUCHDOWN!' }); };
  $('sSave').onclick = async () => {
    await window.fl.setCfg({ leagueId: Number($('sLeague').value) || c.leagueId, season: Number($('sSeason').value) || c.season, teamId: Number($('sTeam').value) || 0, refresh: Math.max(10, Number($('sRef').value) || 20), notify: $('sNot').checked });
    close();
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
