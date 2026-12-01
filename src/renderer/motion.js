/* Reduced motion: follows the operating system setting, or a manual "Reduce motion" switch in Settings.
   The result is one attribute on <html> (data-motion="reduce"): styles.css stops every animation under it and the
   JavaScript animations (ticker crawl, celebrations, GameCast plays) read reduced(). theme.js sets it before first paint. */

const KEY = 'fl.motion';
const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;

export const motionPref = () => { try { return localStorage.getItem(KEY) === 'reduce'; } catch { return false; } };
export const reduced = () => document.documentElement.dataset.motion === 'reduce';

function apply() {
  const on = motionPref() || !!(mq && mq.matches);
  if (on) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
  document.dispatchEvent(new CustomEvent('flmotion'));
}
export function setMotionPref(on) {
  try { if (on) localStorage.setItem(KEY, 'reduce'); else localStorage.removeItem(KEY); } catch {}
  apply();
}
export function initMotion() {
  apply();
  if (mq && mq.addEventListener) mq.addEventListener('change', apply);
}
