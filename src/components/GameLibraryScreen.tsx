import React, { useRef, useState } from 'react';
import {
  Download,
  FileUp,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppScreen, SavedGame } from '../types/chess';
import { exportAnnotatedPgn, parseMultiplePgns } from '../utils/pgnTools';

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
  ownerId,
  onImportGames,
  onOpenGame,
  onDeleteGame,
  onReanalyzeGame,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | '1-0' | '0-1' | '1/2-1/2'>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importStatus, setImportStatus] = useState<string>('');

  const handlePgnImportText = (raw: string) => {
    const { games: parsed, failedCount } = parseMultiplePgns(raw);
    if (parsed.length === 0) {
      setImportStatus('No valid PGN games found. Please check the notation.');
      return;
    }

    const now = new Date().toISOString();
    const saved: SavedGame[] = parsed.map((p, idx) => ({
      id: `game-${Date.now()}-${idx}`,
      ownerId,
      white: p.white,
      black: p.black,
      event: p.event,
      date: p.date,
      result: p.result,
      eco: p.eco,
      openingName: p.openingName,
      pgn: p.pgn,
      initialFen: p.initialFen,
      moves: p.moves,
      analysisSummary: null,
      createdAt: now,
      updatedAt: now,
    }));

    onImportGames(saved);
    setPasteText('');
    setImportStatus(
      `Imported ${saved.length} game(s)${failedCount > 0 ? ` (${failedCount} invalid skipped)` : ''}.`
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handlePgnImportText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filtered = games.filter((g) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      g.white.toLowerCase().includes(q) ||
      g.black.toLowerCase().includes(q) ||
      g.openingName.toLowerCase().includes(q) ||
      g.eco.toLowerCase().includes(q) ||
      g.event.toLowerCase().includes(q);
    const matchesResult = resultFilter === 'all' || g.result === resultFilter;
    const matchesDate = !dateFilter || g.date.includes(dateFilter);
    return matchesSearch && matchesResult && matchesDate;
  });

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
    <div className="max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-sky-400" />
            Game Library ({games.length})
          </h2>
          <p className="text-xs text-slate-400">
            Import single or multi-game PGNs, search your history, and reopen analyses.
          </p>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pgn,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            Upload PGN File (Single / Multi)
          </button>
        </div>
      </div>

      {/* Paste PGN Box */}
      <details className="fw-disclosure bg-slate-900/80 border border-white/10 rounded-2xl">
        <summary>Paste PGN games</summary>
        <div className="flex flex-col gap-2.5">
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={3}
          placeholder="Paste one or multiple PGN games here to import into your library..."
          className="w-full bg-slate-950 border border-white/15 rounded-xl p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-sky-300">{importStatus}</span>
          <button
            onClick={() => handlePgnImportText(pasteText)}
            disabled={!pasteText.trim()}
            className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import PGN(s)
          </button>
        </div>
        </div>
      </details>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search opponent, opening, ECO, event..."
            className="w-full bg-slate-900 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
          />
        </div>

        <select
          value={resultFilter}
          onChange={(e) =>
            setResultFilter(e.target.value as 'all' | '1-0' | '0-1' | '1/2-1/2')
          }
          className="bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none cursor-pointer"
        >
          <option value="all">All Results</option>
          <option value="1-0">White Won (1-0)</option>
          <option value="0-1">Black Won (0-1)</option>
          <option value="1/2-1/2">Draw (1/2-1/2)</option>
        </select>

        <input
          type="text"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          placeholder="Filter by date (e.g. 2026 or 1858)..."
          className="bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
        />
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
