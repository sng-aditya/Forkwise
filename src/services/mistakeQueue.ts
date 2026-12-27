import type { AnalyzedMove } from '../types/chess';

const STORAGE_KEY = 'forkwise_mistake_queue_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export const LEITNER_INTERVALS_DAYS = [1, 3, 7, 21] as const;

export type MistakeSeverity = 'blunder' | 'mistake';

export interface MistakeCard {
  id: string;
  gameId: string;
  gameLabel: string;
  plyNumber: number;
  moveNumber: number;
  playerColor: 'w' | 'b';
  fenBefore: string;
  playedSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  classification: MistakeSeverity;
  reason: string;
  cpLoss: number;
  /** Leitner box index: 0 (1d) -> 1 (3d) -> 2 (7d) -> 3 (21d). */
  box: number;
  intervalDays: number;
  dueAt: number;
  lastReviewedAt: number | null;
  reps: number;
  lapses: number;
  createdAt: number;
}

function safeReadStorage(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function safeWriteStorage(cards: readonly MistakeCard[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // ignore storage quota errors
  }
}

function isValidMistakeCard(value: unknown): value is MistakeCard {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<MistakeCard>;
  return (
    typeof c.id === 'string' &&
    typeof c.gameId === 'string' &&
    typeof c.fenBefore === 'string' &&
    typeof c.bestMoveUci === 'string' &&
    (c.playerColor === 'w' || c.playerColor === 'b') &&
    (c.classification === 'blunder' || c.classification === 'mistake') &&
    typeof c.dueAt === 'number'
  );
}

export function loadMistakeCards(): MistakeCard[] {
  const raw = safeReadStorage();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidMistakeCard);
  } catch {
    return [];
  }
}

export function extractMistakesFromMoves(
  gameId: string,
  moves: readonly AnalyzedMove[],
  gameLabel?: string,
  now: number = Date.now()
): MistakeCard[] {
  const label = gameLabel || `Game ${gameId.slice(0, 6)}`;
  const cards: MistakeCard[] = [];

  for (const m of moves) {
    if (m.moveClassification !== 'blunder' && m.moveClassification !== 'mistake') {
      continue;
    }
    if (!m.bestMoveUci || !m.fenBefore) {
      continue;
    }
    const id = `${gameId}:${m.plyNumber}`;
    cards.push({
      id,
      gameId,
      gameLabel: `${label} · Move ${m.moveNumber}`,
      plyNumber: m.plyNumber,
      moveNumber: m.moveNumber,
      playerColor: m.playerColor,
      fenBefore: m.fenBefore,
      playedSan: m.sanNotation,
      bestMoveUci: m.bestMoveUci,
      bestMoveSan: m.bestMoveSan || m.bestMoveUci,
      classification: m.moveClassification,
      reason:
        m.tacticalReason ||
        `Best move was ${m.bestMoveSan || m.bestMoveUci} instead of ${m.sanNotation}.`,
      cpLoss: Math.round(Math.abs(m.evaluationLoss)),
      box: 0,
      intervalDays: LEITNER_INTERVALS_DAYS[0],
      dueAt: now,
      lastReviewedAt: null,
      reps: 0,
      lapses: 0,
      createdAt: now,
    });
  }

  return cards;
}

export function addMistakeCards(cards: readonly MistakeCard[]): MistakeCard[] {
  if (cards.length === 0) return loadMistakeCards();
  const existing = loadMistakeCards();
  const existingIds = new Set(existing.map((c) => c.id));
  const additions = cards.filter((c) => !existingIds.has(c.id));
  if (additions.length === 0) return existing;

  const next = [...existing, ...additions];
  safeWriteStorage(next);
  return next;
}

export function getDueMistakeCards(now: number = Date.now()): MistakeCard[] {
  return loadMistakeCards()
    .filter((c) => c.dueAt <= now)
    .sort((a, b) => {
      if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
      if (a.classification !== b.classification) {
        return a.classification === 'blunder' ? -1 : 1;
      }
      return b.cpLoss - a.cpLoss;
    });
}

export function recordMistakeReview(
  id: string,
  correct: boolean,
  now: number = Date.now()
): MistakeCard | null {
  const existing = loadMistakeCards();
  let updatedCard: MistakeCard | null = null;

  const next = existing.map((card) => {
    if (card.id !== id) return card;

    const maxBox = LEITNER_INTERVALS_DAYS.length - 1;
    const nextBox = correct ? Math.min(maxBox, card.box + 1) : 0;
    const nextIntervalDays = LEITNER_INTERVALS_DAYS[nextBox];

    updatedCard = {
      ...card,
      box: nextBox,
      intervalDays: nextIntervalDays,
      dueAt: now + nextIntervalDays * DAY_MS,
      lastReviewedAt: now,
      reps: card.reps + 1,
      lapses: correct ? card.lapses : card.lapses + 1,
    };
    return updatedCard;
  });

  if (updatedCard) {
    safeWriteStorage(next);
  }
  return updatedCard;
}

export function removeMistakeCard(id: string): MistakeCard[] {
  const existing = loadMistakeCards();
  const next = existing.filter((card) => card.id !== id);
  if (next.length !== existing.length) {
    safeWriteStorage(next);
  }
  return next;
}
