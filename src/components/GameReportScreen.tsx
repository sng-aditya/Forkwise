import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Download, LineChart, RotateCcw, Sparkles } from 'lucide-react';
import type {
  AnalyzedMove,
  GameAnalysisSummary,
  MoveClassification,
  MoveRecord,
} from '../types/chess';
import { exportAnnotatedPgn } from '../utils/pgnTools';
import { EvalGraph } from './EvalGraph';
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

type MomentFilter = 'all' | 'blunder' | 'mistake' | 'inaccuracy';

const PURE_DWC_CLASSES: MoveClassification[] = ['inaccuracy', 'mistake', 'blunder'];

function formatEvalShort(cp: number, mate: number | null): string {
  if (mate !== null) {
    if (mate === 0) return '#';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function getMoveSummaryLine(m: AnalyzedMove): string {
  const before = formatEvalShort(m.evaluationBefore, m.mateBefore);
  const after = formatEvalShort(m.evaluationAfter, m.mateAfter);
  const wcLossPct = Math.round(m.expectedPointsLoss * 100);
  return `${before} → ${after} · -${wcLossPct}% WC`;
}

export const GameReportScreen: React.FC<GameReportScreenProps> = ({
  summary,
  moves,
  gameMeta,
  onJumpToPly,
  onReanalyze,
  onGoAnalyse,
}) => {
  const [filter, setFilter] = useState<MomentFilter>('all');
  const [sortBySwing, setSortBySwing] = useState(true);
  const [previewPly, setPreviewPly] = useState(0);

  const criticalMoves = useMemo(() => {
    if (!summary) return [];
    const base = summary.moves.filter((m) => PURE_DWC_CLASSES.includes(m.moveClassification));
    const filtered = filter === 'all' ? base : base.filter((m) => m.moveClassification === filter);
    if (sortBySwing) {
      return [...filtered].sort((a, b) => b.expectedPointsLoss - a.expectedPointsLoss);
    }
    return filtered;
  }, [summary, filter, sortBySwing]);

  const totalFlagged = useMemo(() => {
    if (!summary) return 0;
    return summary.moves.filter((m) => PURE_DWC_CLASSES.includes(m.moveClassification)).length;
  }, [summary]);

  if (!summary) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-12 text-center">
        <div
          className="fw-empty-state rounded-2xl p-8 flex flex-col items-center gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <Sparkles className="w-8 h-8" style={{ color: 'var(--accent)' }} />
          <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
            No Game Report Available Yet
          </h2>
          <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--muted)' }}>
            Import a PGN or play a game and run Full Game Analysis to generate accuracy, ACPL,
            phase breakdown, and key turning points.
          </p>
          <button type="button" className="fw-primary mt-1" onClick={onGoAnalyse}>
            Analyse a game
          </button>
        </div>
      </div>
    );
  }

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
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderPhaseRow = (
    label: string,
    phase: { whiteAcc: number | null; blackAcc: number | null; moveCount: number }
  ) => (
    <div
      key={label}
      className="rounded-xl p-3 flex flex-col gap-2"
      style={{
        backgroundColor: 'var(--surface-inset)',
        border: '1px solid var(--line)',
      }}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold" style={{ color: 'var(--text)' }}>
          {label}
        </span>
        <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
          {phase.moveCount} plies
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <div className="flex justify-between mb-1">
            <span style={{ color: 'var(--muted)' }}>White</span>
            <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
              {phase.whiteAcc !== null ? `${phase.whiteAcc.toFixed(1)}%` : '—'}
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--surface-raised)' }}
          >
            <div
              className="h-full transition-all"
              style={{ width: `${phase.whiteAcc ?? 0}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
        </div>
        <div>
          <div className="flex justify-between mb-1">
            <span style={{ color: 'var(--muted)' }}>Black</span>
            <span className="font-mono font-bold tabular-nums" style={{ color: 'var(--text)' }}>
              {phase.blackAcc !== null ? `${phase.blackAcc.toFixed(1)}%` : '—'}
            </span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--surface-raised)' }}
          >
            <div
              className="h-full transition-all"
              style={{ width: `${phase.blackAcc ?? 0}%`, backgroundColor: 'var(--subtle)' }}
            />
          </div>
        </div>
      </div>
    </div>
  );

  const phases = [
    { label: 'Opening', data: summary.phasePerformance.opening },
    { label: 'Middlegame', data: summary.phasePerformance.middlegame },
    { label: 'Endgame', data: summary.phasePerformance.endgame },
  ];

  return (
    <div className="max-w-[1100px] mx-auto px-4 py-6 flex flex-col gap-5">
      {/* Header */}
      <div
        className="rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
        }}
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold flex items-center gap-1.5 mb-1.5">
            <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span
              className="font-mono px-1.5 py-0.5 rounded text-[11px]"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              {summary.ecoCode}
            </span>
            <span style={{ color: 'var(--muted)' }}>{summary.openingName}</span>
          </div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
            {gameMeta.white} vs {gameMeta.black}{' '}
            <span className="font-mono font-semibold" style={{ color: 'var(--muted)' }}>
              ({gameMeta.result})
            </span>
          </h2>
          <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--subtle)' }}>
            {summary.engineConfig.engineVersion} · Depth {summary.engineConfig.depth} ·{' '}
            {moves.length} total plies
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onReanalyze}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            style={{
              backgroundColor: 'var(--surface-raised)',
              color: 'var(--text)',
              border: '1px solid var(--line)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Re-Analyze
          </button>
          <button
            type="button"
            onClick={handleDownloadAnnotated}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--on-accent)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Export Annotated PGN
          </button>
        </div>
      </div>

      {/* Lichess-style Side-by-Side Accuracy & ACPL Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          className="rounded-2xl p-5 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium flex items-center gap-2" style={{ color: 'var(--muted)' }}>
                <span className="w-3 h-3 rounded-full bg-white inline-block border border-slate-400 shrink-0" />
                <span className="truncate">White · {gameMeta.white}</span>
              </div>
              <div
                className="text-3xl font-extrabold font-mono tabular-nums mt-1"
                style={{ color: 'var(--accent)' }}
              >
                {summary.whiteAccuracy.toFixed(1)}%
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                ACPL
              </div>
              <div
                className="text-xl font-mono font-bold tabular-nums mt-1"
                style={{ color: 'var(--text)' }}
              >
                {summary.whiteAcpl} <span className="text-xs font-normal" style={{ color: 'var(--subtle)' }}>cp</span>
              </div>
            </div>
          </div>
          <div
            className="h-2 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--surface-raised)' }}
          >
            <div
              className="h-full"
              style={{ width: `${Math.max(0, Math.min(100, summary.whiteAccuracy))}%`, backgroundColor: 'var(--accent)' }}
            />
          </div>
        </div>

        <div
          className="rounded-2xl p-5 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium flex items-center gap-2" style={{ color: 'var(--muted)' }}>
                <span className="w-3 h-3 rounded-full bg-slate-800 inline-block border border-slate-500 shrink-0" />
                <span className="truncate">Black · {gameMeta.black}</span>
              </div>
              <div
                className="text-3xl font-extrabold font-mono tabular-nums mt-1"
                style={{ color: 'var(--text)' }}
              >
                {summary.blackAccuracy.toFixed(1)}%
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                ACPL
              </div>
              <div
                className="text-xl font-mono font-bold tabular-nums mt-1"
                style={{ color: 'var(--text)' }}
              >
                {summary.blackAcpl} <span className="text-xs font-normal" style={{ color: 'var(--subtle)' }}>cp</span>
              </div>
            </div>
          </div>
          <div
            className="h-2 rounded-full overflow-hidden"
            style={{ backgroundColor: 'var(--surface-raised)' }}
          >
            <div
              className="h-full"
              style={{ width: `${Math.max(0, Math.min(100, summary.blackAccuracy))}%`, backgroundColor: 'var(--subtle)' }}
            />
          </div>
        </div>
      </div>

      {/* Interactive Evaluation Graph */}
      <EvalGraph
        moves={summary.moves}
        currentPly={previewPly}
        onSelectPly={(ply) => {
          setPreviewPly(ply);
          onJumpToPly(ply);
        }}
        height={132}
      />

      {/* Phase Performance & Pure ΔWC Classification Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          className="lg:col-span-5 rounded-2xl p-4 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <h3 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
            Phase Breakdown
          </h3>
          {phases.some((p) => p.data.moveCount > 0) ? (
            phases.map((p) => renderPhaseRow(p.label, p.data))
          ) : (
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              Not enough moves to compute phase breakdown.
            </p>
          )}
        </div>

        <div
          className="lg:col-span-7 rounded-2xl p-4 flex flex-col gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
              Move Quality (Pure ΔWC)
            </h3>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
              Objective winning-chances drop thresholds: Inaccuracy ≥10%, Mistake ≥20%, Blunder ≥30%.
            </p>
          </div>
          <div
            className="rounded-xl overflow-hidden"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--line)',
            }}
          >
            <div
              className="grid grid-cols-[1fr_1.4fr_1fr] items-center px-4 py-2 text-[11px] font-semibold uppercase tracking-wider"
              style={{
                color: 'var(--subtle)',
                borderBottom: '1px solid var(--line)',
              }}
            >
              <span>White</span>
              <span className="text-center">Classification</span>
              <span className="text-right">Black</span>
            </div>
            {PURE_DWC_CLASSES.map((cls, idx) => {
              const meta = CLASS_META[cls];
              const wCount = summary.whiteCounts[cls] || 0;
              const bCount = summary.blackCounts[cls] || 0;
              return (
                <div
                  key={cls}
                  className="grid grid-cols-[1fr_1.4fr_1fr] items-center px-4 py-3 text-sm"
                  style={idx < PURE_DWC_CLASSES.length - 1 ? { borderBottom: '1px solid var(--line)' } : undefined}
                >
                  <span
                    className="font-mono font-bold tabular-nums"
                    style={{ color: wCount > 0 ? meta.hex : 'var(--muted)' }}
                  >
                    {wCount}
                  </span>
                  <span className="flex items-center justify-center gap-2 font-semibold text-xs" style={{ color: 'var(--text)' }}>
                    <span
                      className="font-mono font-extrabold px-2 py-0.5 rounded"
                      style={{ color: meta.hex, backgroundColor: `${meta.hex}20` }}
                    >
                      {meta.badge}
                    </span>
                    {meta.label}s
                  </span>
                  <span
                    className="text-right font-mono font-bold tabular-nums"
                    style={{ color: bCount > 0 ? meta.hex : 'var(--muted)' }}
                  >
                    {bCount}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Key Moments / Learn from Mistakes Jump List */}
      <div
        className="rounded-2xl p-4 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}>
            <LineChart className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            Key Moments &amp; Mistakes ({totalFlagged})
          </h3>

          {totalFlagged > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'blunder', label: '??' },
                  { id: 'mistake', label: '?' },
                  { id: 'inaccuracy', label: '?!' },
                ] as const
              ).map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    aria-pressed={active}
                    className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--surface-raised)',
                      color: active ? 'var(--on-accent)' : 'var(--text)',
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`,
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setSortBySwing((v) => !v)}
                className="px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--surface-inset)',
                  color: 'var(--muted)',
                  border: '1px solid var(--line)',
                }}
              >
                {sortBySwing ? 'Sort: Biggest swing' : 'Sort: Move order'}
              </button>
            </div>
          )}
        </div>

        {criticalMoves.length === 0 ? (
          <p className="text-xs py-2" style={{ color: 'var(--muted)' }}>
            {totalFlagged === 0
              ? 'No inaccuracies, mistakes, or blunders detected in this game.'
              : 'No moves match the selected filter.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {criticalMoves.map((m) => {
              const meta = CLASS_META[m.moveClassification];
              return (
                <button
                  key={m.plyNumber}
                  type="button"
                  onClick={() => onJumpToPly(m.plyNumber)}
                  className="text-left rounded-xl p-3 flex items-center justify-between gap-3 transition cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-mono font-extrabold text-[11px] px-1.5 py-0.5 rounded shrink-0"
                        style={{ color: meta.hex, backgroundColor: `${meta.hex}20` }}
                      >
                        {meta.badge}
                      </span>
                      <span className="text-xs font-bold truncate" style={{ color: 'var(--text)' }}>
                        {m.moveNumber}.{m.playerColor === 'b' ? '..' : ''} {m.sanNotation}
                      </span>
                      <span className="text-[11px] font-medium shrink-0" style={{ color: meta.hex }}>
                        {meta.label}
                      </span>
                    </div>
                    <div
                      className="text-[11px] font-mono tabular-nums mt-1 flex items-center gap-2 flex-wrap"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span>{getMoveSummaryLine(m)}</span>
                      <span>
                        · Best: <strong style={{ color: 'var(--accent)' }}>{m.bestMoveSan}</strong>
                      </span>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" style={{ color: 'var(--subtle)' }} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
