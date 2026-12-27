import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  ChevronRight,
  Dumbbell,
  Eye,
  Flame,
  Globe,
  Loader2,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import {
  PUZZLE_BANK,
  type PuzzleCategory,
  type PuzzleDifficulty,
} from '../data/puzzlesBank';
import { fetchLichessDailyPuzzle, type LichessDailyPuzzle } from '../services/lichessApi';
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

const DAILY_GOAL = 5;
const STREAK_KEY = 'forkwise_training_streak_v1';
const SOLVED_KEY = 'forkwise_solved_puzzles_v1';

const DIFFICULTY_OPTIONS: ReadonlyArray<{ id: PuzzleDifficulty; label: string }> = [
  { id: 'all', label: 'All Levels' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
  { id: 'gm', label: 'GM' },
];

const CATEGORY_OPTIONS: ReadonlyArray<{ id: PuzzleCategory; label: string }> = [
  { id: 'all', label: 'All Themes' },
  { id: 'mate1', label: 'Mate in 1' },
  { id: 'mate2', label: 'Mate in 2' },
  { id: 'mate3', label: 'Mate in 3' },
  { id: 'tactics', label: 'Tactics' },
];

function loadSolvedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SOLVED_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function persistSolvedIds(ids: Set<string>) {
  try {
    localStorage.setItem(SOLVED_KEY, JSON.stringify(Array.from(ids)));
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

interface UnifiedPuzzle {
  id: string;
  label: string;
  playerColor: 'w' | 'b';
  fenStart: string;
  solutionUci: string[];
  rating?: number;
  playedSan?: string;
  classification?: string;
  hint: string;
  mistakeCardId?: string;
  leitnerBox?: number;
  intervalDays?: number;
}

const AFFIRMATIONS = [
  'Clean find — that was the exact right move.',
  'Sharp vision! You spotted the winning continuation.',
  'Nailed it! Strong calculation.',
  'Spot on! Maximum pressure maintained.',
  'Well played! Accurate and decisive execution.',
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

  const [source, setSource] = useState<'mistakes' | 'practice' | 'daily'>(
    dueMistakes.length > 0 || gamePuzzles.length > 0 ? 'mistakes' : 'practice'
  );
  const [difficulty, setDifficulty] = useState<PuzzleDifficulty>('all');
  const [category, setCategory] = useState<PuzzleCategory>('all');
  const [dailyPuzzle, setDailyPuzzle] = useState<LichessDailyPuzzle | null>(null);
  const [loadingDaily, setLoadingDaily] = useState(false);

  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');
  const [showSolution, setShowSolution] = useState(false);
  const [lastAttempt, setLastAttempt] = useState<{ san: string; to: string } | null>(null);
  const [streakState, setStreakState] = useState<StreakState>(() => loadStreak());

  // Live board position & step inside multi-move puzzles (allows showing wrong moves)
  const [stepIdx, setStepIdx] = useState(0);
  const [displayFen, setDisplayFen] = useState<string>(new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  const filteredBank = useMemo(
    () =>
      PUZZLE_BANK.filter((p) => {
        if (solvedIds.has(p.id)) return false;
        const okDiff = difficulty === 'all' || p.difficulty === difficulty;
        const okCat = category === 'all' || p.category === category;
        return okDiff && okCat;
      }),
    [difficulty, category, solvedIds]
  );

  useEffect(() => {
    if (!initialPuzzleId || gamePuzzles.length === 0) return;
    const foundIdx = gamePuzzles.findIndex((p) => p.id === initialPuzzleId);
    if (foundIdx >= 0) {
      setSource('mistakes');
      setIndex(foundIdx);
      setStatus('playing');
      setShowSolution(false);
      setLastAttempt(null);
      setStepIdx(0);
    }
  }, [initialPuzzleId, gamePuzzles]);

  useEffect(() => {
    if (source !== 'daily' || dailyPuzzle) return;
    let cancelled = false;
    setLoadingDaily(true);
    fetchLichessDailyPuzzle()
      .then((p) => {
        if (!cancelled) setDailyPuzzle(p);
      })
      .finally(() => {
        if (!cancelled) setLoadingDaily(false);
      });
    return () => {
      cancelled = true;
    };
  }, [source, dailyPuzzle]);

  const current: UnifiedPuzzle | null = useMemo(() => {
    if (source === 'daily') {
      if (!dailyPuzzle) return null;
      return {
        id: `daily-${dailyPuzzle.id}`,
        label: 'Daily Puzzle',
        playerColor: dailyPuzzle.playerColor,
        fenStart: dailyPuzzle.fen,
        solutionUci: dailyPuzzle.solutionUci,
        rating: dailyPuzzle.rating,
        hint: `Themes: ${dailyPuzzle.themes.slice(0, 3).join(', ')}`,
      };
    }
    if (source === 'practice') {
      const p = filteredBank[index % filteredBank.length];
      if (!p) return null;
      const turn = p.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      return {
        id: p.id,
        label: p.label,
        playerColor: turn,
        fenStart: p.fen,
        solutionUci: p.solutionUci,
        rating: p.rating,
        hint: p.hint,
      };
    }
    if (dueMistakes.length > 0) {
      const card = dueMistakes[index % dueMistakes.length];
      return {
        id: card.id,
        label: card.gameLabel,
        playerColor: card.playerColor,
        fenStart: card.fenBefore,
        solutionUci: [card.bestMoveUci],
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
      playedSan: g.playedSan,
      classification: g.classification,
      hint: g.reason,
    };
  }, [source, dailyPuzzle, filteredBank, dueMistakes, gamePuzzles, index]);

  // Reset displayed board whenever the active puzzle changes
  useEffect(() => {
    if (current) {
      setDisplayFen(current.fenStart);
      setStepIdx(0);
      setStatus('playing');
      setShowSolution(false);
      setLastAttempt(null);
      setLastMove(null);
      setReviewOutcome(null);
    }
  }, [current]);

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

  const handleRetry = useCallback(() => {
    if (!current) return;
    setDisplayFen(current.fenStart);
    setStepIdx(0);
    setStatus('playing');
    setLastAttempt(null);
    setLastMove(null);
  }, [current]);

  const handleNext = useCallback(
    (random = false) => {
      if (source === 'mistakes') {
        refreshMistakeQueue();
      }
      const mistakesLen = dueMistakes.length > 0 ? dueMistakes.length : gamePuzzles.length;
      const len = source === 'practice' ? filteredBank.length : mistakesLen;
      if (len > 0) {
        setIndex((i) =>
          random && len > 1 ? Math.floor(Math.random() * len) : (i + 1) % len
        );
      }
    },
    [source, filteredBank.length, dueMistakes.length, gamePuzzles.length, refreshMistakeQueue]
  );

  // Smooth keyboard ergonomics for puzzle flow
  useEffect(() => {
    if (!current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'r' || event.key === 'R') {
        handleRetry();
      } else if (event.key === 'h' || event.key === 'H') {
        setShowSolution((s) => !s);
      } else if (event.key === 'ArrowRight' && source !== 'daily' && status !== 'playing') {
        handleNext(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, handleNext, handleRetry, source, status]);

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (!current || status === 'correct' || status === 'wrong') return false;
    const chess = new Chess(displayFen);
    try {
      const m = chess.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;

      const uci = `${m.from}${m.to}${m.promotion || ''}`;
      setDisplayFen(chess.fen());
      setLastMove({ from: m.from, to: m.to });

      const isCorrectMove =
        uci === expectedUci ||
        m.san === expectedSan ||
        (from === expectedUci.slice(0, 2) && to === expectedUci.slice(2, 4)) ||
        chess.isCheckmate();

      if (!isCorrectMove) {
        soundEngine.playIllegal();
        setLastAttempt({ san: m.san, to: m.to });
        setStatus('wrong');
        if (current.mistakeCardId) {
          const updated = recordMistakeReview(current.mistakeCardId, false);
          if (updated) {
            setReviewOutcome({ correct: false, intervalDays: updated.intervalDays });
            setMistakeCards(loadMistakeCards());
          }
        }
        return true;
      }

      if (chess.isCheckmate() || stepIdx + 1 >= current.solutionUci.length) {
        soundEngine.playPromote();
        setStatus('correct');
        if (current.mistakeCardId) {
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
          setStreakState(recordSolved());
        }
        return true;
      }

      soundEngine.playMove();
      const oppUci = current.solutionUci[stepIdx + 1];
      setTimeout(() => {
        try {
          const replyChess = new Chess(chess.fen());
          const replyMove = replyChess.move({
            from: oppUci.slice(0, 2),
            to: oppUci.slice(2, 4),
            promotion: oppUci.length > 4 ? (oppUci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
          });
          if (replyMove) {
            setDisplayFen(replyChess.fen());
            setLastMove({ from: replyMove.from, to: replyMove.to });
            soundEngine.playMove();
            setStepIdx((s) => s + 2);
          }
        } catch {
          setStepIdx((s) => s + 2);
        }
      }, 380);

      return true;
    } catch {
      return false;
    }
  };

  const solutionArrow =
    current && expectedUci && showSolution
      ? { from: expectedUci.slice(0, 2), to: expectedUci.slice(2, 4) }
      : null;

  const moveBadge =
    status === 'wrong' && lastAttempt
      ? { square: lastAttempt.to, classification: 'blunder' as const }
      : status === 'correct' && lastMove
        ? { square: lastMove.to, classification: 'best' as const }
        : null;

  const goalPct = Math.min(100, Math.round((streakState.solvedToday / DAILY_GOAL) * 100));

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-5 flex flex-col gap-4">
      {/* Top Source Tabs & Streak Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center p-1 rounded-xl border gap-1"
          style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
          role="tablist"
          aria-label="Puzzle source"
        >
          <button
            type="button"
            role="tab"
            aria-selected={source === 'mistakes'}
            onClick={() => {
              setSource('mistakes');
              refreshMistakeQueue();
              setIndex(0);
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              source === 'mistakes'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Dumbbell className="w-3.5 h-3.5" />
            My Mistakes
            {dueMistakes.length > 0 ? (
              <span
                className="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none"
                style={
                  source === 'mistakes'
                    ? { background: 'rgba(255,255,255,0.2)', color: 'var(--on-accent)' }
                    : { background: 'var(--warn-soft, rgba(245,158,11,0.18))', color: 'var(--warn)' }
                }
              >
                {dueMistakes.length} due
              </span>
            ) : (
              <span className="tabular-nums opacity-85">
                ({mistakeCards.length > 0 ? mistakeCards.length : gamePuzzles.length})
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === 'practice'}
            onClick={() => {
              setSource('practice');
              setIndex(0);
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              source === 'practice'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Sparkles className="w-3.5 h-3.5" />
            Practice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === 'daily'}
            onClick={() => setSource('daily')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              source === 'daily'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Globe className="w-3.5 h-3.5" />
            Daily Puzzle
          </button>
        </div>

        <div
          className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-xs border fw-tabular"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--warn)' }} />
          <span className="font-semibold" style={{ color: 'var(--text)' }}>
            {streakState.solvedToday}/{DAILY_GOAL} solved
          </span>
          <div
            className="w-16 h-1.5 rounded-full overflow-hidden"
            style={{ background: 'var(--surface-inset)' }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${goalPct}%`, background: 'var(--accent)' }}
            />
          </div>
          <span className="font-bold" style={{ color: 'var(--warn)' }}>
            {streakState.streak}d streak
          </span>
        </div>
      </div>

      {/* Compact Difficulty & Theme Filter Pills */}
      {source === 'practice' && (
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Difficulty filter">
            {DIFFICULTY_OPTIONS.map((opt) => {
              const active = difficulty === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setDifficulty(opt.id);
                    setIndex(0);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors"
                  style={{
                    minHeight: 32,
                    background: active ? 'var(--accent-soft)' : 'var(--surface-inset)',
                    borderColor: active ? 'var(--accent)' : 'var(--line)',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Theme filter">
            {CATEGORY_OPTIONS.map((opt) => {
              const active = category === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCategory(opt.id);
                    setIndex(0);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors"
                  style={{
                    minHeight: 32,
                    background: active ? 'var(--accent-soft)' : 'var(--surface-inset)',
                    borderColor: active ? 'var(--accent)' : 'var(--line)',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--subtle)' }}>
            {filteredBank.length} left
          </span>
        </div>
      )}

      {source === 'daily' && loadingDaily && (
        <div
          className="border rounded-2xl p-10 flex items-center justify-center gap-2 text-sm"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--muted)' }}
        >
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent)' }} />
          Loading today&apos;s daily puzzle…
        </div>
      )}

      {!loadingDaily && !current && (
        <div
          className="border rounded-2xl p-10 flex flex-col items-center gap-3 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <Dumbbell className="w-10 h-10" style={{ color: 'var(--accent)' }} />
          <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            {source === 'practice' && solvedIds.size > 0
              ? 'All Matching Puzzles Solved'
              : 'No Puzzles Ready'}
          </h2>
          <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
            {source === 'mistakes'
              ? 'Analyse a game to turn your mistakes into custom puzzles, or switch to Practice.'
              : source === 'practice' && solvedIds.size > 0
                ? 'Switch filters or reset solved progress to replay this set.'
                : 'Could not load the daily puzzle right now. Please check your connection.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            {solvedIds.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  const empty = new Set<string>();
                  setSolvedIds(empty);
                  persistSolvedIds(empty);
                  setIndex(0);
                }}
                className="px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                style={{
                  background: 'var(--surface-inset)',
                  borderColor: 'var(--line)',
                  color: 'var(--text)',
                }}
              >
                Reset Progress
              </button>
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

      {current && (
        <div className="grid grid-cols-1 lg:grid-cols-[540px_minmax(320px,1fr)] gap-6 items-start justify-center">
          {/* Locked-width board column so feedback banners NEVER resize the board */}
          <div className="w-full max-w-[540px] mx-auto flex flex-col items-center gap-2.5 shrink-0">
            <div className="w-full flex items-center justify-between gap-2 min-h-[34px]">
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border"
                style={
                  current.playerColor === 'w'
                    ? {
                        background: '#f4f5f2',
                        color: '#192219',
                        borderColor: '#cfd5cd',
                      }
                    : {
                        background: '#191b1d',
                        color: '#f0f1ee',
                        borderColor: '#495054',
                      }
                }
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border shrink-0"
                  style={
                    current.playerColor === 'w'
                      ? { background: '#ffffff', borderColor: '#8d968e' }
                      : { background: '#101214', borderColor: '#6f7774' }
                  }
                />
                {current.playerColor === 'w' ? 'White to move' : 'Black to move'}
              </div>

              {current.rating && (
                <span
                  className="text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-full border"
                  style={{
                    background: 'var(--surface)',
                    borderColor: 'var(--line)',
                    color: 'var(--accent)',
                  }}
                >
                  {current.rating}
                </span>
              )}
            </div>

            <div className="w-full aspect-square shrink-0">
              <ChessBoard
                fen={displayFen}
                orientation={current.playerColor}
                theme={boardTheme}
                pieceTheme={pieceTheme}
                interactive={status === 'playing'}
                allowedColor={current.playerColor}
                lastMove={lastMove}
                bestMoveArrow={solutionArrow}
                moveBadge={moveBadge}
                onMove={handleMove}
              />
            </div>
          </div>

          {/* Side panel */}
          <div
            className="w-full min-w-0 border rounded-2xl p-5 flex flex-col gap-3.5"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-lg font-bold flex items-center gap-2 min-w-0"
                style={{ color: 'var(--text)' }}
              >
                <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="truncate">
                  {source === 'daily'
                    ? 'Daily Puzzle'
                    : source === 'practice'
                      ? current.label
                      : title}
                </span>
              </h2>
              {source === 'practice' && filteredBank.length > 0 && (
                <span className="text-xs font-mono tabular-nums shrink-0" style={{ color: 'var(--subtle)' }}>
                  {(index % filteredBank.length) + 1}/{filteredBank.length}
                </span>
              )}
            </div>

            <div
              className="border rounded-xl p-3 text-xs"
              style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
            >
              <div style={{ color: 'var(--muted)' }}>
                {source === 'mistakes'
                  ? current.label
                  : current.playerColor === 'w'
                    ? 'Find the strongest move for White.'
                    : 'Find the strongest move for Black.'}
              </div>
              {source === 'mistakes' && current.playedSan && (
                <div className="mt-1" style={{ color: 'var(--text)' }}>
                  You played{' '}
                  <span className="font-mono font-bold" style={{ color: 'var(--danger)' }}>
                    {current.playedSan}
                  </span>{' '}
                  ({current.classification}). Find the better move.
                </div>
              )}
            </div>

            {/* Stable-height feedback slot prevents panel height jitter */}
            <div className="min-h-[120px] flex flex-col gap-2.5">
              {status === 'playing' && !showSolution && (
                <div
                  className="flex-1 rounded-xl border border-dashed p-4 flex items-center justify-center text-center text-xs"
                  style={{ borderColor: 'var(--line)', color: 'var(--subtle)' }}
                >
                  Make your move on the board. Press <kbd className="mx-1 px-1.5 py-0.5 rounded font-mono text-[10px]" style={{ background: 'var(--surface-inset)', color: 'var(--muted)' }}>H</kbd> for a hint or <kbd className="mx-1 px-1.5 py-0.5 rounded font-mono text-[10px]" style={{ background: 'var(--surface-inset)', color: 'var(--muted)' }}>R</kbd> to reset.
                </div>
              )}

              {status === 'correct' && (
                <div
                  className="border rounded-xl p-4 text-xs flex flex-col gap-3"
                  style={{
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--text)',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                    <div>
                      <div className="font-bold text-sm">
                        {AFFIRMATIONS[index % AFFIRMATIONS.length]}
                      </div>
                      <p className="mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>
                        {current.hint}
                      </p>
                      {reviewOutcome?.correct && (
                        <p
                          className="mt-1.5 text-[11px] font-semibold tabular-nums"
                          style={{ color: 'var(--accent)' }}
                        >
                          Spaced repetition: next review in {reviewOutcome.intervalDays}d
                        </p>
                      )}
                    </div>
                  </div>
                  {source !== 'daily' && (
                    <button
                      type="button"
                      onClick={() => handleNext(false)}
                      className="w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                    >
                      Next Puzzle
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              {status === 'wrong' && lastAttempt && (
                <div
                  className="border rounded-xl p-4 text-xs flex flex-col gap-3"
                  style={{
                    background: 'var(--danger-soft)',
                    borderColor: 'var(--danger)',
                    color: 'var(--text)',
                  }}
                >
                  <div>
                    <div className="font-bold text-sm">
                      Not quite —{' '}
                      <span className="font-mono" style={{ color: 'var(--danger)' }}>
                        {lastAttempt.san}
                      </span>{' '}
                      misses the idea.
                    </div>
                    <p className="mt-1" style={{ color: 'var(--muted)' }}>
                      Retry to find the winning move, or move on to the next puzzle.
                    </p>
                    {reviewOutcome && !reviewOutcome.correct && (
                      <p
                        className="mt-1.5 text-[11px] font-semibold tabular-nums"
                        style={{ color: 'var(--danger)' }}
                      >
                        Spaced repetition reset to {reviewOutcome.intervalDays}d interval.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      style={{
                        background: 'var(--surface)',
                        borderColor: 'var(--line)',
                        color: 'var(--text)',
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                    {source !== 'daily' && (
                      <button
                        type="button"
                        onClick={() => handleNext(false)}
                        className="py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                      >
                        Next Puzzle
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {showSolution && status !== 'correct' && (
                <div
                  className="border rounded-xl p-3 text-xs"
                  style={{
                    background: 'var(--surface-inset)',
                    borderColor: 'var(--line-strong)',
                    color: 'var(--text)',
                  }}
                >
                  Best move:{' '}
                  <span className="font-mono font-bold" style={{ color: 'var(--accent)' }}>
                    {expectedSan}
                  </span>
                  <p className="mt-1" style={{ color: 'var(--muted)' }}>
                    {current.hint}
                  </p>
                </div>
              )}
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
              <button
                type="button"
                onClick={handleRetry}
                className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: 'var(--surface-inset)',
                  borderColor: 'var(--line)',
                  color: 'var(--text)',
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </button>

              <button
                type="button"
                onClick={() => setShowSolution((s) => !s)}
                aria-pressed={showSolution}
                className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: showSolution ? 'var(--accent-soft)' : 'var(--surface-inset)',
                  borderColor: showSolution ? 'var(--accent)' : 'var(--line)',
                  color: showSolution ? 'var(--accent)' : 'var(--text)',
                }}
              >
                <Eye className="w-3.5 h-3.5" />
                {showSolution ? 'Hide Hint' : 'Hint'}
              </button>

              {source !== 'daily' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNext(true)}
                    className="px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center cursor-pointer"
                    style={{
                      background: 'var(--surface-inset)',
                      borderColor: 'var(--line)',
                      color: 'var(--muted)',
                    }}
                    aria-label="Random puzzle"
                    title="Random puzzle"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNext(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ml-auto"
                    style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                  >
                    Next Puzzle
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
