import type { Goal, LogEntry, Twist } from '@tendril/sim/src/index.ts';

export interface FarmResponse {
  id: string; seed: number; startedAtMs: number; /** Absent from an old server: 0. */ restedMs?: number; tick: number;
  checkpoint: string; checkpointHash: string; rulesVersion: number;
  coins: number; netWorth: number;
}
export interface LeaderEntry {
  rank: number; userId: string; displayName: string; farmId: string;
  netWorth: number; growth24h: number; tick: number; verifiedAtMs: number;
}
export interface DailyEntry { rank: number; userId: string; displayName: string; netWorth: number; submittedAtMs: number }
export interface Profile { id: string; login: string; displayName: string; avatarUrl: string | null }
/** rank is null beyond the top 500; nextSyncMs is how long the server would like the client to wait before the next sync. */
export interface ChunkResponse { tick: number; checkpointHash: string; netWorth: number; rank: number | null; nextSyncMs?: number }
export interface ReplayResponse {
  seed: number; rulesVersion: number;
  chunks: { fromTick: number; toTick: number; actions: LogEntry[] }[];
  nextFromTick: number | null;
}
export interface ChallengeInfo {
  id: string; kind: 'daily' | 'season' | 'duel'; number: number | null; seed: number; ticks: number; par: number | null;
  opensAt: number | null; closesAt: number | null; rulesVersion: number;
  /** How the starting conditions derive from the seed (0 plain farm, 1 the day's modifiers). Absent from an old server: 0. */ setupVersion?: number;
  players: number; best: number | null;
  /** The day's market (rules v4): prices in centicoins and multipliers in permille of base, index = item id, plus yesterday's observed shares. Absent or null: base prices. */
  market?: { prices: number[]; multipliers: number[]; shares: number[] | null } | null;
  /** Daily briefs (setup version 2). The client draws the same brief locally from `seed` and `briefSource`; these are what the server says. */
  brief?: { goal: Goal; twists: Twist[]; notice: string; labels: string[] } | null;
  /** Farms the program also runs on at close (2 on a daily, 4 on a season, 0 on a duel). */
  hiddenFarms?: number;
  /** World seeds of the hidden farms; null until the challenge has closed. */
  siblingSeeds?: number[] | null;
  /** A duel copied from a brief challenge: which kind it copied (needed to draw the same brief). */
  briefSource?: 'daily' | 'season';
  /** Client only: a practice farm never reaches the server. `farmSeed` is the world seed when it differs from the brief seed. */
  practice?: boolean; farmSeed?: number;
  /** Client only: the server could not be reached on a brief day, so this is a random practice brief and today's real one is not playable. */
  offline?: boolean;
}
export interface EntryResult {
  entryId: string; netWorth: number; parTick: number | null; tokens: number | null; mosaic: string;
  ranks: { wealth: number | null; speed: number | null; brevity: number | null }; percentile: number | null; improved: boolean; total: number;
  /** Briefs: the visible farm's score, the final score over all farms (null until the hidden farms are scored) and whether it is still provisional. */
  score?: number | null; finalScore?: number | null; finalParTick?: number | null; provisional?: boolean;
}
/** The few board fields the client reads (the machine rival). `score` is the visible farm's goal score on a brief day; `finalScore` is set once the hidden farms are scored. */
export interface BoardEntry { rank: number; login: string; value: number; authorKind: 'human' | 'model'; model: string | null; score?: number | null; finalScore?: number | null; provisional?: boolean }
export interface DuelPage {
  id: string; seed: number; ticks: number; par: number | null; rulesVersion: number; createdAt: number;
  challenger: { login: string; displayName: string; avatarUrl: string | null } | null;
  entry: { entryId: string; netWorth: number; parTick: number | null; mosaic: string | null } | null;
  accepted: number; viewer: { isChallenger: boolean; accepted: boolean; entryId: string | null } | null;
}
export interface RatingTier { key: string; name: string; floor: number; next: number | null }
export interface RatingChange {
  place: number; field: number; delta: number; before: number; rating: number; tier: RatingTier; previousTier: RatingTier;
  promoted: boolean; provisional: boolean; events: number; entryId: string;
}
export interface LatestRating {
  challengeId: string; kind: 'daily' | 'season'; closesAt: number;
  overall: RatingChange | null; speed: RatingChange | null; brevity: RatingChange | null;
}
export interface PacketSummary {
  id: string; name: string; note: string; tags: string[]; origin: string; plants: number; plantsThisWeek: number; parentId: string | null; createdAt: number;
  author: { login: string; displayName: string; avatarUrl: string | null };
}
export interface PacketPage extends PacketSummary { source: string }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'ApiError'; }
}

const TOKEN_KEY = 'tendril.token';
const DESKTOP = typeof location !== 'undefined' && location.protocol === 'app:';
// Must equal DEFAULT_API_ORIGIN in electron/config.cjs (checked by navigation.test.cjs).
const DEFAULT_DESKTOP_API_ORIGIN = 'https://tendril.hokora.xyz';
export const API_ORIGIN: string = (import.meta.env.VITE_API_ORIGIN as string | undefined) ?? (DESKTOP ? DEFAULT_DESKTOP_API_ORIGIN : '');

export class FarmApi {
  constructor(readonly token: string | null = readToken(), readonly base = `${API_ORIGIN}/api`) {}

  private async request<T>(route: string, method = 'GET', body?: unknown): Promise<T> {
    const headers: Record<string, string> = { 'X-Tendril-Client': '1' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response: Response;
    try {
      response = await fetch(this.base + route, {
        method, headers, credentials: API_ORIGIN ? 'omit' : 'same-origin',
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ApiError(0, 'The Tendril server is unreachable. Your farm keeps running locally.');
    }
    if (response.status === 204) return undefined as T;
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new ApiError(response.status, 'The server returned an unexpected response.');
    }
    const data = await response.json();
    if (!response.ok) throw new ApiError(response.status, typeof data?.error === 'string' ? data.error : 'The server rejected the request.');
    return data as T;
  }

  me(): Promise<{ profile: Profile }> { return this.request('/me'); }
  /** A player page: only the streak is used here (consecutive UTC days of daily challenges). */
  player(login: string): Promise<{ streak: { current: number; best: number; lastDay: string | null } }> { return this.request(`/players/${encodeURIComponent(login)}`); }
  logout(): Promise<void> { return this.request('/auth/logout', 'POST', {}); }
  pollDesktop(nonce: string): Promise<{ token: string; profile: Profile }> { return this.request('/auth/desktop/poll', 'POST', { nonce }); }
  login(displayName: string): Promise<{ token: string; profile: { id: string; displayName: string } }> {
    return this.request('/dev/login', 'POST', { displayName });
  }
  farm(): Promise<FarmResponse> { return this.request('/farms/me'); }
  /** Rests the farm's clock if it is more than 6 hours behind. `atTick` is this device's own tick, which the server never rests below. */
  wake(atTick: number): Promise<FarmResponse & { restedNowMs: number }> { return this.request('/farms/wake', 'POST', { atTick }); }
  createFarm(): Promise<FarmResponse> { return this.request('/farms', 'POST', {}); }
  submit(id: string, chunk: { fromTick: number; toTick: number; actions: LogEntry[]; rulesVersion: number; checkpointHash: string }): Promise<ChunkResponse> {
    return this.request(`/farms/${encodeURIComponent(id)}/chunks`, 'POST', chunk);
  }
  leaderboard(board: 'networth' | 'growth'): Promise<{ board: 'networth' | 'growth'; entries: LeaderEntry[] }> {
    return this.request(`/leaderboard?board=${board}&limit=20`);
  }
  replay(id: string, fromTick = 0): Promise<ReplayResponse> { return this.request(`/farms/${encodeURIComponent(id)}/replay?fromTick=${fromTick}&limit=1`); }
  challenge(id: string): Promise<ChallengeInfo> { return this.request(`/challenges/${encodeURIComponent(id)}`); }
  /** The top entries of one author kind, for the machine rival. Never blocks play: callers ignore failures. */
  challengeBoard(id: string, author: 'human' | 'model', limit = 5): Promise<{ entries: BoardEntry[] }> {
    return this.request(`/challenges/${encodeURIComponent(id)}/board?author=${author}&limit=${limit}`);
  }
  createDuel(body: { seed: number; ticks: number; from?: string }): Promise<{ challengeId: string }> { return this.request('/duels', 'POST', body); }
  duel(id: string): Promise<DuelPage> { return this.request(`/duels/${encodeURIComponent(id)}`); }
  acceptDuel(id: string): Promise<{ accepted: true; changed: boolean; challenger: { login: string; displayName: string } }> {
    return this.request(`/duels/${encodeURIComponent(id)}/accept`, 'POST', {});
  }
  submitEntry(id: string, body: { rulesVersion: number; actions: LogEntry[]; source?: string; sourcePublic?: boolean; authorKind?: 'human' | 'model'; model?: string }): Promise<EntryResult> {
    return this.request(`/challenges/${encodeURIComponent(id)}/entries`, 'POST', body);
  }
  packets(sort: 'popular' | 'new', limit = 12): Promise<{ sort: string; packets: PacketSummary[] }> { return this.request(`/packets?sort=${sort}&limit=${limit}`); }
  packet(id: string): Promise<PacketPage> { return this.request(`/packets/${encodeURIComponent(id)}`); }
  sharePacket(body: { name: string; note?: string; tags?: string[]; source: string; parentId?: string | null; origin: 'endless' | 'sandbox' }): Promise<{ id: string; parentId: string | null }> {
    return this.request('/packets', 'POST', body);
  }
  plantPacket(id: string): Promise<{ planted: true; plants: number }> { return this.request(`/packets/${encodeURIComponent(id)}/plant`, 'POST', {}); }
  /** Newest rated contest for the signed-in player; `latest` is null before the first rated close. */
  ratingLatest(): Promise<{ latest: LatestRating | null }> { return this.request('/ratings/me/latest'); }
  /** The signed-in player's saved workbench layout: the JSON string the client wrote, or null if none. */
  layout(): Promise<{ layout: string | null }> { return this.request('/me/layout'); }
  saveLayout(layout: string): Promise<{ layout: string }> { return this.request('/me/layout', 'PUT', { layout }); }
  daily(): Promise<{ date: string; seed: number; ticks: number; rulesVersion: number }> { return this.request('/daily'); }
  submitDaily(body: { date: string; rulesVersion: number; actions: LogEntry[] }): Promise<{ netWorth: number; rank: number; best: number }> {
    return this.request('/daily/submit', 'POST', body);
  }
  dailyLeaderboard(date: string): Promise<{ date: string; entries: DailyEntry[] }> {
    return this.request(`/daily/leaderboard?date=${encodeURIComponent(date)}&limit=20`);
  }
}

const HINT_KEY = 'tendril.signedin';
/** A sign-in marker, so a visitor who never signed in does not trigger a /api/me request (and a console 401) on every load. */
export function signedInHint(): boolean { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } }
export function setSignedInHint(on: boolean): void { try { if (on) localStorage.setItem(HINT_KEY, '1'); else localStorage.removeItem(HINT_KEY); } catch { /* private mode */ } }

export function readToken(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function writeToken(token: string | null): void {
  try { if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
}

export const SIGN_IN_TIMEOUT_MS = 5 * 60_000;
const POLL_INTERVAL_MS = 2000;
export const isDesktop = DESKTOP;

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/**
 * Web: full-page redirect through GitHub, resolves null. Desktop: the system browser plus a one-time
 * nonce poll that gives up after five minutes. Resolves null when `signal` aborts (the player cancelled).
 */
export async function signIn(signal: AbortSignal = new AbortController().signal): Promise<Profile | null> {
  if (!DESKTOP) {
    setSignedInHint(true);
    location.href = `/api/auth/github?return=${encodeURIComponent(location.pathname + location.search)}`;
    return null;
  }
  const bridge = (window as unknown as { tendrilDesktop?: { openExternal(u: string): void } }).tendrilDesktop;
  if (!bridge) throw new Error('This desktop build cannot open the system browser.');
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  bridge.openExternal(`${API_ORIGIN}/api/auth/github?desktop=${nonce}`);
  const api = new FarmApi(null);
  const deadline = Date.now() + SIGN_IN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await abortableSleep(POLL_INTERVAL_MS, signal);
    if (signal.aborted) return null;
    try {
      const res = await api.pollDesktop(nonce);
      if (res?.token) { writeToken(res.token); setSignedInHint(true); return res.profile; }
    } catch (e) {
      // 404/202: not approved yet. 0: offline blip. Anything else ends the attempt.
      if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 202 && e.status !== 0)) throw e;
    }
  }
  throw new Error('Sign-in timed out.');
}

/** Desktop: site links (docs, leaderboard, home) open in the system browser; the main process only allows fixed pages. Web: normal links. */
export function wireSiteLinks(): void {
  const bridge = (window as unknown as { tendrilDesktop?: { openExternal(u: string): void } }).tendrilDesktop;
  if (!bridge) return;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-site-link]')) {
    const path = link.getAttribute('href')!.replace(/^\.\.\//, '/');
    link.addEventListener('click', (event) => { event.preventDefault(); bridge.openExternal(`${API_ORIGIN}${path}`); });
  }
}
