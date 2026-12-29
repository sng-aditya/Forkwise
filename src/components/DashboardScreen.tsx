import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Compass,
  Flame,
  LineChart,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { AppScreen, SavedGame, UserAccount } from '../types/chess';
import { computeChessFingerprint } from '../utils/insights';

const STREAK_KEY = 'forkwise_training_streak_v1';
const MISTAKE_CARDS_KEY = 'forkwise_mistake_cards_v1';

function readMistakesDue(): { due: number; total: number } {
  try {
    const raw = localStorage.getItem(MISTAKE_CARDS_KEY);
    if (!raw) return { due: 0, total: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { due: 0, total: 0 };
    const now = Date.now();
    let due = 0;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const card = item as { dueAt?: unknown; nextReviewAt?: unknown };
      const ts =
        typeof card.dueAt === 'number'
          ? card.dueAt
          : typeof card.nextReviewAt === 'number'
            ? card.nextReviewAt
            : null;
      if (ts !== null && ts <= now) {
        due += 1;
      }
    }
    return { due, total: parsed.length };
  } catch {
    return { due: 0, total: 0 };
  }
}

function readTrainingStreak(): { streak: number; solvedToday: number } {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return { streak: 0, solvedToday: 0 };
    const parsed = JSON.parse(raw) as { lastDate?: string; streak?: number; solvedToday?: number };
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    if (parsed.lastDate === today) {
      return { streak: parsed.streak || 0, solvedToday: parsed.solvedToday || 0 };
    }
    if (parsed.lastDate === yesterday) {
      return { streak: parsed.streak || 0, solvedToday: 0 };
    }
    return { streak: 0, solvedToday: 0 };
  } catch {
    return { streak: 0, solvedToday: 0 };
  }
}

interface DashboardScreenProps {
  user: UserAccount;
  games: SavedGame[];
  onNavigate: (screen: AppScreen) => void;
  onOpenGame: (game: SavedGame, targetScreen?: AppScreen) => void;
  onStartPlay: (mode: 'ai' | 'pvp') => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  user,
  games,
  onNavigate,
  onOpenGame,
  onStartPlay,
}) => {
  const analyzedGames = useMemo(
    () => games.filter((g) => g.analysisSummary !== null),
    [games]
  );

  const fingerprint = useMemo(() => computeChessFingerprint(games), [games]);
  const [streakInfo, setStreakInfo] = useState(() => readTrainingStreak());
  const [mistakesDue, setMistakesDue] = useState(() => readMistakesDue());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === STREAK_KEY) {
        setStreakInfo(readTrainingStreak());
      }
      if (!e.key || e.key === MISTAKE_CARDS_KEY) {
        setMistakesDue(readMistakesDue());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const avgAccuracy =
    analyzedGames.length > 0
      ? (
          analyzedGames.reduce(
            (sum, g) =>
              sum +
              (g.analysisSummary!.whiteAccuracy + g.analysisSummary!.blackAccuracy) / 2,
            0
          ) / analyzedGames.length
        ).toFixed(1)
      : null;

  const blundersPerGame =
    analyzedGames.length > 0
      ? (
          analyzedGames.reduce(
            (sum, g) =>
              sum +
              (g.analysisSummary!.whiteCounts.blunder || 0) +
              (g.analysisSummary!.blackCounts.blunder || 0),
            0
          ) / analyzedGames.length
        ).toFixed(1)
      : null;

  const quickActions: Array<{
    id: string;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    onClick: () => void;
    accent?: boolean;
  }> = [
    {
      id: 'play-bot',
      label: 'Play Bot',
      subtitle: 'Calibrated engines',
      icon: <Swords className="w-4 h-4" />,
      onClick: () => onStartPlay('ai'),
      accent: true,
    },
    {
      id: 'analyse',
      label: 'Analyse Game',
      subtitle: 'PGN, FEN & screenshot',
      icon: <LineChart className="w-4 h-4" />,
      onClick: () => onNavigate('analyse'),
    },
    {
      id: 'puzzles',
      label: 'Puzzles',
      subtitle: 'Daily tactics & mates',
      icon: <Sparkles className="w-4 h-4" />,
      onClick: () => onNavigate('puzzles'),
    },
    {
      id: 'broadcasts',
      label: 'Broadcasts',
      subtitle: 'Live master games',
      icon: <Radio className="w-4 h-4" />,
      onClick: () => onNavigate('broadcasts'),
    },
    {
      id: 'openings',
      label: 'Openings',
      subtitle: 'Theory & W/D/L tree',
      icon: <Compass className="w-4 h-4" />,
      onClick: () => onNavigate('openings'),
    },
  ];

  return (
    <div className="max-w-[1180px] w-full min-w-0 mx-auto px-3 sm:px-4 py-4 sm:py-6 flex flex-col gap-4 sm:gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate" style={{ color: 'var(--text)' }}>
            Welcome back, {user.displayName}
          </h1>
          <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
            {user.isGuest ? 'Guest workspace · Stored locally on this device' : user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="px-3 sm:px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          style={{
            background: 'var(--surface)',
            borderColor: 'var(--line)',
            color: 'var(--text)',
          }}
        >
          <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          Game Library
        </button>
      </div>

      {/* Quick Action Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
        {quickActions.map((action, idx) => (
          <button
            key={action.id}
            type="button"
            onClick={action.onClick}
            className={`text-left rounded-xl p-3 sm:p-4 border flex flex-col gap-1.5 sm:gap-2 min-w-0 cursor-pointer transition-colors ${
              idx === quickActions.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
            style={
              action.accent
                ? {
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent)',
                    color: 'var(--text)',
                  }
                : {
                    background: 'var(--surface)',
                    borderColor: 'var(--line)',
                    color: 'var(--text)',
                  }
            }
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center border shrink-0"
              style={
                action.accent
                  ? {
                      background: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: 'var(--on-accent)',
                    }
                  : {
                      background: 'var(--surface-inset)',
                      borderColor: 'var(--line)',
                      color: 'var(--accent)',
                    }
              }
            >
              {action.icon}
            </span>
            <div className="min-w-0">
              <div className="text-[13px] sm:text-sm font-bold leading-snug truncate">{action.label}</div>
              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--muted)' }}>
                {action.subtitle}
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 sm:gap-3">
        <div
          className="rounded-xl p-3 sm:p-4 border min-w-0"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="text-[11px] sm:text-xs flex items-center gap-1.5 mb-1.5 truncate" style={{ color: 'var(--muted)' }}>
            <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">Games Analysed</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums fw-stat-value" style={{ color: 'var(--text)' }}>
            {analyzedGames.length}
          </div>
          <div className="text-[11px] mt-0.5 tabular-nums truncate" style={{ color: 'var(--subtle)' }}>
            {games.length} saved in library
          </div>
        </div>

        <div
          className="rounded-xl p-3 sm:p-4 border min-w-0"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="text-[11px] sm:text-xs flex items-center gap-1.5 mb-1.5 truncate" style={{ color: 'var(--muted)' }}>
            <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate">Avg Accuracy</span>
          </div>
          <div
            className="text-xl sm:text-2xl font-bold tabular-nums fw-stat-value"
            style={{ color: avgAccuracy ? 'var(--accent)' : 'var(--muted)' }}
          >
            {avgAccuracy ? `${avgAccuracy}%` : '—'}
          </div>
          <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--subtle)' }}>
            Across reviewed games
          </div>
        </div>

        <div
          className="rounded-xl p-3 sm:p-4 border min-w-0"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="text-[11px] sm:text-xs flex items-center gap-1.5 mb-1.5 truncate" style={{ color: 'var(--muted)' }}>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--warn)' }} />
            <span className="truncate">Blunders / Game</span>
          </div>
          <div
            className="text-xl sm:text-2xl font-bold tabular-nums fw-stat-value"
            style={{ color: blundersPerGame ? 'var(--text)' : 'var(--muted)' }}
          >
            {blundersPerGame ?? '—'}
          </div>
          <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--subtle)' }}>
            Average per game
          </div>
        </div>

        <div
          className="rounded-xl p-3 sm:p-4 border min-w-0"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="text-[11px] sm:text-xs flex items-center gap-1.5 mb-1.5 truncate" style={{ color: 'var(--muted)' }}>
            <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--warn)' }} />
            <span className="truncate">Puzzle Streak</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums fw-stat-value" style={{ color: 'var(--warn)' }}>
            {streakInfo.streak}d
          </div>
          <div className="text-[11px] mt-0.5 tabular-nums truncate" style={{ color: 'var(--subtle)' }}>
            {streakInfo.solvedToday} solved today
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('puzzles')}
          className="col-span-2 md:col-span-1 text-left rounded-xl p-3 sm:p-4 border min-w-0 flex flex-row md:flex-col items-center md:items-stretch justify-between gap-2 cursor-pointer transition-colors"
          style={
            mistakesDue.due > 0
              ? {
                  background: 'var(--warn-soft)',
                  borderColor: 'var(--warn)',
                }
              : {
                  background: 'var(--surface)',
                  borderColor: 'var(--line)',
                }
          }
          aria-label={`Mistakes due for review: ${mistakesDue.due}`}
        >
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs flex items-center gap-1.5 md:mb-1.5 truncate" style={{ color: mistakesDue.due > 0 ? 'var(--warn)' : 'var(--muted)' }}>
              <RotateCcw className="w-3.5 h-3.5 shrink-0" style={{ color: mistakesDue.due > 0 ? 'var(--warn)' : 'var(--accent)' }} />
              <span className="truncate font-semibold md:font-normal">Mistakes Due</span>
            </div>
            <div
              className="hidden md:block text-xl sm:text-2xl font-bold tabular-nums fw-stat-value"
              style={{ color: mistakesDue.due > 0 ? 'var(--warn)' : 'var(--text)' }}
            >
              {mistakesDue.due}
            </div>
            <div className="text-[11px] mt-0.5 tabular-nums truncate" style={{ color: 'var(--subtle)' }}>
              {mistakesDue.due > 0
                ? `${mistakesDue.total} queued · Review now`
                : mistakesDue.total > 0
                  ? `${mistakesDue.total} queued · All caught up`
                  : '0 queued · Retry queue'}
            </div>
          </div>
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            <span
              className="text-xl font-bold tabular-nums fw-stat-value"
              style={{ color: mistakesDue.due > 0 ? 'var(--warn)' : 'var(--text)' }}
            >
              {mistakesDue.due}
            </span>
            <ArrowRight className="w-4 h-4" style={{ color: mistakesDue.due > 0 ? 'var(--warn)' : 'var(--subtle)' }} />
          </div>
        </button>
      </div>

      {/* Onboarding state when no games exist yet */}
      {games.length === 0 ? (
        <div
          className="rounded-2xl border p-8 flex flex-col items-center text-center gap-3"
          style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div
            className="w-12 h-12 rounded-2xl border flex items-center justify-center"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <Play className="w-5 h-5" />
          </div>
          <h3 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            Start your first chess session
          </h3>
          <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
            Play a game against a calibrated bot, import a PGN to review accuracy and key
            mistakes, or sharpen your calculation with daily puzzles.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 mt-2">
            <button
              type="button"
              onClick={() => onStartPlay('ai')}
              className="px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <Swords className="w-3.5 h-3.5" />
              Play Bot
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analysis')}
              className="px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                background: 'var(--surface-inset)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              <LineChart className="w-3.5 h-3.5" />
              Analyse a Game
            </button>
            <button
              type="button"
              onClick={() => onNavigate('puzzles')}
              className="px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                background: 'var(--surface-inset)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Open Puzzles
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Personal Chess Fingerprint (only when analysed games exist) */}
          {fingerprint && (
            <div
              className="rounded-2xl border p-4"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                  Performance Profile
                </h3>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--subtle)' }}>
                  {fingerprint.gamesCount} analysed game(s)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {fingerprint.metrics.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl p-3 border flex flex-col gap-1.5"
                    style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
                  >
                    <div className="flex items-center justify-between text-xs gap-1">
                      <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                        {m.label}
                      </span>
                      <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                        {m.score}
                      </span>
                    </div>
                    <div
                      className="h-1.5 rounded-full overflow-hidden"
                      style={{ background: 'var(--surface-raised)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${m.score}%`, backgroundColor: m.color }}
                      />
                    </div>
                    <span className="text-[10px] leading-tight" style={{ color: 'var(--muted)' }}>
                      {m.summary}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compact Clickable Recent Games */}
          <div
            className="rounded-2xl border p-4"
            style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                Recent Games
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="text-xs font-semibold flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {games.slice(0, 6).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onOpenGame(g, g.analysisSummary ? 'review' : 'analysis')}
                  className="w-full text-left rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                  style={{
                    background: 'var(--surface-inset)',
                    borderColor: 'var(--line)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {g.white} vs {g.black}
                      <span
                        className="text-xs font-mono tabular-nums ml-2"
                        style={{ color: 'var(--muted)' }}
                      >
                        {g.result}
                      </span>
                    </div>
                    <div className="text-[11px] truncate tabular-nums" style={{ color: 'var(--subtle)' }}>
                      {g.eco ? `${g.eco} · ` : ''}
                      {g.openingName || 'Opening'} · {g.date} · {g.moves.length} plies
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {g.analysisSummary ? (
                      <span
                        className="text-xs font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md border"
                        style={{
                          background: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                      >
                        {g.analysisSummary.whiteAccuracy}% / {g.analysisSummary.blackAccuracy}%
                      </span>
                    ) : (
                      <span
                        className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                        style={{ background: 'var(--surface-raised)', color: 'var(--muted)' }}
                      >
                        Unanalysed
                      </span>
                    )}
                    <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--subtle)' }} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
