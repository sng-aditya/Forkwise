import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Crown,
  Dumbbell,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Target,
  Trophy,
  WifiOff,
  XCircle,
  Zap,
} from 'lucide-react';
import { MASTER_CLASSIC_PUZZLES } from '../data/masterPuzzles';
import {
  PUZZLE_BANK,
  type BankPuzzle,
  type PuzzleDifficulty,
} from '../data/puzzlesBank';
import { fetchLichessDailyPuzzleResult, type LichessDailyPuzzle } from '../services/lichessApi';
import {
  addMistakeCards,
  extractMistakesFromMoves,
  getDueMistakeCards,
  loadMistakeCards,
  recordMistakeReview,
  type MistakeCard,
} from '../services/mistakeQueue';
import type { BoardTheme, PieceTheme, SavedGame } from '../types/chess';
import { extractTrainingPuzzles } from '../utils/insights';
import { soundEngine } from '../utils/sound';
import { ChessBoard } from './ChessBoard';

const STREAK_KEY = 'forkwise_training_streak_v1';
const SOLVED_KEY = 'forkwise_solved_puzzles_v1';
const RATING_KEY = 'forkwise_puzzle_rating_v1';
const DAILY_KEY = 'forkwise_puzzle_daily_v1';
const BEST_STREAK_KEY = 'forkwise_puzzle_best_streak_v1';
const DEFAULT_RATING = 1200;
const DAILY_GOAL = 10;

type PuzzleThemeFilter =
  | 'all'
  | 'mate1'
  | 'mate2'
  | 'mate3'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'backRank'
  | 'endgame'
  | 'tactics'
  | 'classics';

const DIFFICULTY_OPTIONS: ReadonlyArray<{ id: PuzzleDifficulty; label: string }> = [
  { id: 'all', label: 'All Levels' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'gm', label: 'GM' },
];

const CATEGORY_OPTIONS: ReadonlyArray<{ id: PuzzleThemeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mate1', label: 'Mate in 1' },
  { id: 'mate2', label: 'Mate in 2' },
  { id: 'tactics', label: 'Tactics' },
  { id: 'classics', label: 'Classics' },
];

function countFenPieces(fen: string): number {
  const board = fen.split(' ')[0] ?? '';
  let count = 0;
  for (let i = 0; i < board.length; i += 1) {
    const ch = board[i];
    if (/[pnbrqkPNBRQK]/.test(ch)) count += 1;
  }
  return count;
}

function getPuzzleThemes(puzzle: BankPuzzle): string[] {
  const maybeThemes = (puzzle as BankPuzzle & { themes?: string[] }).themes;
  return Array.isArray(maybeThemes) ? maybeThemes.map((t) => t.toLowerCase()) : [];
}

function matchesThemeFilter(puzzle: BankPuzzle, filter: PuzzleThemeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'classics') return false;

  const themes = getPuzzleThemes(puzzle);
  const text = `${puzzle.label} ${puzzle.hint} ${puzzle.category}`.toLowerCase();

  switch (filter) {
    case 'mate1':
      return puzzle.category === 'mate1' || themes.includes('mate1');
    case 'mate2':
      return puzzle.category === 'mate2' || themes.includes('mate2');
    case 'mate3':
      return (
        puzzle.category === 'mate3' ||
        themes.includes('mate3') ||
        /mate in 3|\bm3\b/.test(text)
      );
    case 'fork':
      return themes.includes('fork') || /\bfork\b|double attack/.test(text);
    case 'pin':
      return themes.includes('pin') || /\bpin\b|pinned/.test(text);
    case 'skewer':
      return themes.includes('skewer') || /\bskewer\b/.test(text);
    case 'backRank':
      return (
        themes.includes('backrank') ||
        themes.includes('back_rank') ||
        themes.includes('back-rank') ||
        /back[- ]rank|8th rank/.test(text)
      );
    case 'endgame':
      return (
        themes.includes('endgame') ||
        /\bendgame\b|cornered|cut off/.test(text) ||
        countFenPieces(puzzle.fen) <= 10
      );
    case 'tactics':
      return (
        puzzle.category === 'tactics' ||
        themes.includes('tactics') ||
        themes.includes('deflection') ||
        themes.includes('openingtrap')
      );
  }
}

function toUnifiedBankPuzzle(p: BankPuzzle): UnifiedPuzzle {
  const turn = p.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const themes = getPuzzleThemes(p);
  const text = `${p.label} ${p.hint} ${p.category}`.toLowerCase();
  const themeLabel =
    p.category === 'mate1'
      ? 'Mate in 1'
      : p.category === 'mate2'
        ? 'Mate in 2'
        : p.category === 'mate3'
          ? 'Mate in 3'
          : themes.includes('pin') || /\bpin\b|pinned/.test(text)
            ? 'Pin'
            : themes.includes('fork') || /\bfork\b|double attack/.test(text)
              ? 'Fork'
              : themes.includes('skewer') || /\bskewer\b/.test(text)
                ? 'Skewer'
                : themes.includes('backrank') ||
                    themes.includes('back_rank') ||
                    themes.includes('back-rank') ||
                    /back[- ]rank|8th rank/.test(text)
                  ? 'Back Rank'
                  : themes.includes('endgame') ||
                      /\bendgame\b|cornered|cut off/.test(text) ||
                      countFenPieces(p.fen) <= 10
                    ? 'Endgame'
                    : 'Tactics';
  return {
    id: p.id,
    label: p.label,
    playerColor: turn,
    fenStart: p.fen,
    solutionUci: p.solutionUci,
    rating: p.rating,
    themeTag: themeLabel,
    hint: p.hint,
  };
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadDailySolved(): number {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[today];
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function incrementDailySolved(): number {
  const today = getTodayKey();
  const nextCount = loadDailySolved() + 1;
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify({ [today]: nextCount }));
  } catch {
    // ignore quota error
  }
  return nextCount;
}

function loadBestStreak(): number {
  try {
    const raw = localStorage.getItem(BEST_STREAK_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function persistBestStreak(value: number): void {
  try {
    localStorage.setItem(BEST_STREAK_KEY, String(Math.floor(value)));
  } catch {
    // ignore quota error
  }
}

function getStreakBadge(streak: number): string | null {
  if (streak >= 10) return '👑 Unstoppable!';
  if (streak >= 5) return '⚡ 5 streak!';
  if (streak >= 3) return '🔥 3 in a row!';
  return null;
}

function loadSolvedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SOLVED_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function persistSolvedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(SOLVED_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore quota error
  }
}

function loadPuzzleRating(): number {
  try {
    const raw = localStorage.getItem(RATING_KEY);
    if (!raw) return DEFAULT_RATING;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 400 && parsed <= 3200
      ? Math.round(parsed)
      : DEFAULT_RATING;
  } catch {
    return DEFAULT_RATING;
  }
}

function persistPuzzleRating(rating: number): void {
  try {
    localStorage.setItem(RATING_KEY, String(Math.round(rating)));
  } catch {
    // ignore quota error
  }
}

interface StreakState {
  lastDate: string;
  solvedToday: number;
  streak: number;
}

function loadStreak(): StreakState {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return { lastDate: today, solvedToday: 0, streak: 0 };
    const parsed = JSON.parse(raw) as StreakState;
    if (parsed.lastDate === today) return parsed;
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    return {
      lastDate: today,
      solvedToday: 0,
      streak: parsed.lastDate === yesterday ? parsed.streak : 0,
    };
  } catch {
    return { lastDate: today, solvedToday: 0, streak: 0 };
  }
}

function recordSolved(): StreakState {
  const cur = loadStreak();
  const next: StreakState = {
    lastDate: new Date().toISOString().slice(0, 10),
    solvedToday: cur.solvedToday + 1,
    streak: cur.solvedToday === 0 ? cur.streak + 1 : Math.max(1, cur.streak),
  };
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return next;
}

function computeRatingDelta(playerRating: number, puzzleRating: number, solved: boolean): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - playerRating) / 400));
  const raw = Math.round(24 * ((solved ? 1 : 0) - expected));
  if (solved) return Math.max(6, Math.min(24, raw || 12));
  return Math.min(-5, Math.max(-18, raw || -8));
}

function playMoveAudio(move: Move, chess: Chess): void {
  if (chess.isCheckmate()) {
    soundEngine.playGameEnd(true);
  } else if (chess.isCheck()) {
    soundEngine.playCheck();
  } else if (move.flags.includes('k') || move.flags.includes('q')) {
    soundEngine.playCastle();
  } else if (move.captured) {
    soundEngine.playCapture();
  } else {
    soundEngine.playMove();
  }
}

interface MoveStripEntry {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  kind: 'setup' | 'player' | 'opponent' | 'wrong';
}

function computeSolutionSans(fenStart: string, solutionUci: string[]): Array<{ moveNumber: number; color: 'w' | 'b'; san: string }> {
  const out: Array<{ moveNumber: number; color: 'w' | 'b'; san: string }> = [];
  try {
    const c = new Chess(fenStart);
    for (const uci of solutionUci) {
      const moveNumber = c.moveNumber();
      const color = c.turn();
      const m = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (!m) break;
      out.push({ moveNumber, color, san: m.san });
    }
  } catch {
    // ignore malformed sequence
  }
  return out;
}

function formatLine(entries: ReadonlyArray<{ moveNumber: number; color: 'w' | 'b'; san: string }>): string {
  const parts: string[] = [];
  entries.forEach((e, i) => {
    if (e.color === 'w') {
      parts.push(`${e.moveNumber}. ${e.san}`);
    } else if (i === 0) {
      parts.push(`${e.moveNumber}... ${e.san}`);
    } else {
      parts.push(e.san);
    }
  });
  return parts.join(' ');
}

function resolveLegalMoveArrow(
  fen: string,
  uci?: string,
  san?: string
): { from: string; to: string } | null {
  try {
    const chess = new Chess(fen);
    if (uci && uci.length >= 4) {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
      try {
        const move = chess.move({ from, to, promotion });
        if (move) return { from: move.from, to: move.to };
      } catch {
        // Fall through to SAN fallback
      }
    }
    if (san && san.trim()) {
      try {
        const move = chess.move(san.trim());
        if (move) return { from: move.from, to: move.to };
      } catch {
        // Invalid SAN in this position
      }
    }
  } catch {
    // Invalid FEN
  }
  return null;
}

interface UnifiedPuzzle {
  id: string;
  label: string;
  playerColor: 'w' | 'b';
  fenStart: string;
  solutionUci: string[];
  solutionSan?: string;
  rating: number;
  themeTag: string;
  playedSan?: string;
  classification?: string;
  hint: string;
  mistakeCardId?: string;
  leitnerBox?: number;
  intervalDays?: number;
  isClassic?: boolean;
}

const AFFIRMATIONS = [
  'Brilliant find!',
  'Sharp vision!',
  'Exact move!',
  'Nailed it!',
  'Well played!',
];

interface TrainingScreenProps {
  title: string;
  games: SavedGame[];
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  initialPuzzleId?: string | null;
  onGoAnalyse: () => void;
}

export const TrainingScreen: React.FC<TrainingScreenProps> = ({
  title,
  games,
  boardTheme,
  pieceTheme,
  initialPuzzleId,
  onGoAnalyse,
}) => {
  const allGamePuzzles = useMemo(() => extractTrainingPuzzles(games), [games]);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(() => loadSolvedIds());
  const gamePuzzles = useMemo(
    () => allGamePuzzles.filter((p) => !solvedIds.has(p.id)),
    [allGamePuzzles, solvedIds]
  );

  // Sync analyzed game blunders/mistakes into the Leitner spaced-repetition queue
  const [mistakeCards, setMistakeCards] = useState<MistakeCard[]>(() => loadMistakeCards());
  const [dueMistakes, setDueMistakes] = useState<MistakeCard[]>(() => getDueMistakeCards());
  const [reviewOutcome, setReviewOutcome] = useState<{
    correct: boolean;
    intervalDays: number;
  } | null>(null);

  useEffect(() => {
    const extracted: MistakeCard[] = [];
    for (const g of games) {
      if (!g.analysisSummary || !g.analysisSummary.moves.length) continue;
      const label = `${g.white || 'White'} vs ${g.black || 'Black'}`;
      extracted.push(...extractMistakesFromMoves(g.id, g.analysisSummary.moves, label));
    }
    if (extracted.length > 0) {
      const merged = addMistakeCards(extracted);
      setMistakeCards(merged);
      setDueMistakes(getDueMistakeCards());
    }
  }, [games]);

  const refreshMistakeQueue = useCallback(() => {
    setMistakeCards(loadMistakeCards());
    setDueMistakes(getDueMistakeCards());
  }, []);

  const [source, setSource] = useState<'puzzles' | 'mistakes'>('puzzles');
  const [dailyMode, setDailyMode] = useState(false);
  const [difficulty, setDifficulty] = useState<PuzzleDifficulty>('all');
  const [category, setCategory] = useState<PuzzleThemeFilter>('all');
  const [dailyPuzzle, setDailyPuzzle] = useState<LichessDailyPuzzle | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [dailyRetryTick, setDailyRetryTick] = useState(0);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'playing' | 'correct' | 'wrong' | 'revealed'>('playing');
  const [hintShown, setHintShown] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<{ san: string; to: string } | null>(null);
  const [streakState, setStreakState] = useState<StreakState>(() => loadStreak());
  const [dailySolved, setDailySolved] = useState<number>(() => loadDailySolved());
  const [sessionStreak, setSessionStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(() => Math.max(loadBestStreak(), loadStreak().streak));
  const [puzzleRating, setPuzzleRating] = useState<number>(() => loadPuzzleRating());
  const [ratingDelta, setRatingDelta] = useState<number | null>(null);
  const [hadWrongAttempt, setHadWrongAttempt] = useState(false);

  const updateBestStreak = useCallback((candidate: number) => {
    setBestStreak((prev) => {
      if (candidate <= prev) return prev;
      persistBestStreak(candidate);
      return candidate;
    });
  }, []);

  // Live board position & step inside multi-move puzzles
  const [stepIdx, setStepIdx] = useState(0);
  const [displayFen, setDisplayFen] = useState<string>(() => new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [moveStrip, setMoveStrip] = useState<MoveStripEntry[]>([]);
  const [activeStripPly, setActiveStripPly] = useState<number>(-1);
  const replyTimerRef = useRef<number | null>(null);
  const promoteTimerRef = useRef<number | null>(null);
  const activePuzzleIdRef = useRef<string | null>(null);
  const hasInteractedRef = useRef(false);
  const chipRailRef = useRef<HTMLDivElement | null>(null);
  const [canScrollChipsRight, setCanScrollChipsRight] = useState(false);

  const updateChipScrollAffordance = useCallback(() => {
    const el = chipRailRef.current;
    if (!el) {
      setCanScrollChipsRight(false);
      return;
    }
    setCanScrollChipsRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    if (source !== 'puzzles') return;
    updateChipScrollAffordance();
    window.addEventListener('resize', updateChipScrollAffordance);
    return () => window.removeEventListener('resize', updateChipScrollAffordance);
  }, [source, updateChipScrollAffordance]);

  const handleScrollChipsRight = useCallback(() => {
    chipRailRef.current?.scrollBy({ left: 180, behavior: 'smooth' });
  }, []);
  const preWrongSnapshotRef = useRef<{
    fen: string;
    lastMove: { from: string; to: string } | null;
    moveStrip: MoveStripEntry[];
    activeStripPly: number;
  } | null>(null);

  const clearReplyTimer = useCallback(() => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    if (promoteTimerRef.current !== null) {
      window.clearTimeout(promoteTimerRef.current);
      promoteTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearReplyTimer, [clearReplyTimer]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const classicBank = useMemo(
    () =>
      MASTER_CLASSIC_PUZZLES.filter((p) => !solvedIds.has(p.id)).map<UnifiedPuzzle>((p) => ({
        id: p.id,
        label: p.gameLabel,
        playerColor: p.playerColor,
        fenStart: p.fenBefore,
        solutionUci: [p.bestMoveUci],
        solutionSan: p.bestMoveSan,
        rating: p.classification === 'brilliant' ? 1850 : 1450,
        themeTag: 'Classic',
        hint: p.reason,
        isClassic: true,
      })),
    [solvedIds]
  );

  const { filteredBank, filterFallbackNote } = useMemo(() => {
    const unsolvedBank = PUZZLE_BANK.filter((p) => !solvedIds.has(p.id));

    if (category === 'classics') {
      return { filteredBank: classicBank, filterFallbackNote: null };
    }

    const matchesDiff = (p: BankPuzzle) => difficulty === 'all' || p.difficulty === difficulty;
    const unsolvedMatches = unsolvedBank.filter(
      (p) => matchesDiff(p) && matchesThemeFilter(p, category)
    );
    if (unsolvedMatches.length > 0) {
      return {
        filteredBank: unsolvedMatches.map(toUnifiedBankPuzzle),
        filterFallbackNote: null,
      };
    }

    // Endless practice: when all puzzles in the chosen category are solved,
    // replay that same category cleanly instead of showing a dead-end error.
    const allInCategory = PUZZLE_BANK.filter(
      (p) => matchesDiff(p) && matchesThemeFilter(p, category)
    );
    if (allInCategory.length > 0) {
      return {
        filteredBank: allInCategory.map(toUnifiedBankPuzzle),
        filterFallbackNote: null,
      };
    }

    const categoryAnyDiff = PUZZLE_BANK.filter((p) => matchesThemeFilter(p, category));
    if (categoryAnyDiff.length > 0) {
      return {
        filteredBank: categoryAnyDiff.map(toUnifiedBankPuzzle),
        filterFallbackNote: null,
      };
    }

    const allFallback = [...PUZZLE_BANK.map(toUnifiedBankPuzzle), ...classicBank];
    return {
      filteredBank: allFallback,
      filterFallbackNote: null,
    };
  }, [difficulty, category, solvedIds, classicBank]);

  useEffect(() => {
    if (!initialPuzzleId || gamePuzzles.length === 0) return;
    const foundIdx = gamePuzzles.findIndex((p) => p.id === initialPuzzleId);
    if (foundIdx >= 0) {
      setSource('mistakes');
      setDailyMode(false);
      setIndex(foundIdx);
    }
  }, [initialPuzzleId, gamePuzzles]);

  useEffect(() => {
    if (!dailyMode || dailyPuzzle) return;
    if (isOffline) {
      setDailyError('You appear to be offline. Reconnect to load today’s daily puzzle.');
      setLoadingDaily(false);
      return;
    }
    const controller = new AbortController();
    setLoadingDaily(true);
    setDailyError(null);
    fetchLichessDailyPuzzleResult({ signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.ok) {
          setDailyPuzzle(res.data);
          setDailyError(null);
        } else if (res.error.kind !== 'aborted') {
          setDailyError(res.error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDaily(false);
      });
    return () => {
      controller.abort();
    };
  }, [dailyMode, dailyPuzzle, dailyRetryTick, isOffline]);

  const current: UnifiedPuzzle | null = useMemo(() => {
    if (source === 'puzzles' && dailyMode) {
      if (!dailyPuzzle) return null;
      return {
        id: `daily-${dailyPuzzle.id}`,
        label: 'Daily Puzzle',
        playerColor: dailyPuzzle.playerColor,
        fenStart: dailyPuzzle.fen,
        solutionUci: dailyPuzzle.solutionUci,
        rating: dailyPuzzle.rating,
        themeTag: dailyPuzzle.themes[0]
          ? dailyPuzzle.themes[0].charAt(0).toUpperCase() + dailyPuzzle.themes[0].slice(1)
          : 'Daily',
        hint: `Theme: ${dailyPuzzle.themes.slice(0, 3).join(', ') || 'Tactics'}`,
      };
    }
    if (source === 'puzzles') {
      if (filteredBank.length === 0) return null;
      return filteredBank[index % filteredBank.length] ?? null;
    }
    if (dueMistakes.length > 0) {
      const card = dueMistakes[index % dueMistakes.length];
      return {
        id: card.id,
        label: card.gameLabel,
        playerColor: card.playerColor,
        fenStart: card.fenBefore,
        solutionUci: [card.bestMoveUci],
        solutionSan: card.bestMoveSan,
        rating: 1300 + Math.min(600, card.cpLoss),
        themeTag: card.classification === 'blunder' ? 'Blunder' : 'Mistake',
        playedSan: card.playedSan,
        classification: card.classification,
        hint: card.reason,
        mistakeCardId: card.id,
        leitnerBox: card.box,
        intervalDays: card.intervalDays,
      };
    }
    if (gamePuzzles.length === 0) return null;
    const g = gamePuzzles[index % gamePuzzles.length];
    return {
      id: g.id,
      label: g.gameLabel,
      playerColor: g.playerColor,
      fenStart: g.fenBefore,
      solutionUci: [g.bestMoveUci],
      solutionSan: g.bestMoveSan,
      rating: 1300 + Math.min(600, g.cpLoss),
      themeTag: g.classification === 'blunder' ? 'Blunder' : 'Mistake',
      playedSan: g.playedSan,
      classification: g.classification,
      hint: g.reason,
    };
  }, [source, dailyMode, dailyPuzzle, filteredBank, dueMistakes, gamePuzzles, index]);

  // Reset displayed board whenever the active puzzle changes (never on displayFen/moveStrip updates)
  const activePuzzleId = current?.id ?? null;
  activePuzzleIdRef.current = activePuzzleId;
  useEffect(() => {
    clearReplyTimer();
    if (!current) return;
    setDisplayFen(current.fenStart);
    setStepIdx(0);
    setStatus('playing');
    setHintShown(false);
    setLastAttempt(null);
    setLastMove(null);
    setReviewOutcome(null);
    setRatingDelta(null);
    setHadWrongAttempt(false);
    preWrongSnapshotRef.current = null;

    if (current.playedSan) {
      const c = new Chess(current.fenStart);
      const setupColor: 'w' | 'b' = current.playerColor;
      setMoveStrip([
        {
          ply: 0,
          moveNumber: c.moveNumber(),
          color: setupColor,
          san: current.playedSan,
          kind: 'setup',
        },
      ]);
      setActiveStripPly(0);
    } else {
      setMoveStrip([]);
      setActiveStripPly(-1);
    }

    if (hasInteractedRef.current) {
      soundEngine.playMove();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePuzzleId, clearReplyTimer]);

  const expectedUci = current?.solutionUci[stepIdx] || '';
  const expectedSan = useMemo(() => {
    if (!expectedUci) return '';
    try {
      const c = new Chess(displayFen);
      const m = c.move({
        from: expectedUci.slice(0, 2),
        to: expectedUci.slice(2, 4),
        promotion: expectedUci.length > 4 ? (expectedUci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      return m ? m.san : expectedUci;
    } catch {
      return expectedUci;
    }
  }, [displayFen, expectedUci]);

  const fullSolutionLine = useMemo(() => {
    if (!current) return '';
    return formatLine(computeSolutionSans(current.fenStart, current.solutionUci));
  }, [current]);

  const handleRetry = useCallback(() => {
    if (!current) return;
    clearReplyTimer();
    preWrongSnapshotRef.current = null;
    setDisplayFen(current.fenStart);
    setStepIdx(0);
    setStatus('playing');
    setLastAttempt(null);
    setLastMove(null);
    if (current.playedSan) {
      const c = new Chess(current.fenStart);
      setMoveStrip([
        {
          ply: 0,
          moveNumber: c.moveNumber(),
          color: current.playerColor,
          san: current.playedSan,
          kind: 'setup',
        },
      ]);
      setActiveStripPly(0);
    } else {
      setMoveStrip([]);
      setActiveStripPly(-1);
    }
  }, [current, clearReplyTimer]);

  const handleTryAgain = useCallback(() => {
    if (!current) return;
    const snap = preWrongSnapshotRef.current;
    if (!snap) {
      handleRetry();
      return;
    }
    clearReplyTimer();
    setDisplayFen(snap.fen);
    setLastMove(snap.lastMove);
    setMoveStrip(snap.moveStrip);
    setActiveStripPly(snap.activeStripPly);
    setLastAttempt(null);
    setStatus('playing');
    preWrongSnapshotRef.current = null;
  }, [current, clearReplyTimer, handleRetry]);

  const handleShowSolution = useCallback(() => {
    if (!current) return;
    clearReplyTimer();
    setHintShown(true);
    setStatus('revealed');
    setHadWrongAttempt(true);
    setSessionStreak(0);
    if (current.mistakeCardId && !reviewOutcome) {
      const updated = recordMistakeReview(current.mistakeCardId, false);
      if (updated) {
        setReviewOutcome({ correct: false, intervalDays: updated.intervalDays });
        setMistakeCards(loadMistakeCards());
      }
    }
  }, [current, clearReplyTimer, reviewOutcome]);

  const handleNext = useCallback(
    (random = false) => {
      hasInteractedRef.current = true;
      clearReplyTimer();
      if (source === 'mistakes') {
        refreshMistakeQueue();
      }
      if (source === 'puzzles' && dailyMode) {
        setDailyMode(false);
        return;
      }
      const mistakesLen = dueMistakes.length > 0 ? dueMistakes.length : gamePuzzles.length;
      const len = source === 'puzzles' ? filteredBank.length : mistakesLen;
      if (len > 0) {
        setIndex((i) => (random && len > 1 ? Math.floor(Math.random() * len) : (i + 1) % len));
      }
    },
    [source, dailyMode, filteredBank.length, dueMistakes.length, gamePuzzles.length, refreshMistakeQueue, clearReplyTimer]
  );

  // Smooth keyboard ergonomics
  useEffect(() => {
    if (!current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === 'h' || event.key === 'H') {
        if (status === 'playing') setHintShown((s) => !s);
      } else if (event.key === 'r' || event.key === 'R') {
        handleRetry();
      } else if (
        (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') &&
        status !== 'playing'
      ) {
        if ((event.key === 'Enter' || event.key === ' ') && tag === 'BUTTON') return;
        event.preventDefault();
        handleNext(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, handleNext, handleRetry, status]);

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (!current || status !== 'playing' || replyTimerRef.current !== null) return false;
    hasInteractedRef.current = true;
    const puzzleId = current.id;
    const chess = new Chess(displayFen);
    const moveNumber = chess.moveNumber();
    const moveColor = chess.turn();
    try {
      const m = chess.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;

      const uci = `${m.from}${m.to}${m.promotion || ''}`;
      setDisplayFen(chess.fen());
      setLastMove({ from: m.from, to: m.to });

      const expectsPromo = expectedUci.length === 5;
      const isSameFromTo =
        from === expectedUci.slice(0, 2) && to === expectedUci.slice(2, 4);
      const isCorrectMove =
        uci === expectedUci ||
        m.san === expectedSan ||
        (!expectsPromo && isSameFromTo) ||
        chess.isCheckmate();

      if (!isCorrectMove) {
        soundEngine.playIllegal();
        preWrongSnapshotRef.current = {
          fen: displayFen,
          lastMove,
          moveStrip,
          activeStripPly,
        };
        setLastAttempt({ san: m.san, to: m.to });
        setStatus('wrong');
        const nextBase = moveStrip.filter((e) => e.kind !== 'wrong');
        const nextPly = nextBase.length;
        setActiveStripPly(nextPly);
        setMoveStrip([
          ...nextBase,
          { ply: nextPly, moveNumber, color: moveColor, san: m.san, kind: 'wrong' },
        ]);

        if (!hadWrongAttempt) {
          setHadWrongAttempt(true);
          setSessionStreak(0);
          const delta = computeRatingDelta(puzzleRating, current.rating, false);
          const nextRating = Math.max(400, puzzleRating + delta);
          setRatingDelta(delta);
          setPuzzleRating(nextRating);
          persistPuzzleRating(nextRating);
        }

        if (current.mistakeCardId) {
          const updated = recordMistakeReview(current.mistakeCardId, false);
          if (updated) {
            setReviewOutcome({ correct: false, intervalDays: updated.intervalDays });
            setMistakeCards(loadMistakeCards());
          }
        }
        return true;
      }

      playMoveAudio(m, chess);
      const playerBase = moveStrip.filter((e) => e.kind !== 'wrong');
      const playerPly = playerBase.length;
      setActiveStripPly(playerPly);
      setMoveStrip([
        ...playerBase,
        { ply: playerPly, moveNumber, color: moveColor, san: m.san, kind: 'player' },
      ]);

      if (chess.isCheckmate() || stepIdx + 1 >= current.solutionUci.length) {
        if (!chess.isCheckmate()) {
          if (promoteTimerRef.current !== null) window.clearTimeout(promoteTimerRef.current);
          promoteTimerRef.current = window.setTimeout(() => {
            soundEngine.playPromote();
            promoteTimerRef.current = null;
          }, 110);
        }
        setStatus('correct');

        if (!hadWrongAttempt && !solvedIds.has(current.id)) {
          const delta = computeRatingDelta(puzzleRating, current.rating, true);
          const nextRating = Math.min(3200, puzzleRating + delta);
          setRatingDelta(delta);
          setPuzzleRating(nextRating);
          persistPuzzleRating(nextRating);
        }

        if (current.mistakeCardId && !hadWrongAttempt) {
          const updated = recordMistakeReview(current.mistakeCardId, true);
          if (updated) {
            setReviewOutcome({ correct: true, intervalDays: updated.intervalDays });
            setMistakeCards(loadMistakeCards());
          }
        }
        if (!solvedIds.has(current.id)) {
          setSolvedIds((prev) => {
            const next = new Set(prev).add(current.id);
            persistSolvedIds(next);
            return next;
          });
          const nextStreak = recordSolved();
          setStreakState(nextStreak);
          setDailySolved(incrementDailySolved());
          updateBestStreak(nextStreak.streak);
        }
        if (!hadWrongAttempt) {
          setSessionStreak((prev) => {
            const next = prev + 1;
            updateBestStreak(next);
            return next;
          });
        }
        return true;
      }

      const oppUci = current.solutionUci[stepIdx + 1];
      if (!oppUci || oppUci.length < 4) {
        setStatus('correct');
        return true;
      }

      const replyFromFen = chess.fen();
      const replyPly = playerPly + 1;
      replyTimerRef.current = window.setTimeout(() => {
        replyTimerRef.current = null;
        if (activePuzzleIdRef.current !== puzzleId) return;
        try {
          const replyChess = new Chess(replyFromFen);
          const replyMoveNum = replyChess.moveNumber();
          const replyColor = replyChess.turn();
          const replyMove = replyChess.move({
            from: oppUci.slice(0, 2),
            to: oppUci.slice(2, 4),
            promotion: oppUci.length > 4 ? (oppUci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
          });
          if (!replyMove) {
            setStatus('wrong');
            setLastAttempt({ san: '?', to: oppUci.slice(2, 4) });
            return;
          }
          setDisplayFen(replyChess.fen());
          setLastMove({ from: replyMove.from, to: replyMove.to });
          playMoveAudio(replyMove, replyChess);
          setActiveStripPly(replyPly);
          setMoveStrip((prev) => [
            ...prev,
            { ply: replyPly, moveNumber: replyMoveNum, color: replyColor, san: replyMove.san, kind: 'opponent' },
          ]);
          setStepIdx((s) => s + 2);
        } catch {
          setStatus('wrong');
          setLastAttempt({ san: '?', to: oppUci.slice(2, 4) });
        }
      }, 380);

      return true;
    } catch {
      return false;
    }
  };

  // Visual hints & solution arrows on board (always verified legal in displayFen)
  const fallbackSan = stepIdx === 0 ? current?.solutionSan || expectedSan : expectedSan;
  const bestMoveArrow = useMemo(
    () =>
      current && status === 'revealed'
        ? resolveLegalMoveArrow(displayFen, expectedUci, fallbackSan)
        : null,
    [current, status, displayFen, expectedUci, fallbackSan]
  );

  const hintArrow = useMemo(
    () =>
      current && hintShown && status === 'playing'
        ? resolveLegalMoveArrow(displayFen, expectedUci, fallbackSan)
        : null,
    [current, hintShown, status, displayFen, expectedUci, fallbackSan]
  );

  const moveBadge =
    status === 'wrong' && lastAttempt
      ? { square: lastAttempt.to, classification: 'blunder' as const }
      : status === 'correct' && lastMove
        ? { square: lastMove.to, classification: 'best' as const }
        : null;

  const dueCount = dueMistakes.length > 0 ? dueMistakes.length : gamePuzzles.length;
  const totalInSet = source === 'puzzles' ? filteredBank.length : dueCount;
  const currentPositionLabel = totalInSet > 0 && !dailyMode ? `${(index % totalInSet) + 1}/${totalInSet}` : null;
  const dailyGoalMet = dailySolved >= DAILY_GOAL;
  const dailyGoalPct = Math.min(100, Math.round((dailySolved / DAILY_GOAL) * 100));
  const streakBadge = getStreakBadge(sessionStreak);

  return (
    <div className="max-w-[1200px] mx-auto px-3 py-2 sm:px-5 sm:py-3 flex flex-col gap-2.5 sm:gap-3">
      <h1 className="sr-only">{title}</h1>
      {/* Clean Unclipped Two-Row Top Header */}
      <div className="flex flex-col gap-2">
        {/* Row 1: Mode Switcher (left) + Compact Stats Pill (right) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex items-center p-1 rounded-xl border gap-1 shrink-0"
            style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
            role="tablist"
            aria-label="Puzzle mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={source === 'puzzles'}
              onClick={() => {
                hasInteractedRef.current = true;
                setSource('puzzles');
                setIndex(0);
              }}
              className="px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              style={
                source === 'puzzles'
                  ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Puzzles
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={source === 'mistakes'}
              onClick={() => {
                hasInteractedRef.current = true;
                setSource('mistakes');
                setDailyMode(false);
                refreshMistakeQueue();
                setIndex(0);
              }}
              className="px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              style={
                source === 'mistakes'
                  ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              <Dumbbell className="w-3.5 h-3.5 shrink-0" />
              My Mistakes
              <span
                className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none"
                style={
                  source === 'mistakes'
                    ? { background: 'rgba(0,0,0,0.2)', color: 'var(--on-accent)' }
                    : dueMistakes.length > 0
                      ? { background: 'var(--warn-soft)', color: 'var(--warn)' }
                      : { background: 'var(--surface-raised)', color: 'var(--subtle)' }
                }
              >
                {dueMistakes.length > 0 ? `${dueMistakes.length} due` : mistakeCards.length || gamePuzzles.length}
              </span>
            </button>
          </div>

          {/* Compact Rating · 🔥 Streak · Best Pill (zero overflow on 360px) */}
          <div
            className="inline-flex items-center gap-2 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs border fw-tabular max-w-full"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div
              className="flex items-center gap-1 shrink-0"
              title="Puzzle Rating"
              aria-label={`Puzzle rating: ${puzzleRating}`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                {puzzleRating}
              </span>
            </div>
            <span className="h-3 w-px shrink-0" style={{ background: 'var(--line)' }} aria-hidden="true" />
            <div
              className="flex items-center gap-1 shrink-0"
              title="Daily Streak"
              aria-label={`Daily streak: ${streakState.streak} days. Best streak: ${bestStreak}`}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--warn)' }} aria-hidden="true" />
              <span className="font-bold tabular-nums" style={{ color: 'var(--warn)' }}>
                {streakState.streak}
              </span>
            </div>
            <span className="h-3 w-px shrink-0" style={{ background: 'var(--line)' }} aria-hidden="true" />
            <div
              className="flex items-center gap-1 shrink-0 whitespace-nowrap"
              title={`Best Streak: ${bestStreak}`}
              aria-label={`Best streak: ${bestStreak}`}
            >
              <span className="font-medium" style={{ color: 'var(--subtle)' }}>Best</span>
              <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                {bestStreak}
              </span>
            </div>
          </div>
        </div>

        {/* Row 2: Full-width thin Daily Goal progress bar (never clips on any phone) */}
        <div
          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-1.5 border text-xs fw-tabular min-w-0"
          style={{ background: 'var(--surface)', borderColor: dailyGoalMet ? 'var(--accent)' : 'var(--line)' }}
          role="status"
          aria-live="polite"
          aria-label={`Daily Goal: ${dailySolved} of ${DAILY_GOAL}${dailyGoalMet ? ' completed' : ''}`}
        >
          {dailyGoalMet ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          ) : (
            <Target className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          )}
          <span className="shrink-0 font-semibold whitespace-nowrap" style={{ color: 'var(--text)' }}>
            Daily Goal: <strong className="font-mono tabular-nums">{dailySolved} / {DAILY_GOAL}</strong>
          </span>
          <div
            className="fw-daily-goal-track flex-1 min-w-[40px] h-1.5 rounded-full overflow-hidden"
            style={{ background: 'var(--surface-inset)' }}
          >
            <div
              className="fw-daily-goal-fill h-full rounded-full"
              style={{
                width: `${dailyGoalPct}%`,
                background: 'var(--accent)',
                transition: 'width 220ms ease-out',
              }}
            />
          </div>
          {streakBadge && (
            <span
              className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border leading-none whitespace-nowrap"
              style={{
                background: 'var(--warn-soft)',
                borderColor: 'var(--warn)',
                color: 'var(--warn)',
              }}
            >
              {streakBadge}
            </span>
          )}
        </div>

        {/* Row 3: Sleek single-row category bar on wide desktop, snap-scroll on mobile/narrow */}
        {source === 'puzzles' && (
          <div
            className="w-full flex flex-col lg:flex-row lg:items-center gap-1.5 rounded-xl border px-2 py-1.5 min-w-0 shadow-sm"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="relative flex-1 min-w-0">
              <div
                ref={chipRailRef}
                onScroll={updateChipScrollAffordance}
                className="flex items-center gap-1 overflow-x-auto xl:overflow-visible flex-nowrap snap-x snap-mandatory lg:snap-none fw-no-scrollbar pr-8 xl:pr-0 pb-0.5 lg:pb-0"
                role="group"
                aria-label="Puzzle category"
              >
                {CATEGORY_OPTIONS.slice(0, 1).map((opt) => {
                  const active = !dailyMode && category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDailyMode(false);
                        setCategory(opt.id);
                        setIndex(0);
                      }}
                      className="fw-compact-btn shrink-0 snap-start whitespace-nowrap min-h-[30px] px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-all flex items-center gap-1.5 hover:brightness-105"
                      style={{
                        background: active ? 'var(--accent)' : 'var(--surface-inset)',
                        borderColor: active ? 'var(--accent)' : 'var(--line)',
                        color: active ? 'var(--on-accent)' : 'var(--text)',
                        boxShadow: active ? '0 1px 6px rgba(16, 185, 129, 0.28)' : 'none',
                      }}
                    >
                      <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                      {opt.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={dailyMode}
                  onClick={() => setDailyMode(true)}
                  className="fw-compact-btn shrink-0 snap-start whitespace-nowrap min-h-[30px] px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-all flex items-center gap-1.5 hover:brightness-105"
                  style={{
                    background: dailyMode ? 'var(--accent)' : 'var(--surface-inset)',
                    borderColor: dailyMode ? 'var(--accent)' : 'var(--line)',
                    color: dailyMode ? 'var(--on-accent)' : 'var(--text)',
                    boxShadow: dailyMode ? '0 1px 6px rgba(16, 185, 129, 0.28)' : 'none',
                  }}
                >
                  <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Daily
                </button>
                {CATEGORY_OPTIONS.slice(1).map((opt) => {
                  const active = !dailyMode && category === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDailyMode(false);
                        setCategory(opt.id);
                        setIndex(0);
                      }}
                      className="fw-compact-btn shrink-0 snap-start whitespace-nowrap min-h-[30px] px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-all flex items-center gap-1.5 hover:brightness-105"
                      style={{
                        background: active ? 'var(--accent)' : 'var(--surface-inset)',
                        borderColor: active ? 'var(--accent)' : 'var(--line)',
                        color: active ? 'var(--on-accent)' : 'var(--text)',
                        boxShadow: active ? '0 1px 6px rgba(16, 185, 129, 0.28)' : 'none',
                      }}
                    >
                      {(opt.id === 'mate1' || opt.id === 'mate2' || opt.id === 'mate3') && (
                        <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                      )}
                      {opt.id === 'tactics' && <Target className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      {opt.id === 'classics' && <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {canScrollChipsRight && (
                <div
                  className="xl:hidden pointer-events-none absolute right-0 top-0 bottom-0 flex items-center pl-6 pr-0.5"
                  style={{
                    background: 'linear-gradient(to left, var(--surface) 55%, transparent)',
                  }}
                >
                  <button
                    type="button"
                    onClick={handleScrollChipsRight}
                    aria-label="Scroll puzzle categories right"
                    className="pointer-events-auto w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer shadow-sm"
                    style={{
                      background: 'var(--surface-raised, var(--surface-inset))',
                      borderColor: 'var(--line)',
                      color: 'var(--text)',
                    }}
                  >
                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-1.5 shrink-0 lg:pl-2 lg:border-l" style={{ borderColor: 'var(--line)' }}>
              <select
                aria-label="Puzzle difficulty"
                value={difficulty}
                onChange={(e) => {
                  const nextDiff = e.target.value as PuzzleDifficulty;
                  setDailyMode(false);
                  if (category === 'classics') setCategory('all');
                  setDifficulty(nextDiff);
                  setIndex(0);
                }}
                className="fw-compact-btn min-h-[30px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer focus:outline-none"
                style={{
                  background: 'var(--surface-inset)',
                  borderColor: 'var(--line)',
                  color: 'var(--text)',
                }}
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span
                className="min-h-[28px] inline-flex items-center px-2 rounded-md border text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap"
                style={{
                  background: 'var(--surface-inset)',
                  borderColor: 'var(--line)',
                  color: 'var(--muted)',
                }}
              >
                {dailyMode ? 'Daily' : `${filteredBank.length} left`}
              </span>
            </div>
          </div>
        )}

        {source === 'puzzles' && !dailyMode && filterFallbackNote && (
          <div
            role="status"
            aria-live="polite"
            className="text-[11px] font-medium px-3 py-1 rounded-lg border flex items-center gap-1.5"
            style={{
              background: 'var(--surface-inset)',
              borderColor: 'var(--line)',
              color: 'var(--muted)',
            }}
          >
            <Sparkles className="w-3 h-3 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>{filterFallbackNote}</span>
          </div>
        )}
      </div>

      {/* Loading state for Daily Puzzle */}
      {source === 'puzzles' && dailyMode && loadingDaily && (
        <div
          className="border rounded-2xl p-10 flex items-center justify-center gap-2 text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
        >
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent)' }} />
          Loading today&apos;s puzzle…
        </div>
      )}

      {/* Offline / Error state for Daily Puzzle */}
      {source === 'puzzles' && dailyMode && !loadingDaily && !dailyPuzzle && (dailyError || isOffline) && (
        <div
          role="alert"
          className="border rounded-2xl p-8 sm:p-12 flex flex-col items-center gap-3 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <WifiOff className="w-10 h-10" style={{ color: 'var(--warn)' }} />
          <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            {isOffline ? 'You Are Offline' : 'Could Not Load Daily Puzzle'}
          </h2>
          <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
            {dailyError || 'Reconnect to the internet and try again, or practice from the local puzzle bank.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            <button
              type="button"
              onClick={() => {
                setDailyError(null);
                setDailyRetryTick((t) => t + 1);
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                setDailyMode(false);
                setDailyError(null);
              }}
              className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{
                background: 'var(--surface-inset)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              Back to Puzzles
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loadingDaily && !current && !(source === 'puzzles' && dailyMode && (dailyError || isOffline)) && (
        <div
          className="border rounded-2xl p-8 sm:p-12 flex flex-col items-center gap-3 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <Dumbbell className="w-10 h-10" style={{ color: 'var(--accent)' }} />
          <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            {source === 'puzzles' && solvedIds.size > 0 && !dailyMode
              ? 'All Matching Puzzles Solved'
              : 'No Puzzles Ready'}
          </h2>
          <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
            {source === 'mistakes'
              ? 'Analyse a game to turn your mistakes into personalized drills, or switch to Puzzles.'
              : source === 'puzzles' && dailyMode
                ? 'Could not load today’s puzzle right now. Try another theme or check your connection.'
                : 'Try a different filter or reset your solved progress to replay this set.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            {dailyMode && (
              <button
                type="button"
                onClick={() => setDailyMode(false)}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{
                  background: 'var(--surface-inset)',
                  borderColor: 'var(--line)',
                  color: 'var(--text)',
                }}
              >
                Back to Puzzles
              </button>
            )}
            {solvedIds.size > 0 && !dailyMode && (
              confirmResetOpen ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const empty = new Set<string>();
                      setSolvedIds(empty);
                      persistSolvedIds(empty);
                      setIndex(0);
                      setConfirmResetOpen(false);
                    }}
                    className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                    style={{
                      background: 'var(--danger-soft)',
                      borderColor: 'var(--danger)',
                      color: 'var(--danger)',
                    }}
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                    style={{
                      background: 'var(--surface-inset)',
                      borderColor: 'var(--line)',
                      color: 'var(--muted)',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{
                    background: 'var(--surface-inset)',
                    borderColor: 'var(--line)',
                    color: 'var(--text)',
                  }}
                >
                  Reset Progress
                </button>
              )
            )}
            <button
              type="button"
              onClick={onGoAnalyse}
              className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              Analyse a Game
            </button>
          </div>
        </div>
      )}

      {/* Main Board-First Workspace: Mobile = Board → Action Panel; Desktop = 2-Col */}
      {current && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(480px,620px)_minmax(320px,380px)] gap-3 lg:gap-x-6 lg:gap-y-3 items-start justify-center">
          {/* 1. Crisp Board (left col on desktop, top on mobile) */}
          <div className="order-1 lg:col-start-1 lg:row-start-1 w-full max-w-[620px] mx-auto lg:mx-0 shrink-0">
            <div
              className="w-full aspect-square shrink-0 rounded-xl overflow-hidden border shadow-sm"
              style={{ borderColor: 'var(--line)' }}
            >
              <ChessBoard
                fen={displayFen}
                orientation={current.playerColor}
                theme={boardTheme}
                pieceTheme={pieceTheme}
                interactive={status === 'playing'}
                allowedColor={current.playerColor}
                lastMove={lastMove}
                bestMoveArrow={bestMoveArrow}
                hintArrow={hintArrow}
                moveBadge={moveBadge}
                onMove={handleMove}
              />
            </div>
          </div>

          {/* 2. Action Panel (right col on desktop, immediately below board on mobile) */}
          <div
            className="order-2 lg:col-start-2 lg:row-start-1 w-full min-w-0 border rounded-2xl overflow-hidden flex flex-col"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            {/* Prominent Turn Banner */}
            <div
              role="status"
              aria-live="polite"
              className="px-4 py-3 flex items-center justify-between gap-2 border-b"
              style={
                current.playerColor === 'w'
                  ? {
                      background: '#f2f3ee',
                      color: '#182118',
                      borderColor: '#d0d6ce',
                    }
                  : {
                      background: '#17191b',
                      color: '#f2f4ee',
                      borderColor: '#313639',
                    }
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-[4px] border shrink-0"
                  style={
                    current.playerColor === 'w'
                      ? { background: '#ffffff', borderColor: '#7d877d' }
                      : { background: '#0e1012', borderColor: '#6f7774' }
                  }
                  aria-hidden="true"
                />
                <span className="text-sm font-extrabold tracking-tight truncate">
                  {current.playerColor === 'w' ? 'White to move' : 'Black to move'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className="text-[11px] font-bold px-2 py-0.5 rounded-md border"
                  style={
                    current.playerColor === 'w'
                      ? { background: 'rgba(24,33,24,0.06)', borderColor: 'rgba(24,33,24,0.14)', color: '#2b382b' }
                      : { background: 'rgba(255,255,255,0.07)', borderColor: 'rgba(255,255,255,0.14)', color: '#c8d0ca' }
                  }
                >
                  {current.themeTag}
                </span>
                <span
                  className="text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-md"
                  style={
                    current.playerColor === 'w'
                      ? { background: '#1e2c1e', color: '#e8f1e4' }
                      : { background: 'var(--accent)', color: 'var(--on-accent)' }
                  }
                >
                  {current.rating}
                </span>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 flex flex-col gap-3">
              {/* Puzzle Title & Index */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h2 className="text-sm font-bold truncate" style={{ color: 'var(--text)' }}>
                  {source === 'mistakes' ? current.label : current.label || title}
                </h2>
                {currentPositionLabel && (
                  <span
                    className="text-[11px] font-mono tabular-nums shrink-0"
                    style={{ color: 'var(--subtle)' }}
                  >
                    {currentPositionLabel}
                  </span>
                )}
              </div>

              {/* Rich Inline Feedback Card (placed right under Turn Banner for instant thumb access) */}
              <div className="min-h-[148px] flex flex-col" role="status" aria-live="polite">
                {status === 'playing' && (
                  <div
                    className="flex-1 rounded-xl border p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                    style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                          {hintShown ? 'Hint revealed — play your move' : 'Find the best move'}
                        </span>
                      </div>
                      {hintShown ? (
                        <p className="text-xs leading-relaxed font-medium" style={{ color: 'var(--accent)' }}>
                          {current.hint}
                        </p>
                      ) : (
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                          {source === 'mistakes' && current.classification
                            ? `You made a ${current.classification}. Spot the stronger continuation.`
                            : 'Calculate the forcing line and make your move on the board.'}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setHintShown((s) => !s)}
                        aria-pressed={hintShown}
                        className="min-h-[40px] px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        style={{
                          background: hintShown ? 'var(--accent-soft)' : 'var(--surface)',
                          borderColor: hintShown ? 'var(--accent)' : 'var(--line)',
                          color: hintShown ? 'var(--accent)' : 'var(--text)',
                        }}
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        {hintShown ? 'Hide Hint' : 'Hint'}
                        <kbd
                          className="ml-0.5 px-1 py-0.5 rounded text-[9px] font-mono opacity-70 hidden sm:inline"
                          style={{ background: 'var(--surface-inset)' }}
                        >
                          H
                        </kbd>
                      </button>
                      <button
                        type="button"
                        onClick={handleShowSolution}
                        className="min-h-[40px] px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        style={{
                          background: 'var(--surface)',
                          borderColor: 'var(--line)',
                          color: 'var(--muted)',
                        }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Show Solution
                      </button>
                    </div>
                  </div>
                )}

                {status === 'correct' && (
                  <div
                    className="flex-1 rounded-xl border p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                    style={{
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold" style={{ color: 'var(--text)' }}>
                              {AFFIRMATIONS[index % AFFIRMATIONS.length]}
                            </span>
                            {moveStrip.length > 0 && (
                              <span
                                className="font-mono text-xs font-bold px-1.5 py-0.5 rounded"
                                style={{ background: 'rgba(0,0,0,0.18)', color: 'var(--accent)' }}
                              >
                                {moveStrip[moveStrip.length - 1]?.san}
                              </span>
                            )}
                            {streakBadge && (
                              <span
                                className="badge-pop px-2 py-0.5 rounded-full text-[11px] font-bold border"
                                style={{
                                  background: 'var(--warn-soft)',
                                  borderColor: 'var(--warn)',
                                  color: 'var(--warn)',
                                }}
                              >
                                {streakBadge}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                            {current.hint}
                          </p>
                          {reviewOutcome?.correct && (
                            <p
                              className="mt-1 text-[11px] font-semibold tabular-nums"
                              style={{ color: 'var(--accent)' }}
                            >
                              Next review in {reviewOutcome.intervalDays}d
                            </p>
                          )}
                        </div>
                      </div>

                      {ratingDelta !== null && ratingDelta > 0 && (
                        <span
                          className="badge-pop shrink-0 px-2 py-1 rounded-full text-xs font-mono font-extrabold tabular-nums"
                          style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                        >
                          +{ratingDelta}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleNext(false)}
                      className="w-full min-h-[40px] py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-95"
                      style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                    >
                      Next Puzzle
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {status === 'wrong' && lastAttempt && (
                  <div
                    className="flex-1 rounded-xl border p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                    style={{
                      background: 'var(--danger-soft)',
                      borderColor: 'var(--danger)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <XCircle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold" style={{ color: 'var(--text)' }}>
                            Not the best move
                          </div>
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                            <span className="font-mono font-bold" style={{ color: 'var(--danger)' }}>
                              {lastAttempt.san}
                            </span>{' '}
                            misses the tactical idea.
                            {reviewOutcome && !reviewOutcome.correct
                              ? ` Review reset to ${reviewOutcome.intervalDays}d.`
                              : ''}
                          </p>
                        </div>
                      </div>

                      {ratingDelta !== null && ratingDelta < 0 && (
                        <span
                          className="badge-pop shrink-0 px-2 py-1 rounded-full text-xs font-mono font-extrabold tabular-nums"
                          style={{ background: 'var(--danger)', color: '#ffffff' }}
                        >
                          {ratingDelta}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={handleTryAgain}
                        className="min-h-[40px] px-2 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        style={{
                          background: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        Try Again
                      </button>
                      <button
                        type="button"
                        onClick={handleShowSolution}
                        className="min-h-[40px] px-2 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        style={{
                          background: 'var(--surface)',
                          borderColor: 'var(--line)',
                          color: 'var(--text)',
                        }}
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        Solution
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNext(false)}
                        className="min-h-[40px] px-2 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </div>
                )}

                {status === 'revealed' && (
                  <div
                    className="flex-1 rounded-xl border p-3.5 sm:p-4 flex flex-col justify-between gap-3"
                    style={{
                      background: 'var(--warn-soft)',
                      borderColor: 'var(--warn)',
                    }}
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 shrink-0" style={{ color: 'var(--warn)' }} />
                        <span className="text-sm font-extrabold" style={{ color: 'var(--text)' }}>
                          Winning line
                        </span>
                      </div>
                      <div
                        className="font-mono text-xs font-bold px-2.5 py-1.5 rounded-lg border"
                        style={{
                          background: 'var(--surface)',
                          borderColor: 'var(--line)',
                          color: 'var(--accent)',
                        }}
                      >
                        {fullSolutionLine || expectedSan}
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                        {current.hint}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleNext(false)}
                      className="w-full min-h-[40px] py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                    >
                      Next Puzzle
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Puzzle Move Strip (cleanly below feedback/actions on mobile & desktop) */}
              <div
                className="rounded-xl border px-3 py-2 min-h-[40px] flex items-center flex-wrap gap-1.5 text-xs font-mono"
                style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
                aria-label="Puzzle moves"
              >
                {moveStrip.length === 0 ? (
                  <span className="font-sans text-[11px]" style={{ color: 'var(--subtle)' }}>
                    {current.playerColor === 'w'
                      ? '1. ? — Play White’s winning move'
                      : '1... ? — Play Black’s winning move'}
                  </span>
                ) : (
                  moveStrip.map((entry) => {
                    const isActive = entry.ply === activeStripPly;
                    const prefix = entry.color === 'w' ? `${entry.moveNumber}.` : `${entry.moveNumber}...`;
                    const pillStyle =
                      entry.kind === 'wrong' || entry.kind === 'setup'
                        ? {
                            background: 'var(--danger-soft)',
                            color: 'var(--danger)',
                            borderColor: 'var(--danger)',
                          }
                        : isActive
                          ? {
                              background: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              borderColor: 'var(--accent)',
                            }
                          : {
                              background: 'var(--surface)',
                              color: 'var(--text)',
                              borderColor: 'var(--line)',
                            };
                    return (
                      <span
                        key={`${entry.ply}-${entry.san}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold tabular-nums"
                        style={pillStyle}
                      >
                        <span className="opacity-65 text-[10px]">{prefix}</span>
                        {entry.san}
                        {entry.kind === 'setup' && (
                          <span className="text-[10px] font-sans opacity-80">played</span>
                        )}
                      </span>
                    );
                  })
                )}
              </div>

              {/* Compact utility row */}
              <div
                className="flex items-center justify-between gap-2 pt-2.5 border-t"
                style={{ borderColor: 'var(--line)' }}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    style={{
                      background: 'var(--surface-inset)',
                      borderColor: 'var(--line)',
                      color: 'var(--muted)',
                    }}
                    title="Reset puzzle (R)"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                  {!dailyMode && (
                    <button
                      type="button"
                      onClick={() => handleNext(true)}
                      className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      style={{
                        background: 'var(--surface-inset)',
                        borderColor: 'var(--line)',
                        color: 'var(--muted)',
                      }}
                      title="Random puzzle"
                    >
                      <Shuffle className="w-3 h-3" />
                      Shuffle
                    </button>
                  )}
                </div>

                <span className="text-[10px] font-mono hidden sm:inline" style={{ color: 'var(--subtle)' }}>
                  H Hint · R Reset · → Next
                </span>
              </div>
            </div>
          </div>

        </div>
      )}
    </div>
  );
};
