import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Volume2,
  VolumeX,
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
import { extractCoachFacts } from '../utils/coachFacts';
import { buildCoachCommentary, buildCoachSummary } from '../utils/coachCommentary';
import { createCoachVoice } from '../utils/coachVoice';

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
  brilliant: { label: 'Brilliant', color: 'text-[var(--cls-best-fg)]', bg: 'bg-[var(--cls-best-soft)]', badge: '!!', hex: 'var(--cls-best-fg)' },
  great: { label: 'Great', color: 'text-[var(--cls-inaccuracy-fg)]', bg: 'bg-[var(--cls-inaccuracy-soft)]', badge: '!', hex: 'var(--cls-inaccuracy-fg)' },
  best: { label: 'Best', color: 'text-[var(--cls-best-fg)]', bg: 'bg-[var(--cls-best-soft)]', badge: '★', hex: 'var(--cls-best-fg)' },
  excellent: { label: 'Excellent', color: 'text-[var(--cls-best-fg)]', bg: 'bg-[var(--cls-best-soft)]', badge: '✓', hex: 'var(--cls-best-fg)' },
  good: { label: 'Good', color: 'text-[var(--cls-best-fg)]', bg: 'bg-[var(--cls-best-soft)]', badge: '○', hex: 'var(--cls-best-fg)' },
  book: { label: 'Book', color: 'text-[var(--cls-book-fg)]', bg: 'bg-[var(--cls-book-soft)]', badge: '📖', hex: 'var(--cls-book-fg)' },
  inaccuracy: { label: 'Inaccuracy', color: 'text-[var(--cls-inaccuracy-fg)]', bg: 'bg-[var(--cls-inaccuracy-soft)]', badge: '?!', hex: 'var(--cls-inaccuracy-fg)' },
  mistake: { label: 'Mistake', color: 'text-[var(--cls-mistake-fg)]', bg: 'bg-[var(--cls-mistake-soft)]', badge: '?', hex: 'var(--cls-mistake-fg)' },
  miss: { label: 'Miss', color: 'text-[var(--cls-blunder-fg)]', bg: 'bg-[var(--cls-blunder-soft)]', badge: '✕', hex: 'var(--cls-blunder-fg)' },
  blunder: { label: 'Blunder', color: 'text-[var(--cls-blunder-fg)]', bg: 'bg-[var(--cls-blunder-soft)]', badge: '??', hex: 'var(--cls-blunder-fg)' },
};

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
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(true);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.0);
  const coachVoiceRef = useRef<ReturnType<typeof createCoachVoice> | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    coachVoiceRef.current = createCoachVoice({ muted: true, speed: 1.0 });
    return () => {
      coachVoiceRef.current?.stop();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const activeAnalyzedMove: AnalyzedMove | undefined =
    summary && currentPly > 0 ? summary.moves[currentPly - 1] : undefined;

  const keyMoments = useMemo(() => {
    if (!summary) return [];
    return summary.moves
      .filter((m) => PURE_DWC_CLASSES.includes(m.moveClassification))
      .sort((a, b) => b.expectedPointsLoss - a.expectedPointsLoss)
      .slice(0, 6);
  }, [summary]);

  const sageCommentary = useMemo(() => {
    if (!summary || !activeAnalyzedMove) return null;
    const facts = extractCoachFacts({
      fenBefore: activeAnalyzedMove.fenBefore,
      fenAfter: activeAnalyzedMove.fenAfter,
      moveUci: activeAnalyzedMove.uciNotation,
      moveSan: activeAnalyzedMove.sanNotation,
      engineLineUci: activeAnalyzedMove.principalVariation,
      mateBefore: activeAnalyzedMove.mateBefore,
      mateAfter: activeAnalyzedMove.mateAfter,
      isBook: activeAnalyzedMove.moveClassification === 'book',
    });
    const isTurningPoint = keyMoments[0]?.plyNumber === activeAnalyzedMove.plyNumber;
    return buildCoachCommentary({
      ply: activeAnalyzedMove.plyNumber,
      moveSan: activeAnalyzedMove.sanNotation,
      moveUci: activeAnalyzedMove.uciNotation,
      classification: activeAnalyzedMove.moveClassification,
      facts,
      bestMoveSan: activeAnalyzedMove.bestMoveSan,
      bestMoveUci: activeAnalyzedMove.bestMoveUci,
      engineLine: activeAnalyzedMove.principalVariation,
      isTurningPoint,
    }).item;
  }, [summary, activeAnalyzedMove, keyMoments]);

  const sageSummary = useMemo(() => {
    if (!summary) return null;
    const turning = keyMoments[0];
    return buildCoachSummary({
      opening: summary.openingName ? { name: summary.openingName } : null,
      counts: {
        blunders: (summary.whiteCounts.blunder || 0) + (summary.blackCounts.blunder || 0),
        mistakes: (summary.whiteCounts.mistake || 0) + (summary.blackCounts.mistake || 0),
        inaccuracies: (summary.whiteCounts.inaccuracy || 0) + (summary.blackCounts.inaccuracy || 0),
        best: (summary.whiteCounts.best || 0) + (summary.blackCounts.best || 0),
      },
      accuracy:
        summary.whiteAccuracy !== undefined
          ? Math.round((summary.whiteAccuracy + summary.blackAccuracy) / 2)
          : 'incomplete',
      biggestTurningPoint: turning
        ? {
            ply: turning.plyNumber,
            moveSan: turning.sanNotation,
            side: turning.playerColor === 'w' ? 'white' : 'black',
            swingWc: turning.expectedPointsLoss,
            bestMoveSan: turning.bestMoveSan,
          }
        : null,
    });
  }, [summary, keyMoments]);

  const handleSpeakSage = () => {
    const text = sageCommentary?.text || (sageSummary ? `${sageSummary.intro} ${sageSummary.body}` : '');
    if (!text) return;
    const voice = coachVoiceRef.current;
    if (!voice || !voice.isSupported()) return;
    voice.activate();
    if (voiceMuted) {
      setVoiceMuted(false);
      voice.setMuted(false);
    }
    voice.setSpeed(voiceSpeed);
    voice.speak(text, { userInitiated: true });
  };

  const handleToggleVoiceMute = () => {
    const next = !voiceMuted;
    setVoiceMuted(next);
    const voice = coachVoiceRef.current;
    if (voice) {
      voice.setMuted(next);
      if (next) voice.stop();
    }
  };

  const handleCycleVoiceSpeed = () => {
    const speeds = [1.0, 1.25, 1.5];
    const next = speeds[(speeds.indexOf(voiceSpeed) + 1) % speeds.length];
    setVoiceSpeed(next);
    coachVoiceRef.current?.setSpeed(next);
  };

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
    if (!navigator.clipboard?.writeText) {
      setCopyError(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopyError(false), 2200);
      return;
    }
    navigator.clipboard
      .writeText(pgn || fen)
      .then(() => {
        setCopyError(false);
        setCopied(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {
        setCopyError(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopyError(false), 2200);
      });
  };

  const handleSave = () => {
    onSaveGame();
    setSavedNotice(true);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Main Review Card */}
      <div
        className="rounded-xl p-3 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
              Game Review
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {totalPlies > 0 && (
              <button
                type="button"
                onClick={handleSave}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text)',
                  border: '1px solid var(--line)',
                }}
                title="Save game to Library"
              >
                <Save className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                {savedNotice ? 'Saved!' : 'Save'}
              </button>
            )}
            {totalPlies > 0 && !isAnalyzingGame && summary && (
              <button
                type="button"
                onClick={onRunFullReview}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--on-accent)',
                }}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                Re-run Review
              </button>
            )}
          </div>
        </div>

        {/* Ready-to-Review Primary CTA when a PGN is loaded but not reviewed yet */}
        {totalPlies > 0 && !summary && !isAnalyzingGame && (
          <div
            className="rounded-lg p-3.5 flex flex-col items-center text-center gap-2.5"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--accent)',
            }}
          >
            <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--muted)' }}>
              <strong style={{ color: 'var(--text)' }}>{totalPlies} plies loaded.</strong> Run
              move-by-move Stockfish review for accuracy, blunder/mistake badges, and Sage&apos;s
              explanations.
            </p>
            <button
              type="button"
              onClick={onRunFullReview}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Activity className="w-4 h-4" aria-hidden="true" />
              Run Game Review
            </button>
          </div>
        )}

        {/* Empty State */}
        {totalPlies === 0 && (
          <div
            className="rounded-lg p-3 text-center flex flex-col items-center gap-2"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--line)',
            }}
          >
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              Play a game or import a PGN/FEN to run move-by-move Stockfish review (depth{' '}
              <span className="tabular-nums font-medium">{engineConfig.depth}</span>) with
              Lichess-compatible accuracy and ACPL.
            </p>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Import PGN / FEN
            </button>
          </div>
        )}

        {/* Analysis Progress */}
        {isAnalyzingGame && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--accent)' }}>
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Evaluating at depth <span className="tabular-nums">{engineConfig.depth}</span>...
              </span>
              <span className="font-mono tabular-nums">
                {analysisProgress.done} / {analysisProgress.total}
              </span>
            </div>
            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--surface-raised)' }}
            >
              <div
                className="h-full transition-all duration-200"
                style={{
                  backgroundColor: 'var(--accent)',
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

        {/* Completed Review Summary */}
        {summary && !isAnalyzingGame && (
          <div className="flex flex-col gap-2.5">
            {/* Opening + Full Report Button */}
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-1.5 text-[11px] rounded-lg px-2.5 py-1.5 min-w-0 flex-1"
                style={{
                  backgroundColor: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--muted)',
                }}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span className="font-mono font-bold shrink-0" style={{ color: 'var(--accent)' }}>
                  {summary.ecoCode}
                </span>
                <span className="truncate font-medium" style={{ color: 'var(--text)' }}>
                  {summary.openingName}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenReport}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--line)',
                }}
              >
                <FileBarChart className="w-3.5 h-3.5" />
                Full Report
              </button>
            </div>

            {/* Side-by-side Accuracy & ACPL Cards */}
            <div className="grid grid-cols-2 gap-2">
              <div
                className="rounded-lg p-2.5"
                style={{
                  backgroundColor: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text)' }}>
                    <span className="w-2.5 h-2.5 rounded-full bg-white inline-block border border-slate-400" />
                    White
                  </span>
                  <span className="text-sm font-bold font-mono tabular-nums" style={{ color: 'var(--accent)' }}>
                    {summary.whiteAccuracy.toFixed(1)}%
                  </span>
                </div>
                <div className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                  ACPL: <span className="font-mono font-semibold">{summary.whiteAcpl}</span> cp
                </div>
              </div>

              <div
                className="rounded-lg p-2.5"
                style={{
                  backgroundColor: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text)' }}>
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-800 inline-block border border-slate-500" />
                    Black
                  </span>
                  <span className="text-sm font-bold font-mono tabular-nums" style={{ color: 'var(--text)' }}>
                    {summary.blackAccuracy.toFixed(1)}%
                  </span>
                </div>
                <div className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                  ACPL: <span className="font-mono font-semibold">{summary.blackAcpl}</span> cp
                </div>
              </div>
            </div>

            {/* Pure ΔWC Classification Counts Table */}
            <div
              className="rounded-lg overflow-hidden"
              style={{
                backgroundColor: 'var(--surface-inset)',
                border: '1px solid var(--line)',
              }}
            >
              <div
                className="grid grid-cols-[1fr_auto_1fr] items-center px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  color: 'var(--subtle)',
                  borderBottom: '1px solid var(--line)',
                }}
              >
                <span>White</span>
                <span>ΔWC Move Quality</span>
                <span className="text-right">Black</span>
              </div>
              {PURE_DWC_CLASSES.map((cls, idx) => {
                const meta = CLASS_META[cls];
                const wCount = summary.whiteCounts[cls] || 0;
                const bCount = summary.blackCounts[cls] || 0;
                return (
                  <div
                    key={cls}
                    className="grid grid-cols-[1fr_auto_1fr] items-center px-3 py-1.5 text-xs"
                    style={idx < PURE_DWC_CLASSES.length - 1 ? { borderBottom: '1px solid var(--line)' } : undefined}
                  >
                    <span className="font-mono font-bold tabular-nums" style={{ color: wCount > 0 ? meta.hex : 'var(--muted)' }}>
                      {wCount}
                    </span>
                    <span className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--text)' }}>
                      <span
                        className={`font-mono font-extrabold text-[11px] px-1.5 py-0.5 rounded ${meta.bg}`}
                        style={{ color: meta.hex }}
                      >
                        {meta.badge}
                      </span>
                      {meta.label}
                    </span>
                    <span className="text-right font-mono font-bold tabular-nums" style={{ color: bCount > 0 ? meta.hex : 'var(--muted)' }}>
                      {bCount}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Sage Coach Card (Minimal Knight Mentor + Deterministic Verified Commentary) */}
            {(sageCommentary || sageSummary) && (
              <div
                className="rounded-xl p-3 flex flex-col gap-2"
                style={{
                  backgroundColor: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent)',
                      }}
                    >
                      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
                        <path d="M19 22H5v-2h14v2M17 18H7l1-3c-1.5-.8-2.8-2-3.5-3.6-.3-.7-.1-1.6.5-2.1L9 6l.5-2.5c.1-.5.6-.8 1.1-.6l1.7.7C13.6 3.2 15 3.6 16 4.7c1.6 1.7 2 4.3 1.4 7.3L17 18z" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold" style={{ color: 'var(--text)' }}>
                          Sage
                        </span>
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                          style={{ backgroundColor: 'var(--surface-raised)', color: 'var(--muted)' }}
                        >
                          {activeAnalyzedMove
                            ? `${activeAnalyzedMove.moveNumber}.${activeAnalyzedMove.playerColor === 'b' ? '..' : ''} ${activeAnalyzedMove.sanNotation}`
                            : 'Summary'}
                        </span>
                      </div>
                      {sageCommentary && (
                        <div className="text-[11px] truncate" style={{ color: 'var(--accent)' }}>
                          {sageCommentary.caption}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleCycleVoiceSpeed}
                      title="Voice speed"
                      aria-label={`Voice speed ${voiceSpeed}x`}
                      className="px-1.5 py-1 rounded-md text-[10px] font-mono font-semibold cursor-pointer tabular-nums"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        border: '1px solid var(--line)',
                        color: 'var(--muted)',
                      }}
                    >
                      {voiceSpeed}x
                    </button>
                    <button
                      type="button"
                      onClick={voiceMuted ? handleSpeakSage : handleToggleVoiceMute}
                      title={voiceMuted ? 'Read commentary aloud' : 'Mute voice'}
                      aria-label={voiceMuted ? 'Read commentary aloud' : 'Mute voice'}
                      className="w-7 h-7 rounded-md flex items-center justify-center cursor-pointer"
                      style={{
                        backgroundColor: voiceMuted ? 'var(--surface-raised)' : 'var(--accent-soft)',
                        border: `1px solid ${voiceMuted ? 'var(--line)' : 'var(--accent)'}`,
                        color: voiceMuted ? 'var(--muted)' : 'var(--accent)',
                      }}
                    >
                      {voiceMuted ? (
                        <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--text)' }}>
                  {sageCommentary
                    ? sageCommentary.text
                    : `${sageSummary?.intro ?? ''} ${sageSummary?.body ?? ''}`.trim()}
                </p>
              </div>
            )}

            {/* Active Flagged Move Strip */}
            {activeAnalyzedMove &&
              PURE_DWC_CLASSES.includes(activeAnalyzedMove.moveClassification) && (
                <div
                  className="rounded-lg p-2.5 text-xs flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold" style={{ color: 'var(--text)' }}>
                        {activeAnalyzedMove.moveNumber}.
                        {activeAnalyzedMove.playerColor === 'b' ? '..' : ''}{' '}
                        {activeAnalyzedMove.sanNotation}
                      </span>
                      <span
                        className="font-mono text-[11px] tabular-nums"
                        style={{ color: 'var(--muted)' }}
                      >
                        {formatEvalShort(activeAnalyzedMove.evaluationBefore, activeAnalyzedMove.mateBefore)}
                        {' → '}
                        {formatEvalShort(activeAnalyzedMove.evaluationAfter, activeAnalyzedMove.mateAfter)}
                      </span>
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                      Best:{' '}
                      <strong className="font-mono" style={{ color: 'var(--accent)' }}>
                        {activeAnalyzedMove.bestMoveSan}
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${CLASS_META[activeAnalyzedMove.moveClassification].bg}`}
                      style={{
                        color: CLASS_META[activeAnalyzedMove.moveClassification].hex,
                      }}
                    >
                      {CLASS_META[activeAnalyzedMove.moveClassification].badge}{' '}
                      {CLASS_META[activeAnalyzedMove.moveClassification].label}
                    </span>
                    {onRetryMistake && (
                      <button
                        type="button"
                        onClick={() =>
                          onRetryMistake(
                            `${activeAnalyzedMove.gameId}-ply-${activeAnalyzedMove.plyNumber}`
                          )
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--on-accent)',
                        }}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              )}

            {/* Evaluation Graph */}
            <EvalGraph moves={summary.moves} currentPly={currentPly} onSelectPly={onSelectPly} />

            {/* Key Moments / Learn from Mistakes Jump List */}
            {keyMoments.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider px-0.5"
                  style={{ color: 'var(--subtle)' }}
                >
                  Key Moments ({keyMoments.length})
                </div>
                <div className="flex flex-col gap-1">
                  {keyMoments.map((m) => {
                    const meta = CLASS_META[m.moveClassification];
                    const isSelected = currentPly === m.plyNumber;
                    return (
                      <button
                        key={m.plyNumber}
                        type="button"
                        onClick={() => onSelectPly(m.plyNumber)}
                        className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition"
                        style={{
                          backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-inset)',
                          border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--line)'}`,
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono font-extrabold text-[10px] w-5 text-center rounded py-0.5 shrink-0 ${meta.bg}`}
                            style={{ color: meta.hex }}
                          >
                            {meta.badge}
                          </span>
                          <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                            {m.moveNumber}.{m.playerColor === 'b' ? '..' : ''} {m.sanNotation}
                          </span>
                          <span className="text-[11px] truncate hidden sm:inline" style={{ color: 'var(--muted)' }}>
                            Best: <span className="font-mono">{m.bestMoveSan}</span>
                          </span>
                        </div>
                        <span
                          className="font-mono text-[11px] tabular-nums shrink-0"
                          style={{ color: 'var(--muted)' }}
                        >
                          {formatEvalShort(m.evaluationAfter, m.mateAfter)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* PGN / FEN Tools */}
      <div
        className="rounded-xl p-3 flex flex-col gap-2"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-raised)',
              color: 'var(--text)',
              border: '1px solid var(--line)',
            }}
          >
            <Upload className="w-3.5 h-3.5" />
            Import PGN / FEN
          </button>
          <button
            type="button"
            onClick={handleCopyPgn}
            className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-raised)',
              color: 'var(--text)',
              border: '1px solid var(--line)',
            }}
          >
            {copied ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                Copied!
              </>
            ) : copyError ? (
              <>
                <Download className="w-3.5 h-3.5" />
                Copy failed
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
              aria-label="Paste PGN or FEN"
              rows={3}
              className="w-full rounded-lg p-2 text-xs font-mono focus:outline-none"
              style={{
                backgroundColor: 'var(--surface-inset)',
                border: '1px solid var(--line)',
                color: 'var(--text)',
              }}
            />
            {importError && <span className="text-xs text-red-400">{importError}</span>}
            <button
              type="button"
              onClick={handleImport}
              className="py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              Load Position / Game
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
