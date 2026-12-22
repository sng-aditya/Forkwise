import React, { useEffect, useMemo, useState } from 'react';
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
import type { BoardTheme, PieceTheme, SavedGame } from '../types/chess';
import { extractTrainingPuzzles } from '../utils/insights';
import { soundEngine } from '../utils/sound';
import { ChessBoard } from './ChessBoard';

const DAILY_GOAL = 5;
const STREAK_KEY = 'forkwise_training_streak_v1';
const SOLVED_KEY = 'forkwise_solved_puzzles_v1';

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
}

const AFFIRMATIONS = [
  'Brilliant find — that was the exact right move!',
  'Sharp vision! You spotted the winning continuation.',
  'Nailed it! Strong calculation.',
  'Spot on! That keeps maximum pressure on your opponent.',
  'Well played! Clean and accurate execution.',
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
  const [source, setSource] = useState<'mistakes' | 'practice' | 'daily'>(
    gamePuzzles.length > 0 ? 'mistakes' : 'practice'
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

  // Live board position & step inside multi-move puzzles (allows showing wrong moves!)
  const [stepIdx, setStepIdx] = useState(0);
  const [displayFen, setDisplayFen] = useState<string>(new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  const filteredBank = useMemo(() => {
    const unsolved = PUZZLE_BANK.filter((p) => {
      if (solvedIds.has(p.id)) return false;
      const okDiff = difficulty === 'all' || p.difficulty === difficulty;
      const okCat = category === 'all' || p.category === category;
      return okDiff && okCat;
    });
    return unsolved;
  }, [difficulty, category, solvedIds]);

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
  }, [source, dailyPuzzle, filteredBank, gamePuzzles, index]);

  // Reset displayed board whenever the active puzzle changes
  useEffect(() => {
    if (current) {
      setDisplayFen(current.fenStart);
      setStepIdx(0);
      setStatus('playing');
      setShowSolution(false);
      setLastAttempt(null);
      setLastMove(null);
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

  const handleRetry = () => {
    if (!current) return;
    setDisplayFen(current.fenStart);
    setStepIdx(0);
    setStatus('playing');
    setLastAttempt(null);
    setLastMove(null);
  };

  const handleNext = (random = false) => {
    const len = source === 'practice' ? filteredBank.length : gamePuzzles.length;
    if (len > 0) {
      setIndex((i) =>
        random && len > 1 ? Math.floor(Math.random() * len) : (i + 1) % len
      );
    }
  };

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
    if (!current || status === 'correct' || status === 'wrong') return false;
    const chess = new Chess(displayFen);
    try {
      const m = chess.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;

      const uci = `${m.from}${m.to}${m.promotion || ''}`;
      // Always animate the user's legal move on the board (even if wrong!)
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
        return true;
      }

      // Correct move!
      if (chess.isCheckmate() || stepIdx + 1 >= current.solutionUci.length) {
        soundEngine.playPromote();
        setStatus('correct');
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

      // Multi-move puzzle: play the opponent's forced reply automatically!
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
    current && expectedUci && (showSolution || (status === 'wrong' && showSolution))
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
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      {/* Top Source & Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center bg-slate-900 p-1 rounded-xl border border-white/10 gap-1">
          <button
            onClick={() => setSource('mistakes')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              source === 'mistakes' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5" />
            My Mistakes ({gamePuzzles.length})
          </button>
          <button
            onClick={() => {
              setSource('practice');
              setIndex(0);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              source === 'practice' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Unlimited Practice
          </button>
          <button
            onClick={() => setSource('daily')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              source === 'daily' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            Daily Puzzle
          </button>
        </div>

        <div className="flex items-center gap-3 bg-slate-900/80 border border-white/10 rounded-xl px-3.5 py-2 text-xs">
          <Flame className="w-4 h-4 text-amber-400" />
          <span className="font-semibold text-white">
            Daily Goal: {streakState.solvedToday}/{DAILY_GOAL}
          </span>
          <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-500" style={{ width: `${goalPct}%` }} />
          </div>
          <span className="text-amber-300 font-bold">{streakState.streak}d streak</span>
        </div>
      </div>

      {/* Practice Filters: Difficulty & Mate-in-1/2/3 */}
      {source === 'practice' && (
        <div className="flex flex-wrap items-center gap-2 bg-slate-900/75 border border-white/10 rounded-xl p-3 text-xs">
          <select
            value={difficulty}
            onChange={(e) => {
              setDifficulty(e.target.value as PuzzleDifficulty);
              setIndex(0);
            }}
            className="bg-slate-950 border border-white/15 rounded-lg px-3 py-1.5 text-white cursor-pointer"
          >
            <option value="all">All Levels</option>
            <option value="beginner">Beginner (600–1100)</option>
            <option value="intermediate">Intermediate (1100–1600)</option>
            <option value="advanced">Advanced (1600–2100)</option>
            <option value="gm">GM (2100+)</option>
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as PuzzleCategory);
              setIndex(0);
            }}
            className="bg-slate-950 border border-white/15 rounded-lg px-3 py-1.5 text-white cursor-pointer"
          >
            <option value="all">All Themes</option>
            <option value="mate1">Mate in 1</option>
            <option value="mate2">Mate in 2</option>
            <option value="mate3">Mate in 3</option>
            <option value="tactics">Tactics</option>
          </select>

          <span className="ml-auto text-slate-400">
            {filteredBank.length} matching puzzle(s)
          </span>
        </div>
      )}

      {source === 'daily' && loadingDaily && (
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-sky-300">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading today&apos;s daily puzzle…
        </div>
      )}

      {!loadingDaily && !current && (
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-10 flex flex-col items-center gap-3 text-center">
          <Dumbbell className="w-10 h-10 text-emerald-400" />
          <h2 className="text-lg font-bold text-white">
            {source === 'practice' && solvedIds.size > 0
              ? 'All Matching Puzzles Completed!'
              : 'No Puzzles Ready'}
          </h2>
          <p className="text-xs text-slate-400 max-w-md">
            {source === 'mistakes'
              ? 'Analyse a game to turn your blunders into puzzles, or switch to Unlimited Practice!'
              : source === 'practice' && solvedIds.size > 0
                ? 'Great work! Change filters or reset solved progress to replay them.'
                : 'Could not load the daily puzzle right now. Please check your connection.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            {solvedIds.size > 0 && (
              <button
                onClick={() => {
                  const empty = new Set<string>();
                  setSolvedIds(empty);
                  persistSolvedIds(empty);
                  setIndex(0);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-semibold cursor-pointer"
              >
                Reset Solved Progress
              </button>
            )}
            <button
              onClick={onGoAnalyse}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Analyse a Game
            </button>
          </div>
        </div>
      )}

      {current && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,560px)_minmax(300px,1fr)] gap-6 items-start justify-center">
          <div className="w-full max-w-[560px] mx-auto flex flex-col items-center gap-2.5 shrink-0">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold border shadow-sm ${
                current.playerColor === 'w'
                  ? 'bg-slate-100 text-slate-900 border-slate-300'
                  : 'bg-slate-900 text-white border-white/20'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full border ${
                  current.playerColor === 'w'
                    ? 'bg-white border-slate-400'
                    : 'bg-slate-950 border-slate-500'
                }`}
              />
              {current.playerColor === 'w' ? 'White to move' : 'Black to move'}
            </div>

            <div className="w-full aspect-square">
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

          <div className="w-full min-w-0 bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-400 shrink-0" />
                {source === 'daily' ? 'Daily Puzzle' : source === 'practice' ? current.label : title}
              </h2>
              {current.rating && (
                <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-1 rounded-full shrink-0">
                  {current.rating}
                </span>
              )}
            </div>

            <div className="bg-slate-950/70 border border-white/10 rounded-xl p-3 text-xs">
              <div className="text-slate-400">
                {source === 'mistakes' ? current.label : current.playerColor === 'w' ? 'White to find the best move' : 'Black to find the best move'}
              </div>
              {source === 'mistakes' && current.playedSan && (
                <div className="text-slate-300 mt-1">
                  You played{' '}
                  <span className="font-mono font-bold text-red-400">{current.playedSan}</span> (
                  {current.classification}). Find the stronger continuation!
                </div>
              )}
            </div>

            {status === 'correct' && (
              <div className="bg-emerald-500/15 border border-emerald-500/35 rounded-xl p-4 text-xs text-emerald-200 flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-white text-sm">
                      {AFFIRMATIONS[index % AFFIRMATIONS.length]}
                    </div>
                    <p className="mt-1 text-emerald-100/90 leading-relaxed">{current.hint}</p>
                  </div>
                </div>
                {source !== 'daily' && (
                  <button
                    onClick={() => handleNext(false)}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    Next Puzzle
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {status === 'wrong' && lastAttempt && (
              <div className="bg-red-500/15 border border-red-500/35 rounded-xl p-4 text-xs text-red-200 flex flex-col gap-3">
                <div>
                  <div className="font-bold text-white text-sm">
                    Not quite — <span className="font-mono text-red-300">{lastAttempt.san}</span> isn&apos;t the best move.
                  </div>
                  <p className="text-red-100/85 mt-1">
                    Take it back to find a stronger move, or skip ahead to the next puzzle.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={handleRetry}
                    className="py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                  {source !== 'daily' && (
                    <button
                      onClick={() => handleNext(false)}
                      className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      Next Puzzle
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {showSolution && status !== 'correct' && (
              <div className="bg-sky-500/15 border border-sky-500/30 rounded-xl p-3 text-xs text-sky-200">
                Best move:{' '}
                <span className="font-mono font-bold text-white">{expectedSan}</span>
                <p className="mt-1 text-sky-100/90">{current.hint}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                onClick={handleRetry}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </button>

              <button
                onClick={() => setShowSolution((s) => !s)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                {showSolution ? 'Hide Hint' : 'Hint'}
              </button>

              {source !== 'daily' && (
                <>
                  <button
                    onClick={() => handleNext(true)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Random puzzle"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleNext(false)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer ml-auto"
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
