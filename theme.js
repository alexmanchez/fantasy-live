/* Theme and motion: Primetime (dark, default) or Daylight (light), and reduced motion. Also the Big Plays ticker switch. Loaded in <head> so the saved choices apply before first paint (motion.js keeps the motion attribute current afterwards). */
(function () {
  let t = 'dark', m = false, tk = true;
  try { t = localStorage.getItem('fl.theme') || 'dark'; m = localStorage.getItem('fl.motion') === 'reduce'; tk = localStorage.getItem('fl.ticker') !== '0'; } catch {}
  if (!tk) document.documentElement.dataset.ticker = 'off';
  if (t === 'light') document.documentElement.dataset.theme = 'light';
  if (m || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) document.documentElement.dataset.motion = 'reduce';
})();
