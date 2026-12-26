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

export interface GameChannelHandle {
  broadcastUpdate: (game: Omit<OnlineGame, 'seat'>) => void;
  unsubscribe: () => void;
}

/**
 * Lightweight Supabase Realtime Broadcast channel for instant (~50-120ms)
 * friend-game updates. Falls back cleanly to a no-op if env vars are absent.
 */
export function subscribeToGameChannel(
  gameId: string,
  onRemoteUpdate: () => void
): GameChannelHandle {
  const supabase = getClient();
  if (!supabase) {
    return {
      broadcastUpdate: () => {},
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
    .subscribe();

  return {
    broadcastUpdate: (game) => {
      void channel.send({
        type: 'broadcast',
        event: 'game-updated',
        payload: { id: game.id, number: game.number, movesLen: game.moves.length, status: game.status, at: Date.now() },
      });
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}
