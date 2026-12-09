const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('fl', {
  onData: cb => ipcRenderer.on('data', (_e, d) => cb(d)),
  refresh: () => ipcRenderer.invoke('refresh'),
  drive: (g, id) => ipcRenderer.invoke('drive', g, id),
  focus: tid => ipcRenderer.invoke('focus', tid),
  gamelog: id => ipcRenderer.invoke('gamelog', id),
  mhist: t => ipcRenderer.invoke('mhist', t),
  faopen: id => ipcRenderer.invoke('faopen', id),
  player: id => ipcRenderer.invoke('player', id),
  history: gid => ipcRenderer.invoke('history', gid),
  login: () => ipcRenderer.invoke('login'),
  logout: () => ipcRenderer.invoke('logout'),
  getCfg: () => ipcRenderer.invoke('cfg:get'),
  setCfg: c => ipcRenderer.invoke('cfg:set', c),
  fullscreen: () => ipcRenderer.invoke('fullscreen'),
  open: u => ipcRenderer.invoke('open', u)
});
