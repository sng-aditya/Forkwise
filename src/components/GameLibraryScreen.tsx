import React, { useState } from 'react';
import {
  Download,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { AppScreen, SavedGame } from '../types/chess';
import { exportAnnotatedPgn } from '../utils/pgnTools';

interface GameLibraryScreenProps {
  games: SavedGame[];
  ownerId: string;
  onImportGames: (games: SavedGame[]) => void;
  onOpenGame: (game: SavedGame, screen: AppScreen) => void;
  onDeleteGame: (gameId: string) => void;
  onReanalyzeGame: (game: SavedGame) => void;
}

export const GameLibraryScreen: React.FC<GameLibraryScreenProps> = ({
  games,
  onOpenGame,
  onDeleteGame,
  onReanalyzeGame,
}) => {
  const [historyTab, setHistoryTab] = useState<'played' | 'analysis'>('played');
  const [resultFilter, setResultFilter] = useState<'all' | '1-0' | '0-1' | '1/2-1/2'>('all');

  const playedGames = games
    .filter((g) => /stockfish|vs\s|bot|friend|online/i.test(g.event || ''))
    .slice(0, 20);
  const analysisGames = games
    .filter((g) => !/stockfish|vs\s|bot|friend|online/i.test(g.event || ''))
    .slice(0, 20);
  const activeList = historyTab === 'played' ? playedGames : analysisGames;

  const filtered = activeList.filter((g) => resultFilter === 'all' || g.result === resultFilter);

  const handleExport = (g: SavedGame) => {
    const pgn = exportAnnotatedPgn({
      white: g.white,
      black: g.black,
      event: g.event,
      date: g.date,
      result: g.result,
      eco: g.eco,
      openingName: g.openingName,
      moves: g.moves,
      analyzedMoves: g.analysisSummary?.moves,
    });
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${g.white}-vs-${g.black}.pgn`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full min-w-0 max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full sm:w-auto bg-slate-900 p-1 rounded-xl border border-white/10 gap-1">
          <button
            onClick={() => setHistoryTab('played')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
              historyTab === 'played' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            Game History ({playedGames.length})
          </button>
          <button
            onClick={() => setHistoryTab('analysis')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
              historyTab === 'analysis' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            Analysis History ({analysisGames.length})
          </button>
        </div>

        <select
          value={resultFilter}
          onChange={(e) =>
            setResultFilter(e.target.value as 'all' | '1-0' | '0-1' | '1/2-1/2')
          }
          className="w-full sm:w-auto bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none cursor-pointer"
        >
          <option value="all">All Results</option>
          <option value="1-0">White Won (1-0)</option>
          <option value="0-1">Black Won (0-1)</option>
          <option value="1/2-1/2">Draw (1/2-1/2)</option>
        </select>
      </div>

      {/* Game List */}
      <div className="flex flex-col gap-2.5">
        {filtered.length === 0 ? (
          <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400">
            No matching games found.
          </div>
        ) : (
          filtered.map((g) => (
            <div
              key={g.id}
              className="bg-slate-900/80 border border-white/10 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span>
                    {g.white} vs {g.black}
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                    {g.result}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {g.eco} • {g.openingName} • {g.event} • {g.date} • {g.moves.length} plies
                </div>
                {g.analysisSummary && (
                  <div className="text-[11px] text-emerald-400 mt-1 font-mono">
                    Accuracy: {g.analysisSummary.whiteAccuracy}% /{' '}
                    {g.analysisSummary.blackAccuracy}% • Est. Elo:{' '}
                    {g.analysisSummary.whiteEstimatedElo} / {g.analysisSummary.blackEstimatedElo}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => onOpenGame(g, g.analysisSummary ? 'review' : 'analysis')}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Open
                </button>
                <button
                  onClick={() => onReanalyzeGame(g)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                  title="Re-analyze with current engine settings"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Analyze
                </button>
                <button
                  onClick={() => handleExport(g)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                  title="Export PGN"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onDeleteGame(g.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/70 text-red-300 text-xs font-medium cursor-pointer"
                  title="Delete Game"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
