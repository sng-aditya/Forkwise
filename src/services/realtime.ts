import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { OnlineGame } from './onlineGames';

const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';

export const isRealtimeConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let clientPromise: Promise<SupabaseClient | null> | null = null;

function getClient(): Promise<SupabaseClient | null> {
  if (!isRealtimeConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) =>
        createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          realtime: { params: { eventsPerSecond: 10 } },
        })
      )
      .catch(() => {
        clientPromise = null;
        return null;
      });
  }
  return clientPromise;
}

export type GameRequestType = 'takeback' | 'hint';

export type GameRequestEvent = 'request_takeback' | 'request_hint' | 'respond_request';

export interface GameApprovalRequestPayload {
  requestId: string;
  type: GameRequestType;
  by: 'w' | 'b';
  expiresAt: number;
  accepted?: boolean;
}

export interface GameChannelHandlers {
  onRequestTakeback?: (payload: GameApprovalRequestPayload) => void;
  onRequestHint?: (payload: GameApprovalRequestPayload) => void;
  onRespondRequest?: (payload: GameApprovalRequestPayload) => void;
}

export interface GameChannelHandle {
  broadcastUpdate: (game: Omit<OnlineGame, 'seat'>) => void;
  sendRequestTakeback: (by: 'w' | 'b', requestId?: string) => GameApprovalRequestPayload;
  sendRequestHint: (by: 'w' | 'b', requestId?: string) => GameApprovalRequestPayload;
  respondToRequest: (
    payload: Pick<GameApprovalRequestPayload, 'requestId' | 'type' | 'by' | 'accepted'>
  ) => GameApprovalRequestPayload;
  unsubscribe: () => void;
}

const REQUEST_TTL_MS = 5000;

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildRequestPayload(
  type: GameRequestType,
  by: 'w' | 'b',
  requestId?: string,
  accepted?: boolean
): GameApprovalRequestPayload {
  const payload: GameApprovalRequestPayload = {
    requestId: requestId || createRequestId(),
    type,
    by,
    expiresAt: Date.now() + REQUEST_TTL_MS,
  };
  if (typeof accepted === 'boolean') {
    payload.accepted = accepted;
  }
  return payload;
}

function isValidRequestPayload(raw: unknown): raw is GameApprovalRequestPayload {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Record<string, unknown>;
  if (typeof p.requestId !== 'string' || p.requestId.length === 0 || p.requestId.length > 100) return false;
  if (p.type !== 'takeback' && p.type !== 'hint') return false;
  if (p.by !== 'w' && p.by !== 'b') return false;
  if (typeof p.expiresAt !== 'number' || !Number.isFinite(p.expiresAt)) return false;
  if (p.accepted !== undefined && typeof p.accepted !== 'boolean') return false;
  return true;
}

/**
 * Lightweight Supabase Realtime Broadcast channel for instant (~50-120ms)
 * friend-game updates and approval requests (takeback / hint).
 * Dynamically loads `@supabase/supabase-js` and falls back cleanly to a no-op
 * if env vars are absent.
 */
export function subscribeToGameChannel(
  gameId: string,
  onRemoteUpdate: () => void,
  handlers: GameChannelHandlers = {}
): GameChannelHandle {
  let channel: RealtimeChannel | null = null;
  let supabaseRef: SupabaseClient | null = null;
  let unsubscribed = false;

  if (isRealtimeConfigured) {
    void getClient().then((supabase) => {
      if (unsubscribed || !supabase) return;
      supabaseRef = supabase;
      const ch = supabase.channel(`forkwise-game-${gameId}`, {
        config: { broadcast: { self: false } },
      });
      ch
        .on('broadcast', { event: 'game-updated' }, () => {
          onRemoteUpdate();
        })
        .on('broadcast', { event: 'request_takeback' }, ({ payload }) => {
          if (isValidRequestPayload(payload) && handlers.onRequestTakeback) {
            handlers.onRequestTakeback(payload);
          }
        })
        .on('broadcast', { event: 'request_hint' }, ({ payload }) => {
          if (isValidRequestPayload(payload) && handlers.onRequestHint) {
            handlers.onRequestHint(payload);
          }
        })
        .on('broadcast', { event: 'respond_request' }, ({ payload }) => {
          if (isValidRequestPayload(payload) && handlers.onRespondRequest) {
            handlers.onRespondRequest(payload);
          }
        })
        .subscribe();
      channel = ch;
    });
  }

  const sendEvent = (event: GameRequestEvent, payload: GameApprovalRequestPayload) => {
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event,
      payload,
    });
  };

  return {
    broadcastUpdate: (game) => {
      if (!channel) return;
      void channel.send({
        type: 'broadcast',
        event: 'game-updated',
        payload: { id: game.id, number: game.number, movesLen: game.moves.length, status: game.status, at: Date.now() },
      });
    },
    sendRequestTakeback: (by, requestId) => {
      const payload = buildRequestPayload('takeback', by, requestId);
      sendEvent('request_takeback', payload);
      return payload;
    },
    sendRequestHint: (by, requestId) => {
      const payload = buildRequestPayload('hint', by, requestId);
      sendEvent('request_hint', payload);
      return payload;
    },
    respondToRequest: ({ requestId, type, by, accepted }) => {
      const payload = buildRequestPayload(type, by, requestId, accepted);
      sendEvent('respond_request', payload);
      return payload;
    },
    unsubscribe: () => {
      unsubscribed = true;
      if (channel && supabaseRef) {
        void supabaseRef.removeChannel(channel);
      }
      channel = null;
    },
  };
}
