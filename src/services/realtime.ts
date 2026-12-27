import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { OnlineGame } from './onlineGames';

const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';

export const isRealtimeConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (!isRealtimeConfigured) return null;
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 10 } },
    });
  }
  return client;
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

/**
 * Lightweight Supabase Realtime Broadcast channel for instant (~50-120ms)
 * friend-game updates and 5-second approval requests (takeback / hint).
 * Falls back cleanly to a no-op if env vars are absent.
 */
export function subscribeToGameChannel(
  gameId: string,
  onRemoteUpdate: () => void,
  handlers: GameChannelHandlers = {}
): GameChannelHandle {
  const supabase = getClient();
  if (!supabase) {
    return {
      broadcastUpdate: () => {},
      sendRequestTakeback: (by, requestId) => buildRequestPayload('takeback', by, requestId),
      sendRequestHint: (by, requestId) => buildRequestPayload('hint', by, requestId),
      respondToRequest: ({ requestId, type, by, accepted }) =>
        buildRequestPayload(type, by, requestId, accepted),
      unsubscribe: () => {},
    };
  }

  const channel = supabase.channel(`forkwise-game-${gameId}`, {
    config: { broadcast: { self: false } },
  });

  channel
    .on('broadcast', { event: 'game-updated' }, () => {
      onRemoteUpdate();
    })
    .on('broadcast', { event: 'request_takeback' }, ({ payload }) => {
      if (payload && handlers.onRequestTakeback) {
        handlers.onRequestTakeback(payload as GameApprovalRequestPayload);
      }
    })
    .on('broadcast', { event: 'request_hint' }, ({ payload }) => {
      if (payload && handlers.onRequestHint) {
        handlers.onRequestHint(payload as GameApprovalRequestPayload);
      }
    })
    .on('broadcast', { event: 'respond_request' }, ({ payload }) => {
      if (payload && handlers.onRespondRequest) {
        handlers.onRespondRequest(payload as GameApprovalRequestPayload);
      }
    })
    .subscribe();

  const sendEvent = (event: GameRequestEvent, payload: GameApprovalRequestPayload) => {
    void channel.send({
      type: 'broadcast',
      event,
      payload,
    });
  };

  return {
    broadcastUpdate: (game) => {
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
      void supabase.removeChannel(channel);
    },
  };
}
