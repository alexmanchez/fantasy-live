const { contextBridge, ipcRenderer, webFrame } = require('electron');
// Large windows scale the whole page (DS-10): from 1900 px wide (window pixels, not CSS pixels) by 1.15, from 2400 px by 1.4, so text and
// numbers grow with the screen and the layout keeps the widths it was designed for. Page zoom keeps every measurement in one coordinate space.
// The user's Text size (AC-01: Settings or Ctrl / Cmd + "+" "-" "0", saved in config.json by the main process, textsize.js) multiplies into
// it: page zoom = step for the window width x text size. The step is decided on window pixels (CSS width x zoom), which a zoom change does
// not move, so the resize a zoom change fires keeps the same zoom. innerWidth is whole CSS pixels, so near a step the window width reads up
// to one zoom factor off: within 3 px of a step the current step is kept, so a window exactly at a step cannot flip back and forth.
// src/renderer/zoom.js holds the same steps (the command center decides on window pixels too, RG-06).
const zoomFor = w => (w >= 2400 ? 1.4 : w >= 1900 ? 1.15 : 1);
const SIZES = [0.9, 1, 1.15, 1.3, 1.5];
let user = 1, base = 0;
try { const v = Number(localStorage.getItem('fl.textSize')); if (SIZES.includes(v)) user = v; } catch {}
const fitZoom = () => {
  try {
    const z0 = webFrame.getZoomFactor(), w = Math.round(window.innerWidth * z0);
    let b = zoomFor(w);
    if (base && b !== base && (zoomFor(w - 3) === base || zoomFor(w + 3) === base)) b = base;
    base = b;
    const z = b * user;
    if (Math.abs(z - z0) > 0.001) webFrame.setZoomFactor(z);
  } catch {}
};
const setUser = v => { v = Number(v); if (!SIZES.includes(v)) return; user = v; try { localStorage.setItem('fl.textSize', String(v)); } catch {} fitZoom(); };
window.addEventListener('resize', fitZoom); window.addEventListener('DOMContentLoaded', fitZoom); fitZoom();
// the main process sends the size when it changes (Settings, a zoom key); at start config.json is the truth (localStorage is only the
// quick copy that avoids a first frame at the wrong size)
ipcRenderer.on('textSize', (_e, v) => setUser(v));
ipcRenderer.invoke('cfg:get').then(c => { if (c && c.textSize != null) setUser(c.textSize); }).catch(() => {});
contextBridge.exposeInMainWorld('fl', {
  onData: cb => ipcRenderer.on('data', (_e, d) => cb(d)),
  refresh: () => ipcRenderer.invoke('refresh'),
  drive: (g, id) => ipcRenderer.invoke('drive', g, id),
  // gstats(gid): leaders, team stats, box score and scoring plays of one game (ESPN's summary); { pre: true } before kickoff, null when unread.
  gstats: g => ipcRenderer.invoke('gstats', g),
  focus: tid => ipcRenderer.invoke('focus', tid),
  // week(n): look at fantasy week n, ESPN's current week or the one after it (snap.weekNav); the snapshots follow once that week is read.
  week: n => ipcRenderer.invoke('week', n),
  gamelog: id => ipcRenderer.invoke('gamelog', id),
  mhist: t => ipcRenderer.invoke('mhist', t),
  // faopen(id): a free agent's (or any D/ST's) page is open, the main process adds him to each snapshot as faPlayer; faopen(null) closes it.
  faopen: id => ipcRenderer.invoke('faopen', id),
  // faview(): the Free agents tab or a free agent's page is on screen. Sent when it comes up and once a minute while it stays up; the main
  // process polls Kalshi for the games only free agents play in for 5 minutes after the last call, and not at all otherwise.
  faview: () => ipcRenderer.invoke('faview'),
  player: id => ipcRenderer.invoke('player', id),
  history: gid => ipcRenderer.invoke('history', gid),
  // projhist(id): a player's market projection through the week and the game, { kick, state, pts: [{ t, s, f, mean, lo, hi, a, m, e, x, r }] } (projhist.js)
  projhist: id => ipcRenderer.invoke('projhist', id),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  getCfg: () => ipcRenderer.invoke('cfg:get'),
  setCfg: c => ipcRenderer.invoke('cfg:set', c),
  fullscreen: () => ipcRenderer.invoke('fullscreen'),
  open: u => ipcRenderer.invoke('open', u),
  // zoomInfo(): the page zoom now (z, normally base x user), its window-width step and the user's Text size
  zoomInfo: () => ({ z: webFrame.getZoomFactor(), base: base || 1, user })
});
