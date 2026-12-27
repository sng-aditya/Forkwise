export interface OnlineGame {
  id: string;
  number: number;
  status: 'waiting' | 'active' | 'finished';
  seat: 'w' | 'b' | null;
  players: Record<'w' | 'b', string | null>;
  moves: string[];
  fen: string;
  turn: 'w' | 'b';
  initialSeconds: number;
  incrementSeconds: number;
  clocks: Record<'w' | 'b', number>;
  runningSince: number | null;
  serverNow: number;
  result: string;
  reason: string | null;
  drawOffer: 'w' | 'b' | null;
  rematchRequests: ('w' | 'b')[];
  version?: number;
  seq?: number;
  updatedAt?: number;
}

export interface GameReply {
  game: OnlineGame;
  sessionToken?: string;
  rttMs?: number;
  clockOffsetMs?: number;
  receivedAt?: number;
}

export interface GameRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ReconciledOnlineClocks {
  w: number;
  b: number;
  estimatedServerNow: number;
  elapsedMs: number;
  runningSide: 'w' | 'b' | null;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

/**
 * Estimates the offset to add to local wall clock (`Date.now()`) to approximate
 * server time, using half the measured request round-trip time (RTT/2).
 */
export function estimateServerOffsetMs({
  serverNow,
  sentAt,
  receivedAt,
}: {
  serverNow: number;
  sentAt: number;
  receivedAt: number;
}): number {
  const rttMs = Math.max(0, receivedAt - sentAt);
  const midpoint = sentAt + rttMs / 2;
  return serverNow - midpoint;
}

/**
 * Computes authoritative remaining clocks (in milliseconds) at `clientNow`,
 * accounting for the measured server clock offset while keeping the server as
 * the source of truth.
 */
export function reconcileOnlineClocks(
  game: Pick<OnlineGame, 'status' | 'initialSeconds' | 'runningSince' | 'turn' | 'clocks'>,
  clientNow: number,
  serverOffsetMs = 0,
): ReconciledOnlineClocks {
  const safeW = Math.max(0, game.clocks.w);
  const safeB = Math.max(0, game.clocks.b);
  const estimatedServerNow = clientNow + serverOffsetMs;

  if (game.status !== 'active' || !game.initialSeconds || game.runningSince === null) {
    return { w: safeW, b: safeB, estimatedServerNow, elapsedMs: 0, runningSide: null };
  }

  const elapsedMs = Math.max(0, estimatedServerNow - game.runningSince);
  return {
    w: game.turn === 'w' ? Math.max(0, safeW - elapsedMs) : safeW,
    b: game.turn === 'b' ? Math.max(0, safeB - elapsedMs) : safeB,
    estimatedServerNow,
    elapsedMs,
    runningSide: game.turn,
  };
}

const STATUS_RANK: Record<OnlineGame['status'], number> = {
  waiting: 0,
  active: 1,
  finished: 2,
};

function numericVersion(game: OnlineGame): number | null {
  if (typeof game.version === 'number' && Number.isFinite(game.version)) return game.version;
  if (typeof game.seq === 'number' && Number.isFinite(game.seq)) return game.seq;
  return null;
}

/**
 * Returns true if `incoming` is older than `current` and should be discarded
 * to prevent stale poll/broadcast snapshots from rolling back UI state.
 */
export function isStaleGameSnapshot(current: OnlineGame | null | undefined, incoming: OnlineGame): boolean {
  if (!current) return false;
  if (current.id !== incoming.id) return false;

  if (incoming.number < current.number) return true;
  if (incoming.number > current.number) return false;

  const currentVersion = numericVersion(current);
  const incomingVersion = numericVersion(incoming);
  if (currentVersion !== null && incomingVersion !== null) {
    if (incomingVersion < currentVersion) return true;
    if (incomingVersion > currentVersion) return false;
  }

  if (incoming.moves.length < current.moves.length) return true;
  if (incoming.moves.length > current.moves.length) return false;

  if (STATUS_RANK[incoming.status] < STATUS_RANK[current.status]) return true;
  if (STATUS_RANK[incoming.status] > STATUS_RANK[current.status]) return false;

  if (
    typeof current.updatedAt === 'number' &&
    typeof incoming.updatedAt === 'number' &&
    incoming.updatedAt < current.updatedAt
  ) {
    return true;
  }

  if (incoming.serverNow < current.serverNow) return true;
  return false;
}

/**
 * Merges an incoming online game snapshot against the current snapshot,
 * ignoring stale payloads.
 */
export function mergeGameSnapshot(
  current: OnlineGame | null | undefined,
  incoming: OnlineGame,
): { game: OnlineGame; accepted: boolean; stale: boolean } {
  if (isStaleGameSnapshot(current, incoming)) {
    return { game: current as OnlineGame, accepted: false, stale: true };
  }
  return { game: incoming, accepted: true, stale: false };
}

export async function gameRequest(
  input: Record<string, unknown>,
  options: GameRequestOptions = {},
): Promise<GameReply> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const sentAt = Date.now();
  try {
    const response = await fetch('/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    const receivedAt = Date.now();
    if (!response.ok || !body?.game) {
      throw new Error(body?.error || 'Game service unavailable. Please try again.');
    }
    const rttMs = Math.max(0, receivedAt - sentAt);
    const clockOffsetMs =
      typeof body.game.serverNow === 'number'
        ? estimateServerOffsetMs({ serverNow: body.game.serverNow, sentAt, receivedAt })
        : 0;
    return { ...(body as GameReply), rttMs, clockOffsetMs, receivedAt };
  } catch (err) {
    if (timedOut) {
      throw new Error('Game service timed out. Please try again.');
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Immediate state refresh helper for reconnect, visibility resume, or manual retry.
 */
export function refreshOnlineGame(
  id: string,
  sessionToken: string | null,
  options: GameRequestOptions = {},
): Promise<GameReply> {
  return gameRequest({ action: 'state', id, sessionToken }, options);
}

export function readGameSession(id: string): string | null {
  try { return sessionStorage.getItem(`forkwise-game-${id}`); } catch { return null; }
}

export function saveGameSession(id: string, token: string) {
  try { sessionStorage.setItem(`forkwise-game-${id}`, token); } catch { /* Session storage may be unavailable. */ }
}

export function gameInviteUrl(id: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('game', id);
  return url.toString();
}

export function gameIdFromUrl(value: string): string | null {
  try {
    const id = new URL(value).searchParams.get('game');
    return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : null;
  } catch { return null; }
}
