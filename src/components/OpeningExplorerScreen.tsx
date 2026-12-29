import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Target,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  fetchMastersOpeningExplorer,
  type MastersExplorerResult,
} from '../services/lichessApi';
import {
  deleteRepertoireLine,
  loadRepertoire,
  recordRepertoireAttempt,
  saveRepertoireLine,
  type RepertoireLine,
} from '../services/repertoire';
import type { SavedGame } from '../types/chess';
import { OPENINGS } from '../utils/openings';
import { soundEngine } from '../utils/sound';
import { ChessBoard } from './ChessBoard';

interface OpeningExplorerScreenProps {
  games: SavedGame[];
  onLoadOpeningPgn: (sanMoves: string) => void;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function computeWdl(white: number, draws: number, black: number) {
  const total = white + draws + black;
  if (total <= 0) {
    return { total: 0, wPct: 0, dPct: 0, bPct: 0 };
  }
  const wPct = Math.round((white / total) * 100);
  const dPct = Math.round((draws / total) * 100);
  const bPct = Math.max(0, 100 - wPct - dPct);
  return { total, wPct, dPct, bPct };
}

interface WdlBarProps {
  white: number;
  draws: number;
  black: number;
  heightClass?: string;
  showInlineLabels?: boolean;
}

const WdlBar: React.FC<WdlBarProps> = ({
  white,
  draws,
  black,
  heightClass = 'h-4',
  showInlineLabels = true,
}) => {
  const { total, wPct, dPct, bPct } = computeWdl(white, draws, black);
  if (total === 0) return null;

  return (
    <div
      className={`flex w-full rounded-md overflow-hidden ${heightClass} font-mono text-[10px] font-bold tabular-nums select-none`}
      style={{ border: '1px solid var(--line)' }}
      role="img"
      aria-label={`White wins ${wPct}%, Draws ${dPct}%, Black wins ${bPct}%`}
    >
      {wPct > 0 && (
        <div
          className="flex items-center justify-center bg-[#f1f3ee] text-[#1f2922] transition-all"
          style={{ width: `${wPct}%` }}
          title={`White: ${wPct}% (${white.toLocaleString()})`}
        >
          {showInlineLabels && wPct >= 14 ? `${wPct}%` : ''}
        </div>
      )}
      {dPct > 0 && (
        <div
          className="flex items-center justify-center bg-[#6b7280] text-white transition-all"
          style={{ width: `${dPct}%` }}
          title={`Draw: ${dPct}% (${draws.toLocaleString()})`}
        >
          {showInlineLabels && dPct >= 14 ? `${dPct}%` : ''}
        </div>
      )}
      {bPct > 0 && (
        <div
          className="flex items-center justify-center bg-[#23272b] text-[#e5e7eb] transition-all"
          style={{ width: `${bPct}%` }}
          title={`Black: ${bPct}% (${black.toLocaleString()})`}
        >
          {showInlineLabels && bPct >= 14 ? `${bPct}%` : ''}
        </div>
      )}
    </div>
  );
};

export const OpeningExplorerScreen: React.FC<OpeningExplorerScreenProps> = ({
  games,
  onLoadOpeningPgn,
}) => {
  const [view, setView] = useState<'explorer' | 'repertoire' | 'drill'>('explorer');
  const [search, setSearch] = useState('');
  const [masters, setMasters] = useState<MastersExplorerResult | null>(null);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [mastersError, setMastersError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );
  const abortRef = useRef<AbortController | null>(null);

  // Opening Repertoire state
  const [repertoire, setRepertoire] = useState<RepertoireLine[]>(() => loadRepertoire());
  const [repColorFilter, setRepColorFilter] = useState<'all' | 'w' | 'b'>('all');
  const [pendingDeleteLineId, setPendingDeleteLineId] = useState<string | null>(null);

  // Drill quiz state
  const [drillIndex, setDrillIndex] = useState(0);
  const [drillStatus, setDrillStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');
  const [drillDisplayFen, setDrillDisplayFen] = useState<string>(START_FEN);
  const [drillLastMove, setDrillLastMove] = useState<{ from: string; to: string } | null>(null);
  const [drillWrongSan, setDrillWrongSan] = useState<string | null>(null);

  const savedByKey = useMemo(() => {
    const map = new Map<string, RepertoireLine>();
    for (const line of repertoire) {
      map.set(`${line.color}:${line.fen}:${line.moveUci}`, line);
    }
    return map;
  }, [repertoire]);

  const filteredRepertoire = useMemo(
    () =>
      repColorFilter === 'all'
        ? repertoire
        : repertoire.filter((line) => line.color === repColorFilter),
    [repertoire, repColorFilter]
  );

  const drillTarget = useMemo(() => {
    if (repertoire.length === 0) return null;
    return repertoire[drillIndex % repertoire.length];
  }, [repertoire, drillIndex]);

  useEffect(() => {
    if (drillTarget) {
      setDrillDisplayFen(drillTarget.fen);
      setDrillStatus('playing');
      setDrillLastMove(null);
      setDrillWrongSan(null);
    }
  }, [drillTarget]);

  const handleToggleSaveMove = (m: { san: string; uci: string }) => {
    const activeFen = START_FEN;
    const color: 'w' | 'b' = activeFen.split(' ')[1] === 'b' ? 'b' : 'w';
    const key = `${color}:${activeFen}:${m.uci}`;
    const existing = savedByKey.get(key);
    if (existing) {
      setRepertoire(deleteRepertoireLine(existing.id));
    } else {
      saveRepertoireLine({
        color,
        eco: masters?.opening?.eco || 'A00',
        name: masters?.opening?.name || `Starting Position · ${m.san}`,
        fen: activeFen,
        moveSan: m.san,
        moveUci: m.uci,
      });
      setRepertoire(loadRepertoire());
    }
  };

  const handleDeleteLine = (id: string) => {
    const next = deleteRepertoireLine(id);
    setRepertoire(next);
    if (drillIndex >= next.length) {
      setDrillIndex(0);
    }
  };

  const handleDrillMove = (
    from: string,
    to: string,
    promotion?: 'q' | 'r' | 'b' | 'n'
  ): boolean => {
    if (!drillTarget || drillStatus !== 'playing') return false;
    try {
      const chess = new Chess(drillDisplayFen);
      const moved = chess.move({ from, to, promotion: promotion || 'q' });
      if (!moved) return false;
      const uci = `${moved.from}${moved.to}${moved.promotion || ''}`;
      setDrillDisplayFen(chess.fen());
      setDrillLastMove({ from: moved.from, to: moved.to });

      const isCorrect =
        uci === drillTarget.moveUci ||
        moved.san === drillTarget.moveSan ||
        (from === drillTarget.moveUci.slice(0, 2) && to === drillTarget.moveUci.slice(2, 4));

      recordRepertoireAttempt(drillTarget.id, isCorrect);
      setRepertoire(loadRepertoire());

      if (isCorrect) {
        soundEngine.playPromote();
        setDrillStatus('correct');
      } else {
        soundEngine.playIllegal();
        setDrillWrongSan(moved.san);
        setDrillStatus('wrong');
      }
      return true;
    } catch {
      return false;
    }
  };

  const totalAttempts = useMemo(
    () => repertoire.reduce((acc, line) => acc + line.attempts, 0),
    [repertoire]
  );
  const totalCorrect = useMemo(
    () => repertoire.reduce((acc, line) => acc + line.correct, 0),
    [repertoire]
  );
  const overallAccuracy =
    totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null;

  const loadMasters = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingMasters(true);
    setMastersError(null);

    try {
      const res = await fetchMastersOpeningExplorer(START_FEN, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (res) {
        setMasters(res);
      } else {
        setMastersError(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'You appear to be offline. Showing local ECO opening book below.'
            : 'Unable to reach Lichess Masters Explorer (network or DNS issue). Check your connection and retry.'
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMasters(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadMasters();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadMasters]);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      void loadMasters();
    };
    const onOffline = () => {
      setIsOffline(true);
      setMastersError('You appear to be offline. Showing local ECO opening book below.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadMasters]);

  const openingStats = useMemo(() => {
    const map = new Map<string, { count: number; totalAcc: number; accCount: number }>();
    for (const g of games) {
      const key = g.openingName;
      const cur = map.get(key) || { count: 0, totalAcc: 0, accCount: 0 };
      cur.count++;
      if (g.analysisSummary) {
        cur.totalAcc += (g.analysisSummary.whiteAccuracy + g.analysisSummary.blackAccuracy) / 2;
        cur.accCount++;
      }
      map.set(key, cur);
    }
    return map;
  }, [games]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OPENINGS.filter(
      (o) =>
        !q ||
        o.name.toLowerCase().includes(q) ||
        o.eco.toLowerCase().includes(q) ||
        o.moves.toLowerCase().includes(q)
    );
  }, [search]);

  const overallWdl = masters
    ? computeWdl(masters.white, masters.draws, masters.black)
    : null;

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}>
            <BookOpen className="w-6 h-6" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            Opening Explorer
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
            Explore Masters win/draw/loss statistics, save lines to your personal repertoire, and
            drill your prepared moves.
          </p>
        </div>

        {/* Compact Explorer / Repertoire / Drill tabs */}
        <div
          className="inline-flex items-center p-1 rounded-xl border gap-1"
          style={{ background: 'var(--surface-inset)', borderColor: 'var(--line)' }}
          role="tablist"
          aria-label="Opening explorer view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'explorer'}
            onClick={() => setView('explorer')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              view === 'explorer'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Globe className="w-3.5 h-3.5" />
            Explorer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'repertoire'}
            onClick={() => setView('repertoire')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              view === 'repertoire'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Bookmark className="w-3.5 h-3.5" />
            Repertoire
            {repertoire.length > 0 && (
              <span className="tabular-nums opacity-85">({repertoire.length})</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'drill'}
            onClick={() => setView('drill')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={
              view === 'drill'
                ? { background: 'var(--accent)', color: 'var(--on-accent)' }
                : { color: 'var(--muted)' }
            }
          >
            <Target className="w-3.5 h-3.5" />
            Drill
          </button>
        </div>
      </div>

      {view === 'repertoire' && (
        <div
          className="rounded-2xl p-4 flex flex-col gap-4"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['all', 'w', 'b'] as const).map((c) => {
                const active = repColorFilter === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRepColorFilter(c)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors"
                    style={{
                      background: active ? 'var(--accent-soft)' : 'var(--surface-inset)',
                      borderColor: active ? 'var(--accent)' : 'var(--line)',
                      color: active ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    {c === 'all' ? 'All Colors' : c === 'w' ? 'White' : 'Black'}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              {overallAccuracy !== null && (
                <span style={{ color: 'var(--accent)' }}>
                  {overallAccuracy}% accuracy ({totalCorrect}/{totalAttempts})
                </span>
              )}
              {repertoire.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDrillIndex(0);
                    setView('drill');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                >
                  <Target className="w-3.5 h-3.5" />
                  Start Drill
                </button>
              )}
            </div>
          </div>

          {filteredRepertoire.length === 0 ? (
            <div
              className="rounded-xl p-8 flex flex-col items-center gap-2 text-center border border-dashed"
              style={{ borderColor: 'var(--line)' }}
            >
              <Bookmark className="w-8 h-8" style={{ color: 'var(--subtle)' }} />
              <div className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                No Saved Repertoire Lines
              </div>
              <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
                Bookmark candidate moves in the Explorer tab to build your personal White and Black
                opening repertoire.
              </p>
              <button
                type="button"
                onClick={() => setView('explorer')}
                className="mt-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                Browse Explorer
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredRepertoire.map((line) => {
                const acc =
                  line.attempts > 0 ? Math.round((line.correct / line.attempts) * 100) : null;
                return (
                  <div
                    key={line.id}
                    className="rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
                    style={{
                      backgroundColor: 'var(--surface-inset)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="px-2 py-0.5 rounded text-[10px] font-mono font-bold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            {line.eco}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold border"
                            style={
                              line.color === 'w'
                                ? {
                                    background: '#f4f5f2',
                                    color: '#192219',
                                    borderColor: '#cfd5cd',
                                  }
                                : {
                                    background: '#191b1d',
                                    color: '#f0f1ee',
                                    borderColor: '#495054',
                                  }
                            }
                          >
                            {line.color === 'w' ? 'White' : 'Black'}
                          </span>
                        </div>
                        <span
                          className="font-mono text-xs font-bold tabular-nums"
                          style={{ color: 'var(--text)' }}
                        >
                          {line.moveSan}
                        </span>
                      </div>
                      <div
                        className="text-xs font-semibold leading-snug"
                        style={{ color: 'var(--text)' }}
                      >
                        {line.name}
                      </div>
                      <div
                        className="text-[11px] font-mono mt-1 tabular-nums"
                        style={{ color: 'var(--muted)' }}
                      >
                        {acc !== null
                          ? `${acc}% recall (${line.correct}/${line.attempts})`
                          : 'Not drilled yet'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadOpeningPgn(line.moveSan)}
                        className="flex-1 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface)',
                          color: 'var(--text)',
                          border: '1px solid var(--line)',
                        }}
                      >
                        <Play className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                        Explore
                      </button>
                      {pendingDeleteLineId === line.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              handleDeleteLine(line.id);
                              setPendingDeleteLineId(null);
                            }}
                            className="px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor: 'var(--danger-soft)',
                              borderColor: 'var(--danger)',
                              color: 'var(--danger)',
                            }}
                          >
                            Confirm?
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteLineId(null)}
                            className="px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--surface)',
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
                          onClick={() => setPendingDeleteLineId(line.id)}
                          aria-label={`Remove ${line.name} from repertoire`}
                          className="p-1.5 rounded-lg border cursor-pointer"
                          style={{
                            backgroundColor: 'var(--surface)',
                            borderColor: 'var(--line)',
                            color: 'var(--muted)',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {view === 'drill' && (
        <div className="w-full">
          {!drillTarget ? (
            <div
              className="rounded-2xl p-10 flex flex-col items-center gap-3 text-center border"
              style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
            >
              <Target className="w-9 h-9" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>
                Save a Line First to Start Drilling
              </h3>
              <p className="text-xs max-w-md" style={{ color: 'var(--muted)' }}>
                Click the bookmark button next to any candidate move in the Explorer tab, then come
                back here to quiz your recall.
              </p>
              <button
                type="button"
                onClick={() => setView('explorer')}
                className="px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                Go to Explorer
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[440px_minmax(280px,1fr)] gap-6 items-start">
              <div className="w-full max-w-[440px] mx-auto aspect-square">
                <ChessBoard
                  fen={drillDisplayFen}
                  orientation={drillTarget.color}
                  theme="emerald"
                  pieceTheme="cburnett"
                  interactive={drillStatus === 'playing'}
                  allowedColor={drillTarget.color}
                  lastMove={drillLastMove}
                  onMove={handleDrillMove}
                />
              </div>
              <div
                className="rounded-2xl p-5 flex flex-col gap-3.5 border"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded text-[11px] font-mono font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {drillTarget.eco}
                    </span>
                    <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--subtle)' }}>
                      {(drillIndex % repertoire.length) + 1}/{repertoire.length}
                    </span>
                  </div>
                  {overallAccuracy !== null && (
                    <span
                      className="text-xs font-mono font-bold tabular-nums"
                      style={{ color: 'var(--accent)' }}
                    >
                      {overallAccuracy}% accuracy
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>
                    {drillTarget.name}
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                    Play your prepared move for{' '}
                    <span className="font-semibold" style={{ color: 'var(--text)' }}>
                      {drillTarget.color === 'w' ? 'White' : 'Black'}
                    </span>{' '}
                    on the board.
                  </p>
                </div>

                {drillStatus === 'correct' && (
                  <div
                    className="rounded-xl p-3.5 text-xs flex items-start gap-2 border"
                    style={{
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--accent)',
                      color: 'var(--text)',
                    }}
                  >
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: 'var(--accent)' }}
                    />
                    <div>
                      <div className="font-bold">
                        Correct — <span className="font-mono">{drillTarget.moveSan}</span>
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                        Line recall: {drillTarget.correct}/{drillTarget.attempts}
                      </div>
                    </div>
                  </div>
                )}

                {drillStatus === 'wrong' && (
                  <div
                    className="rounded-xl p-3.5 text-xs flex flex-col gap-1 border"
                    style={{
                      background: 'var(--danger-soft)',
                      borderColor: 'var(--danger)',
                      color: 'var(--text)',
                    }}
                  >
                    <div className="font-bold">
                      Not your prepared move ({drillWrongSan}). Expected{' '}
                      <span className="font-mono" style={{ color: 'var(--accent)' }}>
                        {drillTarget.moveSan}
                      </span>
                      .
                    </div>
                    <div className="font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                      Line recall: {drillTarget.correct}/{drillTarget.attempts}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setDrillDisplayFen(drillTarget.fen);
                      setDrillStatus('playing');
                      setDrillLastMove(null);
                      setDrillWrongSan(null);
                    }}
                    className="px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    style={{
                      background: 'var(--surface-inset)',
                      borderColor: 'var(--line)',
                      color: 'var(--text)',
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrillIndex((i) => (i + 1) % repertoire.length)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ml-auto"
                    style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
                  >
                    Next Line
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {view === 'explorer' && (
        <>

      {/* Live Lichess Masters Database */}
      <div
        className="rounded-2xl p-4 flex flex-col gap-3"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="text-sm font-bold" style={{ color: 'var(--text)' }}>
              Masters Database
            </span>
            {masters?.opening && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md font-medium truncate"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <span className="font-mono font-bold">{masters.opening.eco}</span>
                <span className="truncate">{masters.opening.name}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {overallWdl && overallWdl.total > 0 && (
              <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                {overallWdl.total.toLocaleString()} games
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadMasters()}
              disabled={loadingMasters}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
              style={{
                backgroundColor: 'var(--surface-raised)',
                color: 'var(--text)',
                border: '1px solid var(--line)',
              }}
              aria-label="Refresh Masters Database"
            >
              {loadingMasters ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Refresh
            </button>
          </div>
        </div>

        {/* Overall Position W / D / L Bar */}
        {overallWdl && overallWdl.total > 0 && (
          <div
            className="rounded-xl p-3 flex flex-col gap-1.5"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--line)',
            }}
          >
            <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--muted)' }}>
              <span className="font-medium">Starting position overall score</span>
              <span className="font-mono tabular-nums">
                W {overallWdl.wPct}% · D {overallWdl.dPct}% · B {overallWdl.bPct}%
              </span>
            </div>
            <WdlBar
              white={masters!.white}
              draws={masters!.draws}
              black={masters!.black}
              heightClass="h-5"
            />
          </div>
        )}

        {/* Candidate Moves Table */}
        {masters && masters.moves.length > 0 ? (
          <div
            className="rounded-xl overflow-hidden"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--line)',
            }}
          >
            <div
              className="grid grid-cols-[72px_88px_1fr_36px] sm:grid-cols-[84px_112px_72px_1fr_36px] items-center gap-3 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider"
              style={{
                color: 'var(--subtle)',
                borderBottom: '1px solid var(--line)',
              }}
            >
              <span>Move</span>
              <span className="text-right">Games</span>
              <span className="hidden sm:block text-right">Avg Elo</span>
              <span>White / Draw / Black</span>
              <span className="sr-only">Save</span>
            </div>
            {masters.moves.slice(0, 8).map((m, idx, arr) => {
              const wdl = computeWdl(m.white, m.draws, m.black);
              const isSaved = savedByKey.has(`w:${START_FEN}:${m.uci}`);
              return (
                <div
                  key={m.uci}
                  className="w-full grid grid-cols-[72px_88px_1fr_36px] sm:grid-cols-[84px_112px_72px_1fr_36px] items-center gap-3 px-3 py-2 transition"
                  style={{
                    backgroundColor: 'transparent',
                    borderBottom: idx < arr.length - 1 ? '1px solid var(--line)' : undefined,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onLoadOpeningPgn(m.san)}
                    className="contents text-left cursor-pointer group"
                    aria-label={`Explore ${m.san} on board`}
                  >
                    <span
                      className="font-mono font-bold text-sm group-hover:underline"
                      style={{ color: 'var(--text)' }}
                    >
                      {m.san}
                    </span>
                    <span
                      className="font-mono text-xs tabular-nums text-right"
                      style={{ color: 'var(--muted)' }}
                    >
                      {wdl.total.toLocaleString()}
                    </span>
                    <span
                      className="hidden sm:block font-mono text-xs tabular-nums text-right"
                      style={{ color: 'var(--subtle)' }}
                    >
                      {m.averageRating > 0 ? m.averageRating : '—'}
                    </span>
                    <div className="min-w-0">
                      <WdlBar white={m.white} draws={m.draws} black={m.black} heightClass="h-4" />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleSaveMove(m)}
                    aria-pressed={isSaved}
                    aria-label={
                      isSaved
                        ? `Remove ${m.san} from repertoire`
                        : `Save ${m.san} to repertoire`
                    }
                    title={isSaved ? 'Saved in Repertoire' : 'Save to Repertoire'}
                    className="w-8 h-7 rounded-md border flex items-center justify-center cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isSaved ? 'var(--accent-soft)' : 'var(--surface)',
                      borderColor: isSaved ? 'var(--accent)' : 'var(--line)',
                      color: isSaved ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    <Bookmark className="w-3.5 h-3.5" fill={isSaved ? 'currentColor' : 'none'} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (mastersError || isOffline) ? (
          <div
            role="status"
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--surface-inset)',
              border: '1px solid var(--line)',
            }}
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--warn)' }} />
              <div className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                {isOffline
                  ? 'You appear to be offline. Showing local ECO opening book below.'
                  : mastersError}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadMasters()}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : (
          loadingMasters && (
            <div
              className="rounded-xl overflow-hidden"
              aria-busy="true"
              aria-label="Loading live Masters statistics"
              style={{
                backgroundColor: 'var(--surface-inset)',
                border: '1px solid var(--line)',
              }}
            >
              <div
                className="grid grid-cols-[72px_88px_1fr_36px] sm:grid-cols-[84px_112px_72px_1fr_36px] items-center gap-3 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--subtle)', borderBottom: '1px solid var(--line)' }}
              >
                <span>Move</span>
                <span className="text-right">Games</span>
                <span className="hidden sm:block text-right">Avg Elo</span>
                <span>White / Draw / Black</span>
                <span className="sr-only">Save</span>
              </div>
              {[0, 1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="grid grid-cols-[72px_88px_1fr_36px] sm:grid-cols-[84px_112px_72px_1fr_36px] items-center gap-3 px-3 py-2.5 animate-pulse"
                  style={{ borderBottom: row < 4 ? '1px solid var(--line)' : undefined }}
                >
                  <div className="h-4 w-10 rounded" style={{ backgroundColor: 'var(--surface-raised)' }} />
                  <div className="h-3.5 w-16 rounded ml-auto" style={{ backgroundColor: 'var(--surface-raised)' }} />
                  <div className="hidden sm:block h-3.5 w-10 rounded ml-auto" style={{ backgroundColor: 'var(--surface-raised)' }} />
                  <div className="h-4 w-full rounded" style={{ backgroundColor: 'var(--surface-raised)' }} />
                  <div className="h-7 w-8 rounded" style={{ backgroundColor: 'var(--surface-raised)' }} />
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Local ECO Opening Book Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--subtle)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search opening name, ECO code (e.g. B90, C50), or moves..."
            aria-label="Search local ECO opening book"
            className="w-full rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none"
            style={{
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
            }}
          />
        </div>
        <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--subtle)' }}>
          {filtered.length} openings
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((o, idx) => {
          const stat = openingStats.get(o.name);
          const avgAcc =
            stat && stat.accCount > 0 ? `${(stat.totalAcc / stat.accCount).toFixed(1)}%` : null;

          return (
            <div
              key={`${o.eco}-${idx}`}
              className="rounded-xl p-4 flex flex-col justify-between gap-3 transition"
              style={{
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--line)',
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className="px-2 py-0.5 rounded text-[11px] font-mono font-bold"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    {o.eco}
                  </span>
                  {stat && (
                    <span className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                      {stat.count} saved{avgAcc ? ` · ${avgAcc} acc` : ''}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold leading-snug" style={{ color: 'var(--text)' }}>
                  {o.name}
                </h3>
                <p
                  className="text-[11px] font-mono mt-1.5 break-words leading-relaxed"
                  style={{ color: 'var(--muted)' }}
                >
                  {o.moves}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onLoadOpeningPgn(o.moves)}
                className="w-full py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                style={{
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--text)',
                  border: '1px solid var(--line)',
                }}
              >
                <Play className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                Explore in Board
              </button>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
};
