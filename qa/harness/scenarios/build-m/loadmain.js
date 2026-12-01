// Loads main.js with a stubbed electron so its functions can be exercised offline.
const Module = require('module'); const path = require('path');
const stub = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? () => stub : k === 'getPath' ? () => path.join(process.env.TEMP || '/tmp', 'fl-test') : stub), apply: () => stub, construct: () => stub });
const orig = Module._load;
Module._load = function (req, ...a) { if (req === './net') return { getJSON: (...a) => globalThis.__getJSON(...a) };
  return req === 'electron' ? { app: stub, BrowserWindow: stub, ipcMain: stub, session: stub, Notification: stub, shell: stub, Menu: stub } : orig.call(this, req, ...a); };
const src = require('fs').readFileSync(path.join('C:/Users/user/FantasyLive', 'main.js'), 'utf8') + '\nmodule.exports.__t = { kalshiFor, linesCached, lineCache, pmFor, pmCache, propsForGame, propCache, marketCandles, marketHistory, pickProps, norm };';
const m = new Module(path.join('C:/Users/user/FantasyLive', 'main.js')); m.filename = m.id; m.paths = Module._nodeModulePaths('C:/Users/user/FantasyLive');
m._compile(src, m.filename);
module.exports = m.exports.__t;
