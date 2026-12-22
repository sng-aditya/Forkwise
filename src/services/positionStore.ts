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
    return raw ? (JSON.parse(raw) as SavedPositionRecord[]) : [];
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

export function saveSharedPosition(
  input: Omit<SavedPositionRecord, 'position_id' | 'created_at' | 'status'>
): SavedPositionRecord {
  const record: SavedPositionRecord = {
    ...input,
    position_id: generatePositionId(),
    status: 'confirmed',
    created_at: new Date().toISOString(),
  };
  const all = loadAllPositions();
  all.unshift(record);
  saveAllPositions(all.slice(0, 100));
  return record;
}

export function getSharedPositionById(positionId: string): SavedPositionRecord | null {
  return loadAllPositions().find((p) => p.position_id === positionId) || null;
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
