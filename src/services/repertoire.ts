const STORAGE_KEY = 'forkwise_repertoire_v1';

export interface RepertoireLine {
  id: string;
  color: 'w' | 'b';
  eco: string;
  name: string;
  fen: string;
  moveSan: string;
  moveUci: string;
  createdAt: number;
  attempts: number;
  correct: number;
}

export interface SaveRepertoireInput {
  color: 'w' | 'b';
  eco: string;
  name: string;
  fen: string;
  moveSan: string;
  moveUci: string;
  id?: string;
}

function safeReadStorage(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function safeWriteStorage(lines: readonly RepertoireLine[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // ignore storage quota errors
  }
}

function isValidLine(value: unknown): value is RepertoireLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Partial<RepertoireLine>;
  return (
    typeof line.id === 'string' &&
    (line.color === 'w' || line.color === 'b') &&
    typeof line.eco === 'string' &&
    typeof line.name === 'string' &&
    typeof line.fen === 'string' &&
    typeof line.moveSan === 'string' &&
    typeof line.moveUci === 'string' &&
    typeof line.attempts === 'number' &&
    typeof line.correct === 'number'
  );
}

function makeLineId(color: 'w' | 'b', fen: string, moveUci: string): string {
  return `${color}:${fen.split(' ').slice(0, 4).join('_')}:${moveUci}`;
}

export function loadRepertoire(): RepertoireLine[] {
  const raw = safeReadStorage();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidLine);
  } catch {
    return [];
  }
}

export function saveRepertoireLine(input: SaveRepertoireInput): RepertoireLine {
  const existing = loadRepertoire();
  const id = input.id || makeLineId(input.color, input.fen, input.moveUci);
  const existingMatch = existing.find((line) => line.id === id);

  if (existingMatch) {
    const updated: RepertoireLine = {
      ...existingMatch,
      eco: input.eco || existingMatch.eco,
      name: input.name || existingMatch.name,
      moveSan: input.moveSan,
      moveUci: input.moveUci,
    };
    const next = existing.map((line) => (line.id === id ? updated : line));
    safeWriteStorage(next);
    return updated;
  }

  const created: RepertoireLine = {
    id,
    color: input.color,
    eco: input.eco,
    name: input.name,
    fen: input.fen,
    moveSan: input.moveSan,
    moveUci: input.moveUci,
    createdAt: Date.now(),
    attempts: 0,
    correct: 0,
  };

  safeWriteStorage([created, ...existing]);
  return created;
}

export function deleteRepertoireLine(id: string): RepertoireLine[] {
  const existing = loadRepertoire();
  const next = existing.filter((line) => line.id !== id);
  if (next.length !== existing.length) {
    safeWriteStorage(next);
  }
  return next;
}

export function recordRepertoireAttempt(
  id: string,
  correct: boolean
): RepertoireLine | null {
  const existing = loadRepertoire();
  let updated: RepertoireLine | null = null;

  const next = existing.map((line) => {
    if (line.id !== id) return line;
    updated = {
      ...line,
      attempts: line.attempts + 1,
      correct: correct ? line.correct + 1 : line.correct,
    };
    return updated;
  });

  if (updated) {
    safeWriteStorage(next);
  }
  return updated;
}
