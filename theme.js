/* Theme: Primetime (dark, default) or Daylight (light). Loaded in <head> so the saved theme applies before first paint. */
(function () {
  let t = 'dark';
  try { t = localStorage.getItem('fl.theme') || 'dark'; } catch {}
  if (t === 'light') document.documentElement.dataset.theme = 'light';
})();
