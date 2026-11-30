import { API_ORIGIN } from './api-client';

/**
 * M1: privacy-light funnel counters. Reports only an event name (no id, no cookie, no program) once per page load; the
 * server keeps a per-day number. Failures are ignored: counting must never touch play.
 */
const sent = new Set<string>();

export function track(event: 'play_open' | 'run_code'): void {
  if (sent.has(event) || typeof fetch === 'undefined') return;
  if (navigator.webdriver || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return; // dev and E2E runs are not players
  sent.add(event);
  try {
    void fetch(`${API_ORIGIN}/api/funnel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tendril-Client': '1' }, body: JSON.stringify({ event }),
      credentials: 'omit', keepalive: true,
    }).catch(() => {});
  } catch { /* ignore */ }
}

/** Vercel Web Analytics on the web build only (the desktop app and dev builds send nothing). */
export function startAnalytics(): void {
  // Local servers and automated browsers (Playwright sets navigator.webdriver) must not request /_vercel/insights, which only exists on Vercel.
  if (location.protocol === 'app:' || !import.meta.env.PROD || navigator.webdriver || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
  void import('@vercel/analytics').then((m) => m.inject()).catch(() => {});
}
