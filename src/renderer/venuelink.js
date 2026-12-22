// The page of a prop line on its venue's own site, opened in the system browser (IPC `open`, guards.js). Pure, test/venuelink.test.js.
// Kalshi: a market ticker is SERIES-EVENT-rest ("KXNFLTD-26DEC21KCNE-KCTKELCE87-2") and its page is kalshi.com/markets/<series>/<event>,
// the event page that lists every line of that prop for the game (Kalshi has no address for one single strike).
// Polymarket: a rung carries the game's event `slug`; its page is polymarket.com/event/<slug>.
// Returns null when there is nothing safe to link (no ticker, an odd ticker or slug): the cell then stays plain text.
const TICKER = /^KX[A-Z0-9]+(-[A-Z0-9]+(\.[A-Z0-9]+)*){1,6}$/, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export function venueUrl(m) {
  if (!m) return null;
  if (m.venue === 'Polymarket' || !m.ticker) return typeof m.slug === 'string' && m.slug.length <= 120 && SLUG.test(m.slug) ? `https://polymarket.com/event/${m.slug}` : null;
  if (typeof m.ticker !== 'string' || m.ticker.length > 90 || !TICKER.test(m.ticker)) return null;
  const [ser, ev] = m.ticker.toLowerCase().split('-');
  return `https://kalshi.com/markets/${ser}/${ser}-${ev}`;
}
