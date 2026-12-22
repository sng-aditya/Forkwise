import React from 'react';
import {
  Activity,
  Award,
  BookOpen,
  FolderOpen,
  LineChart,
  Play,
  Sparkles,
} from 'lucide-react';
import type { AppScreen, SavedGame, UserAccount } from '../types/chess';
import { computeChessFingerprint } from '../utils/insights';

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
  const analyzedGames = games.filter((g) => g.analysisSummary !== null);
  const fingerprint = computeChessFingerprint(games);
  const avgAccuracy =
    analyzedGames.length > 0
      ? (
          analyzedGames.reduce(
            (sum, g) =>
              sum +
              ((g.analysisSummary!.whiteAccuracy + g.analysisSummary!.blackAccuracy) / 2),
            0
          ) / analyzedGames.length
        ).toFixed(1)
      : '—';

  const avgElo =
    analyzedGames.length > 0
      ? Math.round(
          analyzedGames.reduce(
            (sum, g) =>
              sum +
              (g.analysisSummary!.whiteEstimatedElo + g.analysisSummary!.blackEstimatedElo) / 2,
            0
          ) / analyzedGames.length
        )
      : '—';

  const totalBrilliancies = analyzedGames.reduce(
    (sum, g) =>
      sum +
      (g.analysisSummary!.whiteCounts.brilliant || 0) +
      (g.analysisSummary!.blackCounts.brilliant || 0),
    0
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Welcome, {user.displayName}</h2>
          <p className="text-xs text-slate-400">
            {user.isGuest ? 'Guest Mode (Local Storage)' : user.email}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('analysis')}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LineChart className="w-4 h-4" />
            Analysis Board
          </button>
          <button
            onClick={() => onNavigate('image-analysis')}
            className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Analyse from Image
          </button>
          <button
            onClick={() => onNavigate('library')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            Import PGN
          </button>
          <button
            onClick={() => onStartPlay('ai')}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-4 h-4 text-emerald-400" />
            Play vs AI
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <BookOpen className="w-3.5 h-3.5 text-sky-400" />
            Saved Games
          </div>
          <div className="text-2xl font-bold text-white">{games.length}</div>
          <div className="text-[11px] text-slate-500">{analyzedGames.length} analysed</div>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Avg Accuracy
          </div>
          <div className="text-2xl font-bold text-emerald-400">
            {avgAccuracy === '—' ? '—' : `${avgAccuracy}%`}
          </div>
          <div className="text-[11px] text-slate-500">Across analysed games</div>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            Avg Est. Elo
          </div>
          <div className="text-2xl font-bold text-amber-300">{avgElo}</div>
          <div className="text-[11px] text-slate-500">Performance rating</div>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
            <Sparkles className="w-3.5 h-3.5 text-teal-400" />
            Brilliant Moves
          </div>
          <div className="text-2xl font-bold text-teal-300">{totalBrilliancies}</div>
          <div className="text-[11px] text-slate-500">Sound sacrifices found</div>
        </div>
      </div>

      {/* Personal Chess Fingerprint */}
      {fingerprint && (
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-white">Personal Chess Fingerprint</h3>
            <span className="text-[11px] text-slate-400">
              Based on {fingerprint.gamesCount} analysed game(s)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {fingerprint.metrics.map((m) => (
              <div
                key={m.id}
                className="bg-slate-950/70 border border-white/5 rounded-xl p-3 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white truncate pr-1">{m.label}</span>
                  <span className="font-mono font-bold text-slate-200">{m.score}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${m.score}%`, backgroundColor: m.color }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 leading-tight">{m.summary}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Games */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-white">Recent Games</h3>
          <button
            onClick={() => onNavigate('library')}
            className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            View All →
          </button>
        </div>

        {games.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400">
            No saved games yet. Play a game, analyze a position, or import a PGN in the Library.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {games.slice(0, 6).map((g) => (
              <div
                key={g.id}
                className="bg-slate-950/70 border border-white/5 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 hover:border-white/15 transition"
              >
                <div>
                  <div className="text-sm font-semibold text-white">
                    {g.white} vs {g.black}{' '}
                    <span className="text-xs font-mono text-slate-400 ml-1">({g.result})</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {g.eco} • {g.openingName} • {g.date} • {g.moves.length} plies
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {g.analysisSummary && (
                    <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-lg">
                      {g.analysisSummary.whiteAccuracy}% / {g.analysisSummary.blackAccuracy}%
                    </span>
                  )}
                  <button
                    onClick={() => onOpenGame(g, g.analysisSummary ? 'review' : 'analysis')}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
