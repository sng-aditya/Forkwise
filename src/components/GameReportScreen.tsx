import React from 'react';
import { Award, BookOpen, Download, LineChart, RotateCcw, Sparkles } from 'lucide-react';
import type { GameAnalysisSummary, MoveClassification, MoveRecord } from '../types/chess';
import { exportAnnotatedPgn } from '../utils/pgnTools';
import { CLASS_META } from './GameReviewPanel';

interface GameReportScreenProps {
  summary: GameAnalysisSummary | null;
  moves: MoveRecord[];
  gameMeta: {
    white: string;
    black: string;
    event: string;
    date: string;
    result: string;
  };
  onJumpToPly: (ply: number) => void;
  onReanalyze: () => void;
  onGoAnalyse: () => void;
}

const ALL_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const GameReportScreen: React.FC<GameReportScreenProps> = ({
  summary,
  moves,
  gameMeta,
  onJumpToPly,
  onReanalyze,
  onGoAnalyse,
}) => {
  if (!summary) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-12 text-center">
        <div className="fw-empty-state bg-slate-900/80 border border-white/10 rounded-2xl p-8 flex flex-col items-center gap-3">
          <Sparkles className="w-8 h-8 text-amber-400" />
          <h2 className="text-lg font-bold text-white">No Game Report Available Yet</h2>
          <p className="text-xs text-slate-400 max-w-md">
            Import a PGN or play a game and run Full Game Analysis to generate accuracy, phase
            performance, and move classification reports.
          </p>
          <button className="fw-primary" onClick={onGoAnalyse}>Analyse a game</button>
        </div>
      </div>
    );
  }

  const criticalMoves = summary.moves.filter((m) =>
    ['brilliant', 'great', 'miss', 'blunder', 'mistake'].includes(m.moveClassification)
  );

  const handleDownloadAnnotated = () => {
    const pgn = exportAnnotatedPgn({
      ...gameMeta,
      eco: summary.ecoCode,
      openingName: summary.openingName,
      moves,
      analyzedMoves: summary.moves,
    });
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${gameMeta.white}-vs-${gameMeta.black}-annotated.pgn`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPhaseRow = (
    label: string,
    phase: { whiteAcc: number | null; blackAcc: number | null; moveCount: number }
  ) => (
    <div className="bg-slate-950/70 border border-white/10 rounded-xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-white">{label}</span>
        <span className="text-slate-400">{phase.moveCount} plies</span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-slate-400">White</span>
            <span className="font-mono font-bold text-emerald-400">
              {phase.whiteAcc !== null ? `${phase.whiteAcc}%` : '—'}
            </span>
          </div>
          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-400"
              style={{ width: `${phase.whiteAcc ?? 0}%` }}
            />
          </div>
        </div>
        <div>
          <div className="flex justify-between mb-1">
            <span className="text-slate-400">Black</span>
            <span className="font-mono font-bold text-sky-400">
              {phase.blackAcc !== null ? `${phase.blackAcc}%` : '—'}
            </span>
          </div>
          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-400"
              style={{ width: `${phase.blackAcc ?? 0}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-[1100px] mx-auto px-4 py-6 flex flex-col gap-5">
      {/* Header */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-amber-300 font-semibold flex items-center gap-1.5 mb-1">
            <BookOpen className="w-3.5 h-3.5" />
            {summary.ecoCode} • {summary.openingName}
          </div>
          <h2 className="text-xl font-bold text-white">
            {gameMeta.white} vs {gameMeta.black} ({gameMeta.result})
          </h2>
          <p className="text-xs text-slate-400">
            Engine: {summary.engineConfig.engineVersion} • Depth {summary.engineConfig.depth} •{' '}
            {moves.length} total plies
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={onReanalyze}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Re-Analyze
          </button>
          <button
            onClick={handleDownloadAnnotated}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Annotated PGN
          </button>
        </div>
      </div>

      {/* Accuracy & Elo Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">White ({gameMeta.white})</div>
            <div className="text-3xl font-extrabold text-emerald-400 mt-1">
              {summary.whiteAccuracy.toFixed(1)}%
            </div>
            <div className="text-xs text-slate-400 mt-1">ACPL: {summary.whiteAcpl} cp</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-amber-300 font-semibold flex items-center gap-1 justify-end">
              <Award className="w-4 h-4" />
              Est. Performance
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {summary.whiteEstimatedElo} Elo
            </div>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-400">Black ({gameMeta.black})</div>
            <div className="text-3xl font-extrabold text-sky-400 mt-1">
              {summary.blackAccuracy.toFixed(1)}%
            </div>
            <div className="text-xs text-slate-400 mt-1">ACPL: {summary.blackAcpl} cp</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-amber-300 font-semibold flex items-center gap-1 justify-end">
              <Award className="w-4 h-4" />
              Est. Performance
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {summary.blackEstimatedElo} Elo
            </div>
          </div>
        </div>
      </div>

      {/* Phase Performance & Classifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <h3 className="text-sm font-bold text-white">Phase Performance</h3>
          {renderPhaseRow('Opening', summary.phasePerformance.opening)}
          {renderPhaseRow('Middlegame', summary.phasePerformance.middlegame)}
          {renderPhaseRow('Endgame', summary.phasePerformance.endgame)}
        </div>

        <div className="lg:col-span-7 bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <h3 className="text-sm font-bold text-white">Move Classification Breakdown</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_CLASSES.map((cls) => {
              const meta = CLASS_META[cls];
              return (
                <div
                  key={cls}
                  className={`${meta.bg} border border-white/5 rounded-xl p-2.5 flex items-center justify-between text-xs`}
                >
                  <span className={`${meta.color} font-semibold flex items-center gap-1.5`}>
                    <span className="font-extrabold">{meta.badge}</span>
                    {meta.label}
                  </span>
                  <span className="font-mono text-white font-bold">
                    {summary.whiteCounts[cls]} / {summary.blackCounts[cls]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Key Critical Moments */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <LineChart className="w-4 h-4 text-sky-400" />
          Key Critical Moments ({criticalMoves.length})
        </h3>
        {criticalMoves.length === 0 ? (
          <p className="text-xs text-slate-400">
            No major blunders, misses, or sacrifices detected — a very clean game!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {criticalMoves.map((m) => {
              const meta = CLASS_META[m.moveClassification];
              return (
                <button
                  key={m.plyNumber}
                  onClick={() => onJumpToPly(m.plyNumber)}
                  className="text-left bg-slate-950/75 hover:bg-slate-800/80 border border-white/10 rounded-xl p-3 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-white">
                      {m.moveNumber}.{m.playerColor === 'b' ? '..' : ''} {m.sanNotation}
                    </span>
                    <span className={`text-xs font-bold ${meta.color}`}>
                      {meta.badge} {meta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300">{m.tacticalReason}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
