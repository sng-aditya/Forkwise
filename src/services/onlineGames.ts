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
}

interface GameReply { game: OnlineGame; sessionToken?: string }
export async function gameRequest(input: Record<string, unknown>): Promise<GameReply> {
  const response = await fetch('/api/games', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.game) throw new Error(body?.error || 'Game service unavailable. Please try again.');
  return body as GameReply;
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
