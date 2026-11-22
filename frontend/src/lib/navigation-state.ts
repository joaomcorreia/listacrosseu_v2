// One feedback state shared by Next links and explicit router transitions.
let current: number | null = null;
let sequence = 0;
let startedAt = '';
let labelTimer: ReturnType<typeof setTimeout> | undefined;
function showFeedback(show: boolean) {
  if (typeof document === 'undefined') return;
  clearTimeout(labelTimer);
  const host = document.querySelector<HTMLElement>('[data-navigation-host]');
  const label = document.querySelector<HTMLElement>('[data-navigation-label]');
  if (host) { host.hidden = !show; host.toggleAttribute('data-navigation-pending', show); }
  if (label) { label.hidden = true; label.className = ''; }
  if (show) labelTimer = setTimeout(() => {
    if (label && current !== null) { label.className = 'navigation-feedback-label'; label.hidden = false; }
  }, 200);
}
export function completeNavigationAt(route: string) {
  // A late initial mount on the source route must not clear pending feedback.
  if (current !== null && route !== startedAt) endNavigation(current);
}
const listeners = new Set<() => void>();
export const navigationSnapshot = () => current;
export const navigationServerSnapshot = () => null;
export function subscribeNavigation(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function beginNavigation() { current = ++sequence; startedAt = typeof location === "undefined" ? "" : location.pathname + location.search; showFeedback(true); listeners.forEach(fn => fn()); return current; }
export function endNavigation(token: number) { if (current === token) { current = null; showFeedback(false); listeners.forEach(fn => fn()); } }

// Reuse the earlier intent-prefetch budget: three distinct URLs per 30 seconds.
export function createIntentBudget(limit = 3, windowMs = 30_000) {
  const entries = new Map<string, number>();
  return (href: string, now = Date.now()) => {
    for (const [url, time] of entries) if (now - time >= windowMs) entries.delete(url);
    if (entries.has(href) || entries.size >= limit) return false;
    entries.set(href, now); return true;
  };
}
export const allowNavigationIntent = createIntentBudget();
export function changesRoute(href: string, currentUrl: string) {
  const target = new URL(href, currentUrl), current = new URL(currentUrl);
  return target.origin === current.origin && (target.pathname !== current.pathname || target.search !== current.search);
}
