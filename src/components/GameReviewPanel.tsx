import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Activity,
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  Download,
  Loader2,
  Save,
  SlidersHorizontal,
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
import {
  AnalysisSettingsModal,
  REVIEW_PRESETS,
  loadReviewSettings,
  saveReviewSettings,
  toReviewEngineConfig,
  type ReviewAnalysisSettings,
} from './AnalysisSettingsModal';
import { EvalGraph } from './EvalGraph';
import { extractCoachFacts } from '../utils/coachFacts';
import { buildCoachCommentary, buildCoachSummary } from '../utils/coachCommentary';
import { toSpokenChessText } from '../utils/chessSpeech';
import {
  DEFAULT_VOICE_SPEED,
  createCoachVoice,
  listAvailableVoices,
  pickVoicePair,
  type VoiceGender,
} from '../utils/coachVoice';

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
  playerPerspective?: 'w' | 'b' | 'neutral';
  result?: string;
  pgn: string;
  fen: string;
  onRunFullReview: (overrideConfig?: EngineConfig) => void;
  onSelectPly: (ply: number) => void;
  onImportPgnOrFen: (text: string) => boolean;
  onToggleEnginePaused: () => void;
  onSaveGame: () => void;
  onOpenReport: () => void;
  isVariation?: boolean;
  onReturnToMainline?: () => void;
  onFlipBoard?: () => void;
  onApplyEngineMove?: (uciMove: string) => void;
  onRetryMistake?: (puzzleId?: string) => void;
  onShowBestLine?: (bestMoveUci: string, fenBefore: string) => void;
  onClearBestLine?: () => void;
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
const NEGATIVE_MOVE_CLASSES: MoveClassification[] = [
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];
const MAX_BEST_LINE_PLIES = 6;

interface FormattedBestLineMove {
  numberPrefix: string;
  san: string;
}

function formatBestLineFromUci(
  fenBefore: string,
  principalVariation: string[] | undefined,
  fallbackBestMoveSan?: string,
  fallbackBestMoveUci?: string
): { text: string; moves: FormattedBestLineMove[] } | null {
  const pv = Array.isArray(principalVariation)
    ? principalVariation.slice(0, MAX_BEST_LINE_PLIES)
    : [];
  const candidates = pv.length > 0 ? pv : fallbackBestMoveUci ? [fallbackBestMoveUci] : [];

  if (candidates.length > 0 && fenBefore) {
    try {
      const chess = new Chess(fenBefore);
      const moves: FormattedBestLineMove[] = [];
      const parts: string[] = [];

      for (let i = 0; i < candidates.length; i += 1) {
        const uci = candidates[i]?.trim();
        if (!uci || uci.length < 4) break;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length > 4 ? uci[4].toLowerCase() : undefined;
        const isWhite = chess.turn() === 'w';
        const moveNumber = chess.moveNumber();
        const applied = chess.move({ from, to, promotion });
        if (!applied) break;

        const numberPrefix = isWhite
          ? `${moveNumber}.`
          : i === 0
            ? `${moveNumber}...`
            : '';
        parts.push(numberPrefix ? `${numberPrefix} ${applied.san}` : applied.san);
        moves.push({ numberPrefix, san: applied.san });
      }

      if (moves.length > 0) {
        return { text: parts.join(' '), moves };
      }
    } catch {
      // Fall back to precomputed bestMoveSan below when FEN or UCI is invalid.
    }
  }

  const trimmedFallback = fallbackBestMoveSan?.trim();
  if (trimmedFallback) {
    let numberPrefix = '';
    try {
      const chess = new Chess(fenBefore);
      numberPrefix = chess.turn() === 'w' ? `${chess.moveNumber()}.` : `${chess.moveNumber()}...`;
    } catch {
      numberPrefix = '';
    }
    return {
      text: numberPrefix ? `${numberPrefix} ${trimmedFallback}` : trimmedFallback,
      moves: [{ numberPrefix, san: trimmedFallback }],
    };
  }

  return null;
}

const REVIEW_BREAKDOWN_ORDER: MoveClassification[] = [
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

const SOLID_BADGE_STYLE: Record<
  MoveClassification,
  { bg: string; fg: string; ring: string }
> = {
  brilliant: { bg: 'var(--cls-best-bg)', fg: 'var(--cls-best-on)', ring: 'rgba(255,255,255,0.3)' },
  great: { bg: 'var(--cls-inaccuracy-bg)', fg: 'var(--cls-inaccuracy-on)', ring: 'rgba(255,255,255,0.3)' },
  best: { bg: 'var(--cls-best-bg)', fg: 'var(--cls-best-on)', ring: 'rgba(255,255,255,0.3)' },
  excellent: { bg: 'var(--cls-best-bg)', fg: 'var(--cls-best-on)', ring: 'rgba(255,255,255,0.28)' },
  good: { bg: 'var(--cls-best-bg)', fg: 'var(--cls-best-on)', ring: 'rgba(255,255,255,0.25)' },
  book: { bg: 'var(--cls-book-bg)', fg: 'var(--cls-book-on)', ring: 'rgba(255,255,255,0.28)' },
  inaccuracy: { bg: 'var(--cls-inaccuracy-bg)', fg: 'var(--cls-inaccuracy-on)', ring: 'rgba(255,255,255,0.3)' },
  mistake: { bg: 'var(--cls-mistake-bg)', fg: 'var(--cls-mistake-on)', ring: 'rgba(255,255,255,0.3)' },
  miss: { bg: 'var(--cls-blunder-bg)', fg: 'var(--cls-blunder-on)', ring: 'rgba(255,255,255,0.3)' },
  blunder: { bg: 'var(--cls-blunder-bg)', fg: 'var(--cls-blunder-on)', ring: 'rgba(255,255,255,0.32)' },
};

const ClassificationBadge: React.FC<{
  classification: MoveClassification;
  size?: 'sm' | 'md';
}> = ({ classification, size = 'md' }) => {
  const meta = CLASS_META[classification];
  const style = SOLID_BADGE_STYLE[classification];
  const dim = size === 'sm' ? 'w-5 h-5 text-[9px]' : 'w-6 h-6 text-[10px]';
  const iconDim = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  return (
    <span
      aria-hidden="true"
      className={`${dim} rounded-full inline-flex items-center justify-center shrink-0 font-black leading-none tracking-tighter select-none`}
      style={{
        backgroundColor: style.bg,
        color: style.fg,
        boxShadow: `0 1px 2px rgba(0,0,0,0.24), 0 0 0 1.5px ${style.ring}`,
      }}
    >
      {classification === 'book' ? (
        <svg
          viewBox="0 0 24 24"
          className={`${iconDim} fill-none stroke-current`}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      ) : (
        meta.badge
      )}
    </span>
  );
};

function isRedundantCaption(caption: string, body: string): boolean {
  const normalize = (value: string) =>
    value.trim().toLowerCase().replace(/[.…]+$/g, '');
  const c = normalize(caption);
  const b = normalize(body);
  if (!c) return true;
  return b === c || b.startsWith(c);
}

const VOICE_SPEED_OPTIONS = [DEFAULT_VOICE_SPEED, 1.1, 1.25, 1.5] as const;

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
  playerPerspective = 'neutral',
  result,
  pgn,
  fen,
  onRunFullReview,
  onSelectPly,
  onImportPgnOrFen,
  onSaveGame,
  isVariation = false,
  onReturnToMainline,
  onFlipBoard,
  onRetryMistake,
  onShowBestLine,
  onClearBestLine,
}) => {
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showAnalysisSettings, setShowAnalysisSettings] = useState(false);
  const [reviewSettings, setReviewSettings] = useState<ReviewAnalysisSettings>(() =>
    loadReviewSettings()
  );
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(DEFAULT_VOICE_SPEED);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>('female');
  const [showingBestLine, setShowingBestLine] = useState(false);
  const coachVoiceRef = useRef<ReturnType<typeof createCoachVoice> | null>(null);
  const voiceMutedRef = useRef(false);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const speakDebounceTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    voiceMutedRef.current = voiceMuted;
  }, [voiceMuted]);

  useEffect(() => {
    const voice = createCoachVoice({ muted: false, speed: DEFAULT_VOICE_SPEED });
    coachVoiceRef.current = voice;
    const refreshVoices = () => {
      setAvailableVoices(listAvailableVoices());
    };
    refreshVoices();
    const synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : null;
    if (synth?.addEventListener) {
      synth.addEventListener('voiceschanged', refreshVoices);
    }

    const handleFirstGesture = () => {
      if (!voiceMutedRef.current) {
        voice.activate();
      }
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, once: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      if (synth?.removeEventListener) {
        synth.removeEventListener('voiceschanged', refreshVoices);
      }
      if (speakDebounceTimerRef.current !== null) {
        window.clearTimeout(speakDebounceTimerRef.current);
        speakDebounceTimerRef.current = null;
      }
      voice.dispose();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setShowingBestLine(false);
  }, [currentPly]);

  const voicePair = useMemo(
    () => pickVoicePair(availableVoices),
    [availableVoices]
  );

  const breakdownRows = useMemo(() => {
    if (!summary) return [];
    return REVIEW_BREAKDOWN_ORDER.filter((cls) => {
      if (PURE_DWC_CLASSES.includes(cls)) return true;
      const total = (summary.whiteCounts[cls] || 0) + (summary.blackCounts[cls] || 0);
      return total > 0;
    });
  }, [summary]);

  const activeAnalyzedMove: AnalyzedMove | undefined =
    summary && currentPly > 0 ? summary.moves[currentPly - 1] : undefined;

  const bestLine = useMemo(() => {
    if (!activeAnalyzedMove) return null;
    if (!NEGATIVE_MOVE_CLASSES.includes(activeAnalyzedMove.moveClassification)) return null;
    return formatBestLineFromUci(
      activeAnalyzedMove.fenBefore,
      activeAnalyzedMove.principalVariation,
      activeAnalyzedMove.bestMoveSan,
      activeAnalyzedMove.bestMoveUci
    );
  }, [activeAnalyzedMove]);

  const keyMoments = useMemo(() => {
    if (!summary) return [];
    return summary.moves
      .filter((m) => NEGATIVE_MOVE_CLASSES.includes(m.moveClassification))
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
      playerPerspective,
      playerColor: activeAnalyzedMove.playerColor,
    }).item;
  }, [summary, activeAnalyzedMove, keyMoments, playerPerspective]);

  const sageSummary = useMemo(() => {
    if (!summary) return null;
    const turning = keyMoments[0];
    return buildCoachSummary({
      result: result ?? null,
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
      playerPerspective,
    });
  }, [summary, keyMoments, playerPerspective, result]);

  const clearSpeakTimer = () => {
    if (speakDebounceTimerRef.current !== null) {
      window.clearTimeout(speakDebounceTimerRef.current);
      speakDebounceTimerRef.current = null;
    }
  };

  useEffect(() => {
    const voice = coachVoiceRef.current;
    if (!voice || !voice.isSupported()) return;

    if (voiceMuted) {
      clearSpeakTimer();
      voice.stop();
      lastSpokenKeyRef.current = null;
      return;
    }

    const text = sageCommentary?.text?.trim() ?? '';
    if (!sageCommentary || !text) {
      if (!lastSpokenKeyRef.current?.startsWith('summary:')) {
        clearSpeakTimer();
        voice.stop();
      }
      return;
    }

    const key = `ply:${sageCommentary.ply}:${text}`;
    if (lastSpokenKeyRef.current === key) {
      return;
    }

    clearSpeakTimer();
    voice.setSpeed(voiceSpeed);
    voice.stop();
    speakDebounceTimerRef.current = window.setTimeout(() => {
      speakDebounceTimerRef.current = null;
      if (voice.speak(toSpokenChessText(text))) {
        lastSpokenKeyRef.current = key;
      }
    }, 180);

    return clearSpeakTimer;
  }, [sageCommentary?.ply, sageCommentary?.text, voiceMuted, voiceSpeed]);

  const handleSpeakSage = () => {
    const text = (
      sageCommentary?.text ||
      (sageSummary ? `${sageSummary.intro} ${sageSummary.body}` : '')
    ).trim();
    if (!text) return;
    const voice = coachVoiceRef.current;
    if (!voice || !voice.isSupported()) return;
    clearSpeakTimer();
    const key = sageCommentary
      ? `ply:${sageCommentary.ply}:${text}`
      : `summary:${text}`;
    voice.activate();
    voice.setMuted(false);
    voice.setSpeed(voiceSpeed);
    if (voice.speak(toSpokenChessText(text), { userInitiated: true })) {
      lastSpokenKeyRef.current = key;
    }
    if (voiceMuted) {
      setVoiceMuted(false);
    }
  };

  const handleToggleVoiceMute = () => {
    const next = !voiceMuted;
    setVoiceMuted(next);
    if (next) {
      clearSpeakTimer();
      lastSpokenKeyRef.current = null;
    }
    const voice = coachVoiceRef.current;
    if (voice) {
      if (!next) voice.activate();
      voice.setMuted(next);
      if (next) voice.stop();
    }
  };

  const handleCycleVoiceSpeed = () => {
    const idx = VOICE_SPEED_OPTIONS.findIndex((v) => Math.abs(v - voiceSpeed) < 0.01);
    const next = VOICE_SPEED_OPTIONS[(idx + 1) % VOICE_SPEED_OPTIONS.length];
    setVoiceSpeed(next);
    coachVoiceRef.current?.setSpeed(next);
  };

  const handleGenderChange = (gender: VoiceGender) => {
    setVoiceGender(gender);
    const voice = coachVoiceRef.current;
    if (!voice) return;
    voice.stop();
    voice.setGender(gender);
    if (!voiceMuted) {
      const text =
        sageCommentary?.text ||
        (sageSummary ? `${sageSummary.intro} ${sageSummary.body}` : '');
      if (text) {
        const spoken = toSpokenChessText(text);
        voice.activate();
        voice.setSpeed(voiceSpeed);
        if (voice.speak(spoken, { userInitiated: true })) {
          lastSpokenKeyRef.current = sageCommentary
            ? `ply:${sageCommentary.ply}:${sageCommentary.text}`
            : `summary:${text}`;
        }
      }
    }
  };

  const handleShowBestLine = () => {
    if (!activeAnalyzedMove) return;
    setShowingBestLine(true);
    if (activeAnalyzedMove.bestMoveUci && activeAnalyzedMove.fenBefore) {
      onShowBestLine?.(activeAnalyzedMove.bestMoveUci, activeAnalyzedMove.fenBefore);
    }
  };

  const handleBackToReview = () => {
    setShowingBestLine(false);
    onClearBestLine?.();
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
            {onFlipBoard && (
              <button
                type="button"
                onClick={onFlipBoard}
                aria-label="Flip board"
                title="Flip board"
                className="p-1.5 rounded-lg flex items-center justify-center cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text)',
                  border: '1px solid var(--line)',
                }}
              >
                <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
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
              <>
                <button
                  type="button"
                  onClick={() => setShowAnalysisSettings(true)}
                  aria-label="Analysis settings"
                  title="Analysis settings (nodes, Hash, Cloud Assist)"
                  className="p-1.5 rounded-lg flex items-center justify-center cursor-pointer transition"
                  style={{
                    backgroundColor: 'var(--surface-raised)',
                    color: 'var(--text)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onRunFullReview(toReviewEngineConfig(engineConfig, reviewSettings))}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--on-accent)',
                  }}
                >
                  <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                  Re-run Review
                </button>
              </>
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
              <strong style={{ color: 'var(--text)' }}>{totalPlies} plies loaded.</strong>{' '}
              Horizon:{' '}
              <span className="font-mono font-semibold" style={{ color: 'var(--text)' }}>
                {REVIEW_PRESETS[reviewSettings.preset].shortNodes} nodes
              </span>{' '}
              · {reviewSettings.useCloudEval ? 'Cloud Assist' : 'This Device'}
            </p>
            <div className="w-full flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRunFullReview(toReviewEngineConfig(engineConfig, reviewSettings))}
                className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--on-accent)',
                }}
              >
                <Activity className="w-4 h-4" aria-hidden="true" />
                Run Game Review
              </button>
              <button
                type="button"
                onClick={() => setShowAnalysisSettings(true)}
                aria-label="Analysis settings"
                title="Analysis settings (nodes, Hash, Cloud Assist)"
                className="min-h-[42px] px-3 rounded-xl flex items-center justify-center cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text)',
                  border: '1px solid var(--line)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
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
              {isVariation && onReturnToMainline ? (
                <button
                  type="button"
                  onClick={onReturnToMainline}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--on-accent)',
                  }}
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Mainline
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnalysisSettings(true)}
                  title="Change review depth, Hash, or Cloud/Device mode"
                  className="px-2 py-1.5 rounded-lg text-[10px] font-mono font-semibold shrink-0 cursor-pointer transition"
                  style={{
                    backgroundColor: 'var(--surface-inset)',
                    color: 'var(--muted)',
                    border: '1px solid var(--line)',
                  }}
                >
                  {summary.engineConfig.nodes && summary.engineConfig.nodes > 0
                    ? `${Math.round(summary.engineConfig.nodes / 1000)}k nodes`
                    : `d${summary.engineConfig.depth}`}
                  {' · '}
                  {summary.engineConfig.useCloudEval === false ? 'Device' : 'Cloud'}
                </button>
              )}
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

            {/* Move Quality Classification Counts Table */}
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
                <span>Move Quality</span>
                <span className="text-right">Black</span>
              </div>
              {breakdownRows.map((cls, idx) => {
                const meta = CLASS_META[cls];
                const wCount = summary.whiteCounts[cls] || 0;
                const bCount = summary.blackCounts[cls] || 0;
                return (
                  <div
                    key={cls}
                    className="grid grid-cols-[1fr_auto_1fr] items-center px-3 py-1.5 text-xs"
                    style={idx < breakdownRows.length - 1 ? { borderBottom: '1px solid var(--line)' } : undefined}
                  >
                    <span className="font-mono font-bold tabular-nums" style={{ color: wCount > 0 ? meta.hex : 'var(--muted)' }}>
                      {wCount}
                    </span>
                    <span className="flex items-center gap-2 font-medium" style={{ color: 'var(--text)' }}>
                      <ClassificationBadge classification={cls} size="sm" />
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
                      {sageCommentary &&
                        !isRedundantCaption(sageCommentary.caption, sageCommentary.text) && (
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
                      title={voiceMuted ? 'Read aloud & auto-read' : 'Auto-read on — click to mute'}
                      aria-label={voiceMuted ? 'Read aloud & auto-read' : 'Auto-read on — click to mute'}
                      aria-pressed={!voiceMuted}
                      className="h-7 px-2 rounded-md flex items-center justify-center gap-1 cursor-pointer text-[10px] font-semibold transition"
                      style={{
                        backgroundColor: voiceMuted ? 'var(--surface-raised)' : 'var(--accent-soft)',
                        border: `1px solid ${voiceMuted ? 'var(--line)' : 'var(--accent)'}`,
                        color: voiceMuted ? 'var(--muted)' : 'var(--accent)',
                      }}
                    >
                      {voiceMuted ? (
                        <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">{voiceMuted ? 'Auto' : 'Auto on'}</span>
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--text)' }}>
                  {sageCommentary
                    ? sageCommentary.text
                    : `${sageSummary?.intro ?? ''} ${sageSummary?.body ?? ''}`.trim()}
                </p>
                {availableVoices.length > 0 && (voicePair.female || voicePair.male) && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t" style={{ borderColor: 'var(--line)' }}>
                    <span
                      className="text-[10px] font-medium shrink-0"
                      style={{ color: 'var(--muted)' }}
                    >
                      Voice
                    </span>
                    <div
                      role="group"
                      aria-label="Sage voice gender"
                      className="inline-flex items-center rounded-lg p-0.5 gap-0.5"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        border: '1px solid var(--line)',
                      }}
                    >
                      {(['female', 'male'] as const).map((gender) => {
                        const isActive = voiceGender === gender;
                        const voiceObj = voicePair[gender];
                        return (
                          <button
                            key={gender}
                            type="button"
                            onClick={() => handleGenderChange(gender)}
                            aria-pressed={isActive}
                            title={voiceObj ? voiceObj.name : `${gender === 'female' ? 'Female' : 'Male'} voice`}
                            className="px-2.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition"
                            style={{
                              backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                              color: isActive ? 'var(--accent)' : 'var(--muted)',
                              border: `1px solid ${isActive ? 'var(--accent)' : 'transparent'}`,
                            }}
                          >
                            {gender === 'female' ? 'Female' : 'Male'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Active Flagged Move Strip */}
            {activeAnalyzedMove &&
              NEGATIVE_MOVE_CLASSES.includes(activeAnalyzedMove.moveClassification) && (
                <div
                  className="rounded-lg p-2.5 text-xs flex flex-col gap-2"
                  style={{
                    backgroundColor: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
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
                    <span
                      className="inline-flex items-center gap-1.5 pr-2 pl-0.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                      style={{
                        backgroundColor: 'var(--surface-raised)',
                        border: '1px solid var(--line)',
                        color: CLASS_META[activeAnalyzedMove.moveClassification].hex,
                      }}
                    >
                      <ClassificationBadge classification={activeAnalyzedMove.moveClassification} size="sm" />
                      {CLASS_META[activeAnalyzedMove.moveClassification].label}
                    </span>
                  </div>

                  {!showingBestLine ? (
                    <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      Best:{' '}
                      <strong className="font-mono" style={{ color: 'var(--accent)' }}>
                        {activeAnalyzedMove.bestMoveSan}
                      </strong>
                    </div>
                  ) : (
                    bestLine && (
                      <div
                        className="rounded-md px-2.5 py-1.5 flex flex-col gap-1"
                        style={{
                          backgroundColor: 'var(--surface)',
                          border: '1px solid var(--line)',
                        }}
                      >
                        <div
                          className="text-[10px] font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--subtle)' }}
                        >
                          Best Continuation
                        </div>
                        <div
                          className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[11px]"
                          aria-label={`Best line: ${bestLine.text}`}
                        >
                          {bestLine.moves.map((m, idx) => (
                            <span key={`${m.numberPrefix}-${m.san}-${idx}`} className="inline-flex items-baseline gap-0.5">
                              {m.numberPrefix && (
                                <span style={{ color: 'var(--subtle)' }}>{m.numberPrefix}</span>
                              )}
                              <span
                                style={{
                                  color: idx === 0 ? 'var(--accent)' : 'var(--text)',
                                  fontWeight: idx === 0 ? 700 : 500,
                                }}
                              >
                                {m.san}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )
                  )}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      {(bestLine || activeAnalyzedMove.bestMoveUci) &&
                        (!showingBestLine ? (
                          <button
                            type="button"
                            onClick={handleShowBestLine}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition inline-flex items-center gap-1"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                              border: '1px solid var(--accent)',
                            }}
                          >
                            Show Best Line
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleBackToReview}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition inline-flex items-center gap-1"
                            style={{
                              backgroundColor: 'var(--surface-raised)',
                              color: 'var(--text)',
                              border: '1px solid var(--line)',
                            }}
                          >
                            <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                            Back to Review
                          </button>
                        ))}
                    </div>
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
                          backgroundColor: 'var(--surface-raised)',
                          color: 'var(--text)',
                          border: '1px solid var(--line)',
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
                          <ClassificationBadge classification={m.moveClassification} size="sm" />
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

      <AnalysisSettingsModal
        open={showAnalysisSettings}
        totalPlies={totalPlies}
        settings={reviewSettings}
        onChange={(next) => {
          setReviewSettings(next);
          saveReviewSettings(next);
        }}
        onClose={() => setShowAnalysisSettings(false)}
        onRunReview={(chosen) => {
          setReviewSettings(chosen);
          saveReviewSettings(chosen);
          onRunFullReview(toReviewEngineConfig(engineConfig, chosen));
        }}
      />
    </div>
  );
};
