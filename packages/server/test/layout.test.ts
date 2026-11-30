import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, createDb } from '../src/index.ts';
import type { Db, Profile } from '../src/index.ts';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let db: Db;
let app: (request: Request) => Promise<Response>;

async function call(path: string, o: { token?: string; body?: unknown; method?: string } = {}) {
  const headers = new Headers();
  if (o.token) headers.set('Authorization', `Bearer ${o.token}`);
  if (o.body !== undefined) headers.set('Content-Type', 'application/json');
  const res = await app(new Request(`http://localhost:8787/api${path}`, { method: o.method ?? (o.body !== undefined ? 'POST' : 'GET'), headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined }));
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as Json };
}
const login = async (name: string) => (await call('/dev/login', { body: { displayName: name } })).json as { token: string; profile: Profile };
const saved = JSON.stringify({ v: 1, at: 5, layout: { grid: {} }, panels: ['farm', 'code'] });

beforeEach(() => { db = createDb({ url: ':memory:' }); app = createApp({ db, env: { TENDRIL_DEV_AUTH: '1', PUBLIC_ORIGIN: 'https://tendril.example' }, setupVersion: 0 }); });
afterEach(() => db.close());

describe('workbench layout on the account (W4)', () => {
  it('stores one layout per player and gives it back', async () => {
    const ann = await login('Ann'); const bo = await login('Bo');
    expect((await call('/me/layout', { token: ann.token })).json.layout).toBeNull();
    expect((await call('/me/layout', { token: ann.token, method: 'PUT', body: { layout: saved } })).status).toBe(200);
    expect((await call('/me/layout', { token: ann.token })).json.layout).toBe(saved);
    expect((await call('/me/layout', { token: bo.token })).json.layout).toBeNull();
    const newer = JSON.stringify({ v: 1, at: 9, layout: {}, panels: ['farm', 'code', 'bots'] });
    await call('/me/layout', { token: ann.token, method: 'PUT', body: { layout: newer } });
    expect((await call('/me/layout', { token: ann.token })).json.layout).toBe(newer);
  });

  it('needs a sign-in and refuses anything that is not a small layout', async () => {
    const ann = await login('Ann');
    expect((await call('/me/layout')).status).toBe(401);
    expect((await call('/me/layout', { method: 'PUT', body: { layout: saved } })).status).toBe(401);
    const put = (body: unknown) => call('/me/layout', { token: ann.token, method: 'PUT', body });
    expect((await put({ layout: 5 })).status).toBe(400);
    expect((await put({ layout: 'not json' })).status).toBe(400);
    expect((await put({ layout: '[]' })).status).toBe(400);
    expect((await put({ layout: JSON.stringify({ v: 1, layout: {}, panels: [1] }) })).status).toBe(400);
    expect((await put({ layout: 'x'.repeat(16_001) })).status).toBe(400);
    expect((await put({ layout: saved, extra: 1 })).status).toBe(400);
    expect((await call('/me/layout', { token: ann.token })).json.layout).toBeNull();
  });
});
