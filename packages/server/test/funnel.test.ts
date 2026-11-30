import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BASE_RULES_VERSION } from '@tendril/sim/src/index.ts';
import { createApp, createDb } from '../src/index.ts';
import type { Db } from '../src/index.ts';
import { pruneFunnel } from '../src/funnel.ts';

const T = Date.UTC(2026, 10, 12, 12);
let db: Db;
let app: (r: Request) => Promise<Response>;
let time: number;
const call = (path: string, init: RequestInit = {}) => app(new Request(`http://localhost:8787/api${path}`, init));
const post = (event: unknown, extra: Record<string, unknown> = {}) => call('/funnel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, ...extra }) });
const funnel = async () => await (await call('/stats/funnel')).json() as { totals: Record<string, number>; days: { date: string }[] };

beforeEach(() => {
  db = createDb({ url: ':memory:' });
  time = T;
  app = createApp({ db, env: { TENDRIL_DEV_AUTH: '1', PUBLIC_ORIGIN: 'https://tendril.example' }, setupVersion: 0, now: () => time });
});
afterEach(() => { db.close(); });

describe('M1 funnel counters', () => {
  it('counts the two browser events by UTC day and exposes only aggregates', async () => {
    expect((await post('play_open')).status).toBe(204);
    expect((await post('play_open')).status).toBe(204);
    expect((await post('run_code')).status).toBe(204);
    const f = await funnel();
    expect(f.totals).toEqual({ play_open: 2, run_code: 1, daily_submit: 0, sign_in: 0 });
    expect(f.days).toEqual([{ date: '2026-11-12', play_open: 2, run_code: 1, daily_submit: 0, sign_in: 0 }]);
    expect(await db.query('SELECT * FROM funnel_counts ORDER BY event')).toEqual([{ day: '2026-11-12', event: 'play_open', count: 2 }, { day: '2026-11-12', event: 'run_code', count: 1 }]);
  });
  it('refuses server-side events, unknown names and extra fields from a client', async () => {
    for (const body of ['sign_in', 'daily_submit', 'bogus', 5, null]) expect((await post(body)).status).toBe(422);
    expect((await post('play_open', { user: 'x' })).status).toBe(422);
    expect((await funnel()).totals.play_open).toBe(0);
  });
  it('counts an accepted daily entry but not a duel entry or a rejected one', async () => {
    const res = await call('/dev/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName: 'Farmer' }) });
    expect(res.status).toBe(201);
    const login = await res.json() as { token: string };
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };
    const SMALL = [[0, 0, 0, 1], [2, 0, 1], [5, 0, 2, 1], [7, 0, 3], [9, 0, 3], [300, 0, 4], [303, 0, 0, 3], [305, 0, 5], [306, 0, 8, 1, 4]];
    const enter = (id: string, actions: unknown) => call(`/challenges/${id}/entries`, { method: 'POST', headers: auth, body: JSON.stringify({ rulesVersion: BASE_RULES_VERSION, actions }) });
    expect((await enter('d-2026-11-12', 'junk')).status).toBe(422);
    expect((await funnel()).totals.daily_submit).toBe(0);
    const ok = await enter('d-2026-11-12', SMALL);
    expect(ok.status).toBeLessThan(300);
    expect((await funnel()).totals.daily_submit).toBe(1);
    const duel = await (await call('/duels', { method: 'POST', headers: auth, body: JSON.stringify({ seed: 7 }) })).json() as { challengeId: string };
    expect((await enter(duel.challengeId, SMALL)).status).toBeLessThan(300);
    expect((await funnel()).totals.daily_submit).toBe(1);
  });
  it('prunes counters after 90 days', async () => {
    await post('play_open');
    time += 91 * 86_400_000;
    expect(await pruneFunnel(db, time)).toBe(1);
  });
});
