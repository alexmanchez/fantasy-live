const { contextBridge, ipcRenderer, webFrame } = require('electron');
// Large windows scale the whole page (DS-10): from 1900 px wide (window pixels, not CSS pixels) by 1.15, from 2400 px by 1.4, so text and
// numbers grow with the screen and the layout keeps the widths it was designed for. Page zoom keeps every measurement in one coordinate space.
const zoomFor = w => (w >= 2400 ? 1.4 : w >= 1900 ? 1.15 : 1);
const fitZoom = () => { try { const z0 = webFrame.getZoomFactor(), z = zoomFor(Math.round(window.innerWidth * z0)); if (Math.abs(z - z0) > 0.001) webFrame.setZoomFactor(z); } catch {} };
window.addEventListener('resize', fitZoom); window.addEventListener('DOMContentLoaded', fitZoom); fitZoom();
contextBridge.exposeInMainWorld('fl', {
  onData: cb => ipcRenderer.on('data', (_e, d) => cb(d)),
  refresh: () => ipcRenderer.invoke('refresh'),
  drive: (g, id) => ipcRenderer.invoke('drive', g, id),
  // gstats(gid): leaders, team stats, box score and scoring plays of one game (ESPN's summary); { pre: true } before kickoff, null when unread.
  gstats: g => ipcRenderer.invoke('gstats', g),
  focus: tid => ipcRenderer.invoke('focus', tid),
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
  open: u => ipcRenderer.invoke('open', u)
});
