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
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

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
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="w-full min-w-0 max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-4">
      <h1 className="sr-only">Game Library</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Game history view"
          className="flex w-full sm:w-auto p-1 rounded-xl border gap-1"
          style={{ backgroundColor: 'var(--surface-inset)', borderColor: 'var(--line)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={historyTab === 'played'}
            onClick={() => {
              setHistoryTab('played');
              setPendingDeleteId(null);
            }}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
            style={
              historyTab === 'played'
                ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            Game History ({playedGames.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={historyTab === 'analysis'}
            onClick={() => {
              setHistoryTab('analysis');
              setPendingDeleteId(null);
            }}
            className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
            style={
              historyTab === 'analysis'
                ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            Analysis History ({analysisGames.length})
          </button>
        </div>

        <select
          aria-label="Filter games by result"
          value={resultFilter}
          onChange={(e) =>
            setResultFilter(e.target.value as 'all' | '1-0' | '0-1' | '1/2-1/2')
          }
          className="w-full sm:w-auto border rounded-xl px-3 py-2 text-xs focus:outline-none cursor-pointer"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--line)',
            color: 'var(--text)',
          }}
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
          <div
            className="border rounded-2xl p-8 text-center text-xs"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
              color: 'var(--muted)',
            }}
          >
            No matching games found.
          </div>
        ) : (
          filtered.map((g) => (
            <div
              key={g.id}
              className="border rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <div className="min-w-0">
                <div className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  <span>
                    {g.white} vs {g.black}
                  </span>
                  <span
                    className="text-xs font-mono px-2 py-0.5 rounded"
                    style={{ backgroundColor: 'var(--surface-raised)', color: 'var(--muted)' }}
                  >
                    {g.result}
                  </span>
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  {g.eco} • {g.openingName} • {g.event} • {g.date} • {g.moves.length} plies
                </div>
                {g.analysisSummary && (
                  <div className="text-[11px] mt-1 font-mono" style={{ color: 'var(--accent)' }}>
                    Accuracy: {g.analysisSummary.whiteAccuracy}% /{' '}
                    {g.analysisSummary.blackAccuracy}%
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenGame(g, g.analysisSummary ? 'review' : 'analysis')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => onReanalyzeGame(g)}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-raised)',
                    borderColor: 'var(--line)',
                    color: 'var(--text)',
                  }}
                  title="Re-analyze with current engine settings"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Analyze
                </button>
                <button
                  type="button"
                  onClick={() => handleExport(g)}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-raised)',
                    borderColor: 'var(--line)',
                    color: 'var(--text)',
                  }}
                  title="Export PGN"
                  aria-label={`Export ${g.white} vs ${g.black} PGN`}
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                {pendingDeleteId === g.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteGame(g.id);
                        setPendingDeleteId(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--danger-soft)',
                        borderColor: 'var(--danger)',
                        color: 'var(--danger)',
                      }}
                    >
                      Confirm delete?
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(null)}
                      className="px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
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
                    onClick={() => setPendingDeleteId(g.id)}
                    className="px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-raised)',
                      borderColor: 'var(--line)',
                      color: 'var(--danger)',
                    }}
                    title="Delete Game"
                    aria-label={`Delete ${g.white} vs ${g.black}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
