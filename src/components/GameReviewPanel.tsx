import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Download,
  FileBarChart,
  Loader2,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AnalyzedMove,
  EngineConfig,
  EngineLine,
  ExplanationLevel,
  GameAnalysisSummary,
  MoveClassification,
} from '../types/chess';
import { EvalGraph } from './EvalGraph';

interface GameReviewPanelProps {
  summary: GameAnalysisSummary | null;
  isAnalyzingGame: boolean;
  analysisProgress: { done: number; total: number };
  currentPly: number;
  totalPlies: number;
  engineLines: EngineLine[];
  isEngineThinking: boolean;
  enginePaused: boolean;
  engineConfig: EngineConfig;
  explanationLevel?: ExplanationLevel;
  pgn: string;
  fen: string;
  onRunFullReview: () => void;
  onSelectPly: (ply: number) => void;
  onImportPgnOrFen: (text: string) => boolean;
  onToggleEnginePaused: () => void;
  onSaveGame: () => void;
  onOpenReport: () => void;
  onApplyEngineMove?: (uciMove: string) => void;
  onRetryMistake?: (puzzleId?: string) => void;
}

export const CLASS_META: Record<
  MoveClassification,
  { label: string; color: string; bg: string; badge: string; hex: string }
> = {
  brilliant: { label: 'Brilliant', color: 'text-[#2dd4bf]', bg: 'bg-[#1baca6]/15', badge: '!!', hex: '#1baca6' },
  great: { label: 'Great', color: 'text-[#60a5fa]', bg: 'bg-[#5c8bb0]/20', badge: '!', hex: '#5c8bb0' },
  best: { label: 'Best', color: 'text-[#a3e635]', bg: 'bg-[#96bc4b]/15', badge: '★', hex: '#96bc4b' },
  excellent: { label: 'Excellent', color: 'text-[#86efac]', bg: 'bg-[#96bc4b]/10', badge: '✓', hex: '#96bc4b' },
  good: { label: 'Good', color: 'text-[#bef264]', bg: 'bg-[#81b64c]/10', badge: '○', hex: '#81b64c' },
  book: { label: 'Book', color: 'text-[#d6b38b]', bg: 'bg-[#a88865]/15', badge: '📖', hex: '#a88865' },
  inaccuracy: { label: 'Inaccuracy', color: 'text-[#facc15]', bg: 'bg-[#f7c631]/15', badge: '?!', hex: '#f7c631' },
  mistake: { label: 'Mistake', color: 'text-[#fb923c]', bg: 'bg-[#e58f2a]/15', badge: '?', hex: '#e58f2a' },
  miss: { label: 'Miss', color: 'text-[#ff8a7a]', bg: 'bg-[#ff7769]/15', badge: '✕', hex: '#ff7769' },
  blunder: { label: 'Blunder', color: 'text-[#f87171]', bg: 'bg-[#ca3431]/20', badge: '??', hex: '#ca3431' },
};

const DISPLAY_ORDER: MoveClassification[] = [
  'inaccuracy',
  'mistake',
  'blunder',
];

export const GameReviewPanel: React.FC<GameReviewPanelProps> = ({
  summary,
  isAnalyzingGame,
  analysisProgress,
  currentPly,
  totalPlies,
  engineConfig,
  pgn,
  fen,
  onRunFullReview,
  onSelectPly,
  onImportPgnOrFen,
  onSaveGame,
  onOpenReport,
  onRetryMistake,
}) => {
  const [showImport, setShowImport] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const activeAnalyzedMove: AnalyzedMove | undefined =
    summary && currentPly > 0 ? summary.moves[currentPly - 1] : undefined;

  const handleImport = () => {
    const trimmed = importText.trim();
    if (!trimmed) {
      setImportError('Paste a PGN game or FEN position first.');
      return;
    }
    const ok = onImportPgnOrFen(trimmed);
    if (ok) {
      setShowImport(false);
      setImportText('');
      setImportError('');
    } else {
      setImportError('Invalid PGN or FEN string.');
    }
  };

  const handleCopyPgn = () => {
    navigator.clipboard.writeText(pgn || fen).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Full Game Review Trigger */}
      <div className="bg-slate-900/80 border border-white/10 rounded-xl p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-semibold text-white">Game Review</span>
          </div>
          <div className="flex items-center gap-1.5">
            {totalPlies > 0 && (
              <button
                onClick={() => {
                  onSaveGame();
                  setSavedNotice(true);
                  setTimeout(() => setSavedNotice(false), 1800);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1 cursor-pointer"
                title="Save game to Library"
              >
                <Save className="w-3.5 h-3.5 text-sky-400" />
                {savedNotice ? 'Saved!' : 'Save'}
              </button>
            )}
            {totalPlies > 0 && !isAnalyzingGame && (
              <button
                onClick={onRunFullReview}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <Activity className="w-3.5 h-3.5" />
                {summary ? 'Re-Analyze' : 'Analyze Game'}
              </button>
            )}
          </div>
        </div>

        {totalPlies === 0 && (
          <p className="text-xs text-slate-400">
            Play a game or import a PGN/FEN to run Stockfish 19 move-by-move review (depth{' '}
            {engineConfig.depth}) and expected rating estimation.
          </p>
        )}

        {isAnalyzingGame && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-sky-300">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Evaluating at depth {engineConfig.depth}...
              </span>
              <span>
                {analysisProgress.done} / {analysisProgress.total}
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-500 transition-all duration-200"
                style={{
                  width: `${
                    analysisProgress.total > 0
                      ? (analysisProgress.done / analysisProgress.total) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {summary && !isAnalyzingGame && (
          <div className="flex flex-col gap-2.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1 min-w-0">
                <BookOpen className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <span className="truncate font-medium">
                  {summary.ecoCode} • {summary.openingName}
                </span>
              </div>
              <button
                onClick={onOpenReport}
                className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/30 text-sky-300 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <FileBarChart className="w-3.5 h-3.5" />
                Full Report
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="bg-slate-950/70 border border-white/10 rounded-lg p-2.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-white inline-block border border-slate-400" />
                    White
                  </span>
                  <span className="text-xs font-bold text-emerald-400">
                    {summary.whiteAccuracy.toFixed(1)}%
                  </span>
                </div>
                <div className="text-[10px] text-slate-400">
                  ACPL: {summary.whiteAcpl} cp
                </div>
              </div>

              <div className="bg-slate-950/70 border border-white/10 rounded-lg p-2.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-800 inline-block border border-slate-500" />
                    Black
                  </span>
                  <span className="text-xs font-bold text-emerald-400">
                    {summary.blackAccuracy.toFixed(1)}%
                  </span>
                </div>
                <div className="text-[10px] text-slate-400">
                  ACPL: {summary.blackAcpl} cp
                </div>
              </div>
            </div>

            {activeAnalyzedMove &&
              ['inaccuracy', 'mistake', 'blunder'].includes(activeAnalyzedMove.moveClassification) && (
                <div className="bg-slate-950/85 border border-white/15 rounded-lg p-2.5 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-white">
                      {activeAnalyzedMove.moveNumber}.
                      {activeAnalyzedMove.playerColor === 'b' ? '..' : ''}{' '}
                      {activeAnalyzedMove.sanNotation}
                    </span>
                    <span className="text-slate-400 ml-2 text-[11px]">
                      Best: <strong className="text-emerald-400">{activeAnalyzedMove.bestMoveSan}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        CLASS_META[activeAnalyzedMove.moveClassification].bg
                      } ${CLASS_META[activeAnalyzedMove.moveClassification].color}`}
                    >
                      {CLASS_META[activeAnalyzedMove.moveClassification].badge}{' '}
                      {CLASS_META[activeAnalyzedMove.moveClassification].label}
                    </span>
                    {onRetryMistake && (
                      <button
                        onClick={() =>
                          onRetryMistake(
                            `${activeAnalyzedMove.gameId}-ply-${activeAnalyzedMove.plyNumber}`
                          )
                        }
                        className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 text-[10px] font-semibold cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              )}

            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              className="text-[11px] text-slate-400 hover:text-white flex items-center justify-between px-1 py-0.5 cursor-pointer"
            >
              <span className="font-semibold">
                {showBreakdown ? 'Hide' : 'Show'} Classification Breakdown
              </span>
              <span>{showBreakdown ? '▲' : '▼'}</span>
            </button>

            {showBreakdown && (
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {DISPLAY_ORDER.map((cls) => {
                  const meta = CLASS_META[cls];
                  const w = summary.whiteCounts[cls] || 0;
                  const b = summary.blackCounts[cls] || 0;
                  if (
                    w === 0 &&
                    b === 0 &&
                    !['best', 'inaccuracy', 'mistake', 'blunder'].includes(cls)
                  ) {
                    return null;
                  }
                  return (
                    <div
                      key={cls}
                      className={`${meta.bg} rounded-md px-2 py-1 flex items-center justify-between`}
                    >
                      <span className={`${meta.color} font-semibold flex items-center gap-1`}>
                        <span className="w-4 text-center font-extrabold">{meta.badge}</span>
                        {meta.label}
                      </span>
                      <span className="text-slate-200 font-mono">
                        {w} / {b}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <EvalGraph moves={summary.moves} currentPly={currentPly} onSelectPly={onSelectPly} />
          </div>
        )}
      </div>

      {/* PGN / FEN Tools */}
      <div className="bg-slate-900/80 border border-white/10 rounded-xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setShowImport((v) => !v)}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import PGN / FEN
          </button>
          <button
            onClick={handleCopyPgn}
            className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Copied!
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Copy PGN
              </>
            )}
          </button>
        </div>

        {showImport && (
          <div className="flex flex-col gap-2 pt-1">
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste PGN or FEN here..."
              rows={3}
              className="w-full rounded-lg bg-slate-950 border border-white/15 p-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-sky-500"
            />
            {importError && <span className="text-xs text-red-400">{importError}</span>}
            <button
              onClick={handleImport}
              className="py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
            >
              Load Position / Game
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
