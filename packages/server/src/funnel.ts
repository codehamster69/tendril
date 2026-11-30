import type { Db } from './db.ts';

/** The only events that are counted. `play_open` and `run_code` come from the browser; the others are counted by the server itself. */
export const FUNNEL_EVENTS = ['play_open', 'run_code', 'daily_submit', 'sign_in'] as const;
export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];
/** Events a client may report (the server counts the rest where they happen, so they cannot be inflated by a request). */
export const CLIENT_FUNNEL_EVENTS: readonly FunnelEvent[] = ['play_open', 'run_code'];
const KEEP_DAYS = 90;

export const isFunnelEvent = (value: unknown): value is FunnelEvent => typeof value === 'string' && (FUNNEL_EVENTS as readonly string[]).includes(value);

/** Adds one to today's counter. A counter must never break the request it rides on, so errors are swallowed. */
export async function countFunnel(db: Db, event: FunnelEvent, now: number): Promise<void> {
  try {
    await db.execute(
      'INSERT INTO funnel_counts (day, event, count) VALUES (?1, ?2, 1) ON CONFLICT(day, event) DO UPDATE SET count = count + 1',
      [new Date(now).toISOString().slice(0, 10), event],
    );
  } catch { /* telemetry only */ }
}

export interface FunnelStats { totals: Record<FunnelEvent, number>; days: ({ date: string } & Record<FunnelEvent, number>)[] }

/** Aggregate counts for the last 30 UTC days (newest first), plus their totals. No personal data is stored or returned. */
export async function funnelStats(db: Db, now: number): Promise<FunnelStats> {
  const since = new Date(now - 29 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.query<{ day: string; event: string; count: number }>('SELECT day, event, count FROM funnel_counts WHERE day >= ? ORDER BY day DESC', [since]);
  const zero = (): Record<FunnelEvent, number> => ({ play_open: 0, run_code: 0, daily_submit: 0, sign_in: 0 });
  const totals = zero();
  const byDay = new Map<string, Record<FunnelEvent, number>>();
  for (const r of rows) {
    if (!isFunnelEvent(r.event)) continue;
    const day = byDay.get(r.day) ?? zero();
    day[r.event] += r.count; totals[r.event] += r.count; byDay.set(r.day, day);
  }
  return { totals, days: [...byDay].map(([date, counts]) => ({ date, ...counts })) };
}

/** Deletes counters older than 90 days. Called by the daily prune. */
export async function pruneFunnel(db: Db, now: number): Promise<number> {
  return (await db.execute('DELETE FROM funnel_counts WHERE day < ?', [new Date(now - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)])).rowsAffected;
}
