import type { SupabaseClient } from '@supabase/supabase-js';

export type PositionVisibility = 'public' | 'unlisted' | 'private';

export interface SavedPositionRecord {
  position_id: string;
  owner_id: string;
  source_type: 'image_upload' | 'manual_setup';
  fen: string;
  piece_placement: string;
  orientation: 'white' | 'black';
  side_to_move: 'white' | 'black';
  castling_rights_known: boolean;
  en_passant_known: boolean;
  recognition_confidence: number;
  visibility: PositionVisibility;
  status: 'confirmed';
  created_at: string;
}

const POSITIONS_KEY = 'forkwise_shared_positions_v1';

const supabaseUrl = (import.meta.env?.VITE_SUPABASE_URL || '')
  .replace(/\/rest\/v1\/?$/, '')
  .replace(/\/+$/, '');
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';

let supabaseClient: SupabaseClient | null = null;

async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!supabaseClient) {
    const { createClient } = await import('@supabase/supabase-js');
    supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseClient;
}

function generatePositionId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = 'pos_';
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  }
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function loadAllPositions(): SavedPositionRecord[] {
  try {
    const raw = localStorage.getItem(POSITIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPositionRecord[]) : [];
  } catch {
    return [];
  }
}

function saveAllPositions(records: SavedPositionRecord[]) {
  try {
    localStorage.setItem(POSITIONS_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('Could not persist shared position (localStorage quota):', err);
  }
}

function cacheLocalPosition(record: SavedPositionRecord) {
  const all = loadAllPositions().filter((p) => p.position_id !== record.position_id);
  all.unshift(record);
  saveAllPositions(all.slice(0, 100));
}

export function saveSharedPosition(
  input: Omit<SavedPositionRecord, 'position_id' | 'created_at' | 'status'>
): SavedPositionRecord {
  const record: SavedPositionRecord = {
    ...input,
    position_id: generatePositionId(),
    status: 'confirmed',
    created_at: new Date().toISOString(),
  };
  cacheLocalPosition(record);
  return record;
}

export async function saveSharedPositionAsync(
  recordOrInput:
    | SavedPositionRecord
    | Omit<SavedPositionRecord, 'position_id' | 'created_at' | 'status'>
): Promise<SavedPositionRecord> {
  const record: SavedPositionRecord =
    'position_id' in recordOrInput && recordOrInput.position_id
      ? recordOrInput
      : {
          ...recordOrInput,
          position_id: generatePositionId(),
          status: 'confirmed',
          created_at: new Date().toISOString(),
        };

  // Persist immediately in localStorage so sharing works offline and instantaneously.
  cacheLocalPosition(record);

  const client = await getSupabaseClient();
  if (!client || record.visibility === 'private') {
    return record;
  }

  try {
    const { error } = await client.from('shared_positions').insert({
      position_id: record.position_id,
      owner_id: record.owner_id,
      source_type: record.source_type,
      fen: record.fen,
      piece_placement: record.piece_placement,
      orientation: record.orientation,
      side_to_move: record.side_to_move,
      castling_rights_known: record.castling_rights_known,
      en_passant_known: record.en_passant_known,
      recognition_confidence: record.recognition_confidence,
      visibility: record.visibility,
      status: record.status,
      created_at: record.created_at,
    });
    if (error) {
      console.warn('Could not sync shared position to Supabase:', error.message);
    }
  } catch (err) {
    console.warn('Offline or Supabase unavailable while saving shared position:', err);
  }

  return record;
}

export function getSharedPositionById(positionId: string): SavedPositionRecord | null {
  return loadAllPositions().find((p) => p.position_id === positionId) || null;
}

export async function loadSharedPositionAsync(
  positionId: string
): Promise<SavedPositionRecord | null> {
  const local = getSharedPositionById(positionId);
  if (local) return local;

  const client = await getSupabaseClient();
  if (!client || !positionId) return null;

  try {
    const { data, error } = await client
      .from('shared_positions')
      .select(
        'position_id, owner_id, source_type, fen, piece_placement, orientation, side_to_move, castling_rights_known, en_passant_known, recognition_confidence, visibility, status, created_at, expires_at'
      )
      .eq('position_id', positionId)
      .maybeSingle();

    if (error || !data) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) {
      return null;
    }

    const record: SavedPositionRecord = {
      position_id: data.position_id,
      owner_id: data.owner_id,
      source_type: data.source_type,
      fen: data.fen,
      piece_placement: data.piece_placement,
      orientation: data.orientation,
      side_to_move: data.side_to_move,
      castling_rights_known: Boolean(data.castling_rights_known),
      en_passant_known: Boolean(data.en_passant_known),
      recognition_confidence: Number(data.recognition_confidence ?? 1),
      visibility: data.visibility,
      status: data.status,
      created_at: data.created_at,
    };

    cacheLocalPosition(record);
    return record;
  } catch (err) {
    console.warn('Offline or Supabase unavailable while loading shared position:', err);
    return null;
  }
}

export function deleteSharedPosition(positionId: string) {
  saveAllPositions(loadAllPositions().filter((p) => p.position_id !== positionId));
}

export function buildShareablePositionUrl(positionId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://forkwise.com';
  return `${origin}/?position=${positionId}`;
}

export function readPositionIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('position');
  if (queryId) return queryId;

  const match = window.location.pathname.match(/^\/position\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}
