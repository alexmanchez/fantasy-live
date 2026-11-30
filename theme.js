/* Theme and motion: Primetime (dark, default) or Daylight (light), and reduced motion. Loaded in <head> so the saved choices apply before first paint (motion.js keeps the motion attribute current afterwards). */
(function () {
  let t = 'dark', m = false;
  try { t = localStorage.getItem('fl.theme') || 'dark'; m = localStorage.getItem('fl.motion') === 'reduce'; } catch {}
  if (t === 'light') document.documentElement.dataset.theme = 'light';
  if (m || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) document.documentElement.dataset.motion = 'reduce';
})();
