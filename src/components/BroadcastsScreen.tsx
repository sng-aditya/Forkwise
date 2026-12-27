import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  GitBranch,
  LayoutGrid,
  ListOrdered,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Trophy,
  WifiOff,
} from 'lucide-react';
import {
  fetchBroadcastRound,
  fetchBroadcastRoundPgn,
  fetchBroadcastTop,
  fetchLichessCloudEval,
  normalizeFen,
  type BroadcastGame,
  type BroadcastRoundDetail,
  type BroadcastTopItem,
  type LichessApiError,
} from '../services/lichessApi';
import { StockfishEngine, uciLineToSan } from '../engine/stockfishEngine';
import type { EngineLine, MoveClassification } from '../types/chess';
import {
  classifyWithRules,
  cpToExpectedPoints,
  cpToWinningChances,
} from '../utils/analysis';
import { ChessPiece } from '../utils/chessPieces';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { useChessShortcuts } from '../hooks/useChessShortcuts';

interface BroadcastsScreenProps {
  onOpenPgn?: (pgn: string) => void;
}

interface VariationMove {
  fen: string;
  san: string;
  from: string;
  to: string;
}

interface VariationState {
  gameId: string;
  baseFen: string;
  moves: VariationMove[];
  cursor: number; // -1 means sitting at baseFen before any variation move
}

interface PlayedMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fen: string;
}

interface CachedPositionEval {
  cp: number;
  mate: number | null;
  bestUci?: string;
  depth: number;
}

const MOVE_LIST_BADGE: Partial<
  Record<MoveClassification, { label: string; className: string; title: string }>
> = {
  blunder: {
    label: '??',
    className: 'bg-red-500/25 text-red-300 border border-red-500/40',
    title: 'Blunder',
  },
  mistake: {
    label: '?',
    className: 'bg-amber-500/25 text-amber-300 border border-amber-500/40',
    title: 'Mistake',
  },
  inaccuracy: {
    label: '?!',
    className: 'bg-sky-500/25 text-sky-300 border border-sky-500/40',
    title: 'Inaccuracy',
  },
  best: {
    label: '★',
    className: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    title: 'Best move',
  },
};

function scoreToEpWhite(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 1 : 0;
  return cpToExpectedPoints(cp);
}

function scoreToWcWhite(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 1 : -1;
  return cpToWinningChances(cp);
}

function classifyPlayedMove(
  move: PlayedMove,
  evalBefore: CachedPositionEval,
  evalAfter: CachedPositionEval
): MoveClassification | null {
  const epBeforeWhite = scoreToEpWhite(evalBefore.cp, evalBefore.mate);
  const epAfterWhite = scoreToEpWhite(evalAfter.cp, evalAfter.mate);
  const epBeforeMover = move.color === 'w' ? epBeforeWhite : 1 - epBeforeWhite;
  const epAfterMover = move.color === 'w' ? epAfterWhite : 1 - epAfterWhite;

  const wcBeforeWhite = scoreToWcWhite(evalBefore.cp, evalBefore.mate);
  const wcAfterWhite = scoreToWcWhite(evalAfter.cp, evalAfter.mate);
  const wcBeforeMover = move.color === 'w' ? wcBeforeWhite : -wcBeforeWhite;
  const wcAfterMover = move.color === 'w' ? wcAfterWhite : -wcAfterWhite;
  const deltaWc = Math.max(0, wcBeforeMover - wcAfterMover);

  const evalBeforeMover = move.color === 'w' ? evalBefore.cp : -evalBefore.cp;
  const evalAfterMover = move.color === 'w' ? evalAfter.cp : -evalAfter.cp;
  const mateBeforeMover =
    evalBefore.mate !== null ? (move.color === 'w' ? evalBefore.mate : -evalBefore.mate) : null;
  const mateAfterMover =
    evalAfter.mate !== null ? (move.color === 'w' ? evalAfter.mate : -evalAfter.mate) : null;
  const cpLoss = Math.max(0, evalBeforeMover - evalAfterMover);

  const bestMoveUci = evalBefore.bestUci || '';
  const playedUci = move.uci || `${move.from}${move.to}`;

  const { primary } = classifyWithRules({
    isBook: false,
    playedUci,
    bestMoveUci,
    bestMoveSan: '',
    san: move.san,
    epBeforeMover,
    epAfterMover,
    cpLoss,
    evalBeforeMover,
    evalAfterMover,
    secondBestDiffCp: null,
    materialSacrificed: false,
    mateBeforeMover,
    mateAfterMover,
  });

  if (primary === 'blunder' || primary === 'mistake' || primary === 'inaccuracy') {
    return primary;
  }
  if (
    primary === 'best' &&
    (deltaWc === 0 ||
      deltaWc < 0.005 ||
      (bestMoveUci.length >= 4 && bestMoveUci.slice(0, 4) === playedUci.slice(0, 4)))
  ) {
    return 'best';
  }
  return null;
}

function renderMoveListBadge(cls: MoveClassification | null | undefined) {
  if (!cls) return null;
  const meta = MOVE_LIST_BADGE[cls];
  if (!meta) return null;
  return (
    <span
      title={meta.title}
      className={`inline-flex items-center justify-center rounded px-1 py-0 text-[9px] font-black leading-[14px] shrink-0 ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

interface ParsedPgnGame {
  white: string;
  black: string;
  result: string;
  startFen: string;
  moves: PlayedMove[];
  rawPgn: string;
}

const MAT_VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const POLL_INTERVAL_MS = 4000;
const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function quickMaterialCp(fen: string): number {
  try {
    const board = new Chess(normalizeFen(fen)).board();
    let score = 0;
    for (const row of board) {
      for (const sq of row) {
        if (!sq) continue;
        score += sq.color === 'w' ? MAT_VAL[sq.type] || 0 : -(MAT_VAL[sq.type] || 0);
      }
    }
    return score;
  } catch {
    return 0;
  }
}

function getFenTurn(fen: string): 'w' | 'b' {
  const parts = normalizeFen(fen).split(' ');
  return parts[1] === 'b' ? 'b' : 'w';
}

function formatEvalScore(scoreCp: number | null, scoreMate: number | null): string {
  if (scoreMate !== null) {
    return `${scoreMate > 0 ? '+' : '-'}M${Math.abs(scoreMate)}`;
  }
  if (scoreCp !== null) {
    if (scoreCp === 0) return '0.0';
    return `${scoreCp > 0 ? '+' : ''}${(scoreCp / 100).toFixed(1)}`;
  }
  return '0.0';
}

function extractPgnHeader(chunk: string, tag: string): string {
  const regex = new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`);
  const match = chunk.match(regex);
  return match ? match[1].trim() : '';
}

function normalizePlayerName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseRoundPgnGames(pgnText: string): ParsedPgnGame[] {
  const chunks = pgnText.split(/(?=^\[Event\s)/m);
  const games: ParsedPgnGame[] = [];

  for (const rawChunk of chunks) {
    const chunk = rawChunk.trim();
    if (!chunk) continue;

    const white = extractPgnHeader(chunk, 'White');
    const black = extractPgnHeader(chunk, 'Black');
    const result = extractPgnHeader(chunk, 'Result') || '*';
    const rawFen = extractPgnHeader(chunk, 'FEN');
    const startFen = rawFen ? normalizeFen(rawFen) : STARTING_FEN;

    try {
      const loader = new Chess();
      loader.loadPgn(chunk);
      const history = loader.history({ verbose: true });

      const replay = new Chess(startFen);
      const startTurn = replay.turn();
      const startFullmove = parseInt(startFen.split(' ')[5] || '1', 10) || 1;
      const moves: PlayedMove[] = [];

      for (let i = 0; i < history.length; i++) {
        const applied = replay.move(history[i].san);
        if (!applied) break;
        const plyOffset = startTurn === 'b' ? i + 1 : i;
        moves.push({
          ply: i + 1,
          moveNumber: startFullmove + Math.floor(plyOffset / 2),
          color: applied.color,
          san: applied.san,
          uci: `${applied.from}${applied.to}${applied.promotion || ''}`,
          from: applied.from,
          to: applied.to,
          fen: replay.fen(),
        });
      }

      games.push({ white, black, result, startFen, moves, rawPgn: chunk });
    } catch {
      // Skip malformed PGN game chunks without failing the whole round
    }
  }

  return games;
}

function matchPgnGame(
  pgnGames: ParsedPgnGame[],
  game: BroadcastGame,
  boardIndex: number
): ParsedPgnGame | null {
  if (pgnGames.length === 0) return null;
  const wName = normalizePlayerName(game.players[0]?.name || '');
  const bName = normalizePlayerName(game.players[1]?.name || '');

  // 1. Exact normalized player name match
  if (wName && bName) {
    const exact = pgnGames.find(
      (pg) => normalizePlayerName(pg.white) === wName && normalizePlayerName(pg.black) === bName
    );
    if (exact) return exact;

    // 2. Partial/last-name match
    const wTokens = wName.split(' ').filter((t) => t.length > 2);
    const bTokens = bName.split(' ').filter((t) => t.length > 2);
    const wLast = wTokens[wTokens.length - 1] || wName;
    const bLast = bTokens[bTokens.length - 1] || bName;
    const partial = pgnGames.find((pg) => {
      const pw = normalizePlayerName(pg.white);
      const pb = normalizePlayerName(pg.black);
      return pw.includes(wLast) && pb.includes(bLast);
    });
    if (partial) return partial;
  }

  // 3. Fallback to board order when valid
  if (boardIndex >= 0 && boardIndex < pgnGames.length) {
    return pgnGames[boardIndex];
  }
  return null;
}

function formatClockCs(cs?: number): string {
  if (typeof cs !== 'number' || !Number.isFinite(cs)) return '—';
  const totalSec = Math.max(0, Math.floor(cs / 100));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface ClockDisplayProps {
  baseClockCs?: number;
  fetchedAt: number;
  isRunning: boolean;
  className?: string;
}

/**
 * Isolated ticking clock component so 1s updates never re-render the board or game lists.
 */
const ClockDisplay = React.memo<ClockDisplayProps>(
  ({ baseClockCs, fetchedAt, isRunning, className }) => {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
      setNow(Date.now());
      if (!isRunning || typeof baseClockCs !== 'number' || !Number.isFinite(baseClockCs)) {
        return;
      }
      const id = window.setInterval(() => {
        setNow(Date.now());
      }, 1000);
      return () => window.clearInterval(id);
    }, [isRunning, baseClockCs, fetchedAt]);

    const displayCs = useMemo(() => {
      if (typeof baseClockCs !== 'number' || !Number.isFinite(baseClockCs)) return undefined;
      if (!isRunning) return Math.max(0, baseClockCs);
      const elapsedCs = Math.max(0, Math.floor((now - fetchedAt) / 10));
      return Math.max(0, baseClockCs - elapsedCs);
    }, [baseClockCs, fetchedAt, isRunning, now]);

    return <span className={className}>{formatClockCs(displayCs)}</span>;
  }
);
ClockDisplay.displayName = 'ClockDisplay';

const MiniBoard = React.memo<{ fen: string; lastMove?: string }>(({ fen, lastMove }) => {
  const safeFen = useMemo(() => normalizeFen(fen), [fen]);
  const board = useMemo(() => {
    try {
      return new Chess(safeFen).board();
    } catch {
      return new Chess().board();
    }
  }, [safeFen]);

  const evalCp = useMemo(() => quickMaterialCp(safeFen), [safeFen]);
  const whitePct = Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.004 * evalCp)) - 1)));
  const from = lastMove && lastMove.length >= 4 ? lastMove.slice(0, 2) : null;
  const to = lastMove && lastMove.length >= 4 ? lastMove.slice(2, 4) : null;

  return (
    <div className="flex items-stretch gap-1 w-full">
      <div className="relative grid grid-cols-8 grid-rows-8 flex-1 aspect-square rounded-lg overflow-hidden ring-1 ring-white/15 bg-slate-950">
        {board.map((row, r) =>
          row.map((sq, c) => {
            const coord = `${'abcdefgh'[c]}${8 - r}`;
            const isLight = (r + c) % 2 === 0;
            const isLast = coord === from || coord === to;
            return (
              <div
                key={coord}
                style={{
                  backgroundColor: isLast
                    ? isLight
                      ? '#cdd26a'
                      : '#aaa23a'
                    : isLight
                      ? '#f0d9b5'
                      : '#b58863',
                }}
                className="relative flex items-center justify-center w-full h-full overflow-hidden"
              >
                {sq && (
                  <div className="w-full h-full relative flex items-center justify-center p-[6%]">
                    <ChessPiece
                      type={sq.type}
                      color={sq.color}
                      theme="cburnett"
                      className="w-full h-full"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
      {/* Mini live Eval Bar */}
      <div className="w-1.5 rounded-sm overflow-hidden bg-neutral-800 flex flex-col shrink-0">
        <div className="w-full bg-neutral-800" style={{ height: `${100 - whitePct}%` }} />
        <div className="w-full flex-1 bg-slate-100" />
      </div>
    </div>
  );
});
MiniBoard.displayName = 'MiniBoard';

function getErrorHint(error: LichessApiError | null, isOffline: boolean): string {
  if (isOffline) return 'You are offline. Live updates will resume when you reconnect.';
  if (!error) return '';
  return error.message;
}

export const BroadcastsScreen: React.FC<BroadcastsScreenProps> = ({ onOpenPgn }) => {
  const [filter, setFilter] = useState<'live' | 'active' | 'upcoming'>('live');
  const [activeItems, setActiveItems] = useState<BroadcastTopItem[]>([]);
  const [upcomingItems, setUpcomingItems] = useState<BroadcastTopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [topError, setTopError] = useState<LichessApiError | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  const [selected, setSelected] = useState<BroadcastTopItem | null>(null);
  const [roundDetail, setRoundDetail] = useState<BroadcastRoundDetail | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number>(() => Date.now());
  const [loadingRound, setLoadingRound] = useState(false);
  const [roundError, setRoundError] = useState<LichessApiError | null>(null);
  const [staleError, setStaleError] = useState<LichessApiError | null>(null);
  const [subTab, setSubTab] = useState<'boards' | 'pairings' | 'standings'>('boards');

  // Focused live board, move history & local independent variation state
  const [focusedGameId, setFocusedGameId] = useState<string | null>(null);
  const [roundPgnGames, setRoundPgnGames] = useState<ParsedPgnGame[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null); // null = Live / latest
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [showEvalBar, setShowEvalBar] = useState(true);

  // Live Engine On/Off state (ON by default; Cloud Eval fast-path + Stockfish 19 WASM)
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Live move classification caches (real engine / cloud evals only)
  const [evalCacheVersion, setEvalCacheVersion] = useState(0);
  const [autoTagging, setAutoTagging] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Cancellation & anti-overlap refs
  const topAbortRef = useRef<AbortController | null>(null);
  const roundAbortRef = useRef<AbortController | null>(null);
  const pgnAbortRef = useRef<AbortController | null>(null);
  const cloudAbortRef = useRef<AbortController | null>(null);
  const autoTagAbortRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const roundInFlightRef = useRef<boolean>(false);
  const pollGenRef = useRef<number>(0);
  const engineRef = useRef<StockfishEngine | null>(null);
  const engineSeqRef = useRef<number>(0);
  const moveListEndRef = useRef<HTMLDivElement | null>(null);
  const evalCacheRef = useRef<Map<string, Map<number, CachedPositionEval>>>(new Map());
  const moveBadgesRef = useRef<Map<string, MoveClassification | null>>(new Map());
  const currentEvalPlyPosRef = useRef<number | null>(null);
  const playedMovesRef = useRef<PlayedMove[]>([]);

  // Ensure Stockfish worker is terminated cleanly on unmount
  useEffect(() => {
    return () => {
      engineSeqRef.current += 1;
      cloudAbortRef.current?.abort();
      autoTagAbortRef.current?.abort();
      engineRef.current?.destroy();
      engineRef.current = null;
      pgnAbortRef.current?.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  // Track browser online/offline state
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadTop = useCallback(async () => {
    topAbortRef.current?.abort();
    const controller = new AbortController();
    topAbortRef.current = controller;

    setLoading(true);
    setTopError(null);

    const res = await fetchBroadcastTop({ signal: controller.signal });
    if (controller.signal.aborted) return;

    if (res.ok) {
      setActiveItems(res.data.active);
      setUpcomingItems(res.data.upcoming);
      setTopError(null);
      setFilter((prev) => {
        if (prev === 'live' && res.data.active.filter((i) => i.round?.ongoing).length === 0) {
          return 'active';
        }
        return prev;
      });
    } else if (res.error.kind !== 'aborted') {
      setTopError(res.error);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void loadTop();
    return () => {
      topAbortRef.current?.abort();
    };
  }, [loadTop]);

  const stopRoundPolling = useCallback(() => {
    pollGenRef.current += 1;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    roundAbortRef.current?.abort();
    roundAbortRef.current = null;
    pgnAbortRef.current?.abort();
    pgnAbortRef.current = null;
    roundInFlightRef.current = false;
  }, []);

  const fetchRoundPgnSilent = useCallback(async (roundId: string, gen: number) => {
    pgnAbortRef.current?.abort();
    const controller = new AbortController();
    pgnAbortRef.current = controller;

    const pgnText = await fetchBroadcastRoundPgn(roundId, { signal: controller.signal });
    if (controller.signal.aborted || pollGenRef.current !== gen || !pgnText) return;

    const parsed = parseRoundPgnGames(pgnText);
    if (parsed.length > 0) {
      setRoundPgnGames(parsed);
    }
  }, []);

  const fetchRoundOnce = useCallback(
    async (item: BroadcastTopItem, silent: boolean, gen: number): Promise<boolean> => {
      if (roundInFlightRef.current) return false;
      roundInFlightRef.current = true;

      roundAbortRef.current?.abort();
      const controller = new AbortController();
      roundAbortRef.current = controller;

      if (!silent) {
        setLoadingRound(true);
        setRoundError(null);
      }

      const [res] = await Promise.all([
        fetchBroadcastRound(item.round.id, { signal: controller.signal }),
        fetchRoundPgnSilent(item.round.id, gen),
      ]);
      roundInFlightRef.current = false;

      if (controller.signal.aborted || pollGenRef.current !== gen) {
        return false;
      }

      if (res.ok) {
        setRoundDetail(res.data);
        setFetchedAt(Date.now());
        setRoundError(null);
        setStaleError(null);
      } else if (res.error.kind !== 'aborted') {
        if (silent) {
          setStaleError(res.error);
        } else {
          setRoundError(res.error);
        }
      }

      if (!silent) {
        setLoadingRound(false);
      }
      return res.ok;
    },
    []
  );

  // Sequential anti-overlap polling while watching a tournament round
  useEffect(() => {
    if (!selected) {
      stopRoundPolling();
      return;
    }

    stopRoundPolling();
    const currentGen = pollGenRef.current;

    const runLoop = async (first: boolean) => {
      if (pollGenRef.current !== currentGen) return;
      await fetchRoundOnce(selected, !first, currentGen);
      if (pollGenRef.current !== currentGen) return;
      pollTimerRef.current = window.setTimeout(() => {
        void runLoop(false);
      }, POLL_INTERVAL_MS);
    };

    void runLoop(true);

    return () => {
      stopRoundPolling();
    };
  }, [selected?.round.id, selected, fetchRoundOnce, stopRoundPolling]);

  // Reset variation branch, move cursor & copy confirmation whenever user selects a different game or round
  useEffect(() => {
    setVariation(null);
    setHistoryCursor(null);
    setCopiedPgn(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [focusedGameId, selected?.round.id]);

  // Clear round PGN games when switching rounds
  useEffect(() => {
    setRoundPgnGames([]);
  }, [selected?.round.id]);

  const manualRefreshRound = useCallback(() => {
    if (!selected) return;
    stopRoundPolling();
    const currentGen = pollGenRef.current;
    const run = async () => {
      await fetchRoundOnce(selected, false, currentGen);
      if (pollGenRef.current !== currentGen) return;
      pollTimerRef.current = window.setTimeout(() => {
        const nextPoll = async () => {
          await fetchRoundOnce(selected, true, currentGen);
          if (pollGenRef.current !== currentGen) return;
          pollTimerRef.current = window.setTimeout(() => void nextPoll(), POLL_INTERVAL_MS);
        };
        void nextPoll();
      }, POLL_INTERVAL_MS);
    };
    void run();
  }, [selected, stopRoundPolling, fetchRoundOnce]);

  const focusedGameIndex = useMemo(
    () => (roundDetail?.games || []).findIndex((g) => g.id === focusedGameId),
    [roundDetail, focusedGameId]
  );

  const focusedGame: BroadcastGame | null = useMemo(
    () => (focusedGameIndex >= 0 ? (roundDetail?.games || [])[focusedGameIndex] : null),
    [roundDetail, focusedGameIndex]
  );

  const matchedPgnGame: ParsedPgnGame | null = useMemo(() => {
    if (!focusedGame) return null;
    return matchPgnGame(roundPgnGames, focusedGame, focusedGameIndex);
  }, [roundPgnGames, focusedGame, focusedGameIndex]);

  const playedMoves = matchedPgnGame?.moves || [];
  playedMovesRef.current = playedMoves;
  const effectiveHistoryIndex = useMemo(() => {
    if (!matchedPgnGame) return null;
    if (historyCursor === null) return playedMoves.length - 1;
    return Math.max(-1, Math.min(playedMoves.length - 1, historyCursor));
  }, [matchedPgnGame, historyCursor, playedMoves.length]);

  const isViewingHistory =
    matchedPgnGame !== null &&
    historyCursor !== null &&
    historyCursor < playedMoves.length - 1;

  // Effective displayed FEN: local variation > historical move > live FEN
  const activeVariation =
    variation && focusedGame && variation.gameId === focusedGame.id ? variation : null;
  const activeVariationMove =
    activeVariation && activeVariation.cursor >= 0
      ? activeVariation.moves[activeVariation.cursor]
      : null;

  const currentEvalPlyPos = useMemo<number | null>(() => {
    if (!focusedGame || activeVariation || !matchedPgnGame) return null;
    if (isViewingHistory) {
      return effectiveHistoryIndex === null || effectiveHistoryIndex < 0
        ? 0
        : effectiveHistoryIndex + 1;
    }
    return playedMoves.length;
  }, [
    focusedGame,
    activeVariation,
    matchedPgnGame,
    isViewingHistory,
    effectiveHistoryIndex,
    playedMoves.length,
  ]);
  currentEvalPlyPosRef.current = currentEvalPlyPos;

  const recordPositionEval = useCallback(
    (
      gameId: string,
      plyPos: number,
      evaluation: CachedPositionEval,
      moves: PlayedMove[]
    ) => {
      let gameCache = evalCacheRef.current.get(gameId);
      if (!gameCache) {
        gameCache = new Map<number, CachedPositionEval>();
        evalCacheRef.current.set(gameId, gameCache);
      }

      const existing = gameCache.get(plyPos);
      if (existing && evaluation.depth < existing.depth) {
        return;
      }
      // Preserve existing bestUci if the new eval omitted it
      const merged: CachedPositionEval = {
        cp: evaluation.cp,
        mate: evaluation.mate,
        depth: evaluation.depth,
        bestUci: evaluation.bestUci || existing?.bestUci,
      };
      gameCache.set(plyPos, merged);

      let changed = false;

      // Classify move that led INTO plyPos (move index = plyPos - 1)
      if (plyPos > 0 && plyPos - 1 < moves.length) {
        const before = gameCache.get(plyPos - 1);
        if (before) {
          const key = `${gameId}:${plyPos - 1}`;
          const cls = classifyPlayedMove(moves[plyPos - 1], before, merged);
          if (moveBadgesRef.current.get(key) !== cls) {
            moveBadgesRef.current.set(key, cls);
            changed = true;
          }
        }
      }

      // Classify move that starts FROM plyPos (move index = plyPos)
      if (plyPos < moves.length) {
        const after = gameCache.get(plyPos + 1);
        if (after) {
          const key = `${gameId}:${plyPos}`;
          const cls = classifyPlayedMove(moves[plyPos], merged, after);
          if (moveBadgesRef.current.get(key) !== cls) {
            moveBadgesRef.current.set(key, cls);
            changed = true;
          }
        }
      }

      if (changed) {
        setEvalCacheVersion((v) => v + 1);
      }
    },
    []
  );

  // Non-blocking background pass to auto-tag played moves using Lichess Cloud Eval
  useEffect(() => {
    autoTagAbortRef.current?.abort();
    autoTagAbortRef.current = null;

    if (!focusedGame || !matchedPgnGame || playedMoves.length === 0) {
      setAutoTagging(false);
      return;
    }

    const gameId = focusedGame.id;
    const movesSnapshot = playedMoves;
    const positions: Array<{ plyPos: number; fen: string }> = [
      { plyPos: 0, fen: normalizeFen(matchedPgnGame.startFen) },
      ...movesSnapshot.map((m, idx) => ({ plyPos: idx + 1, fen: normalizeFen(m.fen) })),
    ];

    const controller = new AbortController();
    autoTagAbortRef.current = controller;
    setAutoTagging(true);

    const MAX_AUTO_TAG_POSITIONS = 40;
    const MAX_CONSECUTIVE_MISSES = 6;

    void (async () => {
      let misses = 0;
      const limit = Math.min(positions.length, MAX_AUTO_TAG_POSITIONS);

      for (let i = 0; i < limit; i++) {
        if (controller.signal.aborted) return;
        const { plyPos, fen } = positions[i];
        const existing = evalCacheRef.current.get(gameId)?.get(plyPos);
        if (existing) {
          misses = 0;
          continue;
        }

        const res = await fetchLichessCloudEval(fen, { signal: controller.signal });
        if (controller.signal.aborted) return;

        const pv0 = res?.pvs?.[0];
        if (pv0 && (typeof pv0.cp === 'number' || typeof pv0.mate === 'number')) {
          misses = 0;
          const bestUci = pv0.moves ? pv0.moves.trim().split(/\s+/)[0] : undefined;
          recordPositionEval(
            gameId,
            plyPos,
            {
              cp: typeof pv0.cp === 'number' ? pv0.cp : 0,
              mate: typeof pv0.mate === 'number' ? pv0.mate : null,
              bestUci,
              depth: res?.depth || 20,
            },
            movesSnapshot
          );
        } else {
          misses += 1;
          if (misses >= MAX_CONSECUTIVE_MISSES) break;
        }
      }

      if (!controller.signal.aborted) {
        setAutoTagging(false);
      }
    })();

    return () => {
      controller.abort();
      if (autoTagAbortRef.current === controller) {
        autoTagAbortRef.current = null;
      }
    };
  }, [focusedGame?.id, matchedPgnGame?.startFen, playedMoves.length, recordPositionEval]);

  const baseLiveFen = useMemo(() => {
    if (!focusedGame) return '';
    return normalizeFen(focusedGame.fen);
  }, [focusedGame]);

  const displayedFen = useMemo(() => {
    if (activeVariation) {
      return activeVariationMove ? activeVariationMove.fen : activeVariation.baseFen;
    }
    if (isViewingHistory && matchedPgnGame) {
      if (effectiveHistoryIndex === null || effectiveHistoryIndex < 0) {
        return matchedPgnGame.startFen;
      }
      return playedMoves[effectiveHistoryIndex]?.fen || baseLiveFen;
    }
    return baseLiveFen;
  }, [activeVariation, activeVariationMove, isViewingHistory, matchedPgnGame, effectiveHistoryIndex, playedMoves, baseLiveFen]);

  const displayedLastMove = useMemo(() => {
    if (activeVariation) {
      return activeVariationMove
        ? { from: activeVariationMove.from, to: activeVariationMove.to }
        : null;
    }
    if (isViewingHistory && matchedPgnGame) {
      if (effectiveHistoryIndex === null || effectiveHistoryIndex < 0) return null;
      const mv = playedMoves[effectiveHistoryIndex];
      return mv ? { from: mv.from, to: mv.to } : null;
    }
    if (focusedGame?.lastMove && focusedGame.lastMove.length >= 4) {
      return { from: focusedGame.lastMove.slice(0, 2), to: focusedGame.lastMove.slice(2, 4) };
    }
    if (playedMoves.length > 0) {
      const last = playedMoves[playedMoves.length - 1];
      return { from: last.from, to: last.to };
    }
    return null;
  }, [activeVariation, activeVariationMove, isViewingHistory, matchedPgnGame, effectiveHistoryIndex, playedMoves, focusedGame?.lastMove]);

  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
      if (!focusedGame) return false;

      const isCurrentlyInVariation = variation && variation.gameId === focusedGame.id;
      const baseFen = isCurrentlyInVariation ? variation.baseFen : displayedFen || baseLiveFen;
      const currentFen = isCurrentlyInVariation
        ? variation.cursor >= 0
          ? variation.moves[variation.cursor].fen
          : variation.baseFen
        : displayedFen || baseLiveFen;

      try {
        const chess = new Chess(normalizeFen(currentFen));
        const move = chess.move({
          from,
          to,
          promotion: promotion || 'q',
        });
        if (!move) return false;

        const nextMove: VariationMove = {
          fen: chess.fen(),
          san: move.san,
          from: move.from,
          to: move.to,
        };

        if (!isCurrentlyInVariation) {
          setVariation({
            gameId: focusedGame.id,
            baseFen,
            moves: [nextMove],
            cursor: 0,
          });
        } else {
          const nextMoves = [...variation.moves.slice(0, variation.cursor + 1), nextMove];
          setVariation({
            ...variation,
            moves: nextMoves,
            cursor: nextMoves.length - 1,
          });
        }
        return true;
      } catch {
        return false;
      }
    },
    [focusedGame, variation, displayedFen, baseLiveFen]
  );

  // Jump into a local variation by playing moves from an engine candidate line
  const handleJumpToEngineLine = useCallback(
    (line: EngineLine) => {
      if (!focusedGame || !displayedFen || line.pv.length === 0) return;
      try {
        const startFen = normalizeFen(displayedFen);
        const chess = new Chess(startFen);
        const built: VariationMove[] = [];
        for (const uci of line.pv.slice(0, 6)) {
          if (uci.length < 4) break;
          const mv = chess.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
          });
          if (!mv) break;
          built.push({ fen: chess.fen(), san: mv.san, from: mv.from, to: mv.to });
        }
        if (built.length === 0) return;

        setVariation({
          gameId: focusedGame.id,
          baseFen: startFen,
          moves: built,
          cursor: 0,
        });
      } catch {
        // Ignore invalid PV lines gracefully
      }
    },
    [focusedGame, displayedFen]
  );

  // Real Engine Analysis: Cloud Eval fast-path + Stockfish 19 WASM MultiPV 3
  useEffect(() => {
    const seq = ++engineSeqRef.current;
    cloudAbortRef.current?.abort();
    cloudAbortRef.current = null;

    if (!engineEnabled || !focusedGame || !displayedFen) {
      engineRef.current?.stop();
      setEngineLines([]);
      setEngineLoading(false);
      setEngineError(null);
      return;
    }

    const targetFen = normalizeFen(displayedFen);
    setEngineLoading(true);
    setEngineError(null);
    setEngineLines([]);

    const controller = new AbortController();
    cloudAbortRef.current = controller;
    let receivedWasmLines = false;

    // 1. Fast-path: Lichess Cloud Eval (depth-cached MultiPV 3)
    void fetchLichessCloudEval(targetFen, { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted || engineSeqRef.current !== seq || receivedWasmLines) return;
      if (!res?.pvs?.length) return;

      const cloudLines: EngineLine[] = res.pvs.slice(0, 3).map((pv, i) => {
        const uciMoves = pv.moves ? pv.moves.trim().split(/\s+/).filter(Boolean).slice(0, 8) : [];
        let sanPv: string[] = [];
        try {
          sanPv = uciLineToSan(targetFen, uciMoves);
        } catch {
          sanPv = uciMoves;
        }
        return {
          multipv: i + 1,
          depth: res.depth || 0,
          nodes: 0,
          nps: 0,
          scoreCp: typeof pv.cp === 'number' ? pv.cp : null,
          scoreMate: typeof pv.mate === 'number' ? pv.mate : null,
          pv: uciMoves,
          sanPv: sanPv.length > 0 ? sanPv : uciMoves,
        };
      });

      setEngineLines(cloudLines);
      setEngineLoading(false);

      const pv0 = cloudLines[0];
      const plyPos = currentEvalPlyPosRef.current;
      if (
        pv0 &&
        plyPos !== null &&
        focusedGame?.id &&
        (pv0.scoreCp !== null || pv0.scoreMate !== null)
      ) {
        recordPositionEval(
          focusedGame.id,
          plyPos,
          {
            cp: pv0.scoreCp ?? 0,
            mate: pv0.scoreMate ?? null,
            bestUci: pv0.pv[0],
            depth: pv0.depth || 20,
          },
          playedMovesRef.current
        );
      }
    });

    // 2. Local Stockfish 19 WASM analysis (refines or provides fallback when uncached)
    if (!engineRef.current) {
      engineRef.current = new StockfishEngine();
    }

    void engineRef.current
      .analyzePosition(targetFen, { depth: 16, multiPv: 3 }, (lines) => {
        if (engineSeqRef.current !== seq) return;
        receivedWasmLines = true;
        setEngineLines(lines);
        setEngineLoading(false);

        const pv0 = lines[0];
        const plyPos = currentEvalPlyPosRef.current;
        if (
          pv0 &&
          pv0.depth >= 6 &&
          plyPos !== null &&
          focusedGame?.id &&
          (pv0.scoreCp !== null || pv0.scoreMate !== null)
        ) {
          recordPositionEval(
            focusedGame.id,
            plyPos,
            {
              cp: pv0.scoreCp ?? 0,
              mate: pv0.scoreMate ?? null,
              bestUci: pv0.pv[0],
              depth: pv0.depth,
            },
            playedMovesRef.current
          );
        }
      })
      .catch((err) => {
        if (engineSeqRef.current !== seq) return;
        setEngineLoading(false);
        setEngineError(
          err instanceof Error ? err.message : 'Stockfish engine unavailable.'
        );
      });

    return () => {
      controller.abort();
      if (engineSeqRef.current === seq) {
        engineSeqRef.current += 1;
      }
      engineRef.current?.stop();
    };
  }, [engineEnabled, focusedGame?.id, displayedFen]);

  // Keep latest live move scrolled into view when following live play
  useEffect(() => {
    if (!isViewingHistory && playedMoves.length > 0) {
      moveListEndRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [playedMoves.length, isViewingHistory, focusedGame?.id]);

  // Effective eval bar score: live engine PV1 when ON, quick material when OFF
  const evalDisplay = useMemo(() => {
    if (engineEnabled && engineLines[0]) {
      return {
        cp: engineLines[0].scoreCp,
        mate: engineLines[0].scoreMate,
        depth: engineLines[0].depth,
      };
    }
    return {
      cp: displayedFen ? quickMaterialCp(displayedFen) : 0,
      mate: null,
      depth: null,
    };
  }, [engineEnabled, engineLines, displayedFen]);

  const bestMoveArrow = useMemo(() => {
    if (!engineEnabled || !engineLines[0]?.pv?.[0]) return null;
    const uci = engineLines[0].pv[0];
    if (uci.length < 4) return null;
    return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
  }, [engineEnabled, engineLines]);

  const currentBoardMoveBadge = useMemo<{
    square: string;
    classification: MoveClassification;
  } | null>(() => {
    if (!focusedGame || activeVariation || !matchedPgnGame) return null;
    const idx =
      isViewingHistory && effectiveHistoryIndex !== null
        ? effectiveHistoryIndex
        : playedMoves.length - 1;
    if (idx < 0 || idx >= playedMoves.length) return null;
    const cls = moveBadgesRef.current.get(`${focusedGame.id}:${idx}`);
    if (!cls) return null;
    return { square: playedMoves[idx].to, classification: cls };
  }, [
    focusedGame,
    activeVariation,
    matchedPgnGame,
    isViewingHistory,
    effectiveHistoryIndex,
    playedMoves,
    evalCacheVersion,
  ]);

  const handleCopyPgn = useCallback(async () => {
    const raw = matchedPgnGame?.rawPgn;
    if (!raw) return;

    let ok = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(raw);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = raw;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopiedPgn(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedPgn(false);
        copyTimerRef.current = null;
      }, 1800);
    }
  }, [matchedPgnGame?.rawPgn]);

  const handleShortcutPrev = useCallback(() => {
    if (activeVariation) {
      setVariation((prev) =>
        prev ? { ...prev, cursor: Math.max(-1, prev.cursor - 1) } : null
      );
      return;
    }
    if (playedMoves.length === 0) return;
    setHistoryCursor(Math.max(-1, (effectiveHistoryIndex ?? 0) - 1));
  }, [activeVariation, playedMoves.length, effectiveHistoryIndex]);

  const handleShortcutNext = useCallback(() => {
    if (activeVariation) {
      setVariation((prev) =>
        prev
          ? { ...prev, cursor: Math.min(prev.moves.length - 1, prev.cursor + 1) }
          : null
      );
      return;
    }
    if (playedMoves.length === 0) return;
    const next = (effectiveHistoryIndex ?? -1) + 1;
    setHistoryCursor(next >= playedMoves.length - 1 ? null : next);
  }, [activeVariation, playedMoves.length, effectiveHistoryIndex]);

  const handleShortcutStart = useCallback(() => {
    if (activeVariation) {
      setVariation((prev) => (prev ? { ...prev, cursor: -1 } : null));
      return;
    }
    if (playedMoves.length === 0) return;
    setHistoryCursor(-1);
  }, [activeVariation, playedMoves.length]);

  const handleShortcutEnd = useCallback(() => {
    if (activeVariation) {
      setVariation((prev) =>
        prev ? { ...prev, cursor: prev.moves.length - 1 } : null
      );
      return;
    }
    setHistoryCursor(null);
  }, [activeVariation]);

  const handleShortcutToggleEngine = useCallback(() => {
    setEngineEnabled((v) => !v);
  }, []);

  useChessShortcuts(
    {
      prev: handleShortcutPrev,
      next: handleShortcutNext,
      start: handleShortcutStart,
      end: handleShortcutEnd,
      toggleEngine: handleShortcutToggleEngine,
    },
    Boolean(selected && focusedGame)
  );

  const liveCount = useMemo(
    () => activeItems.filter((i) => i.round?.ongoing).length,
    [activeItems]
  );

  const visibleItems = useMemo(() => {
    if (filter === 'live') return activeItems.filter((i) => i.round?.ongoing);
    if (filter === 'upcoming') return upcomingItems;
    return activeItems;
  }, [filter, activeItems, upcomingItems]);

  const standings = useMemo(() => {
    const map = new Map<
      string,
      { name: string; title?: string; rating?: number; fed?: string; score: number; games: number }
    >();
    for (const g of roundDetail?.games || []) {
      const [w, b] = g.players;
      if (!w || !b) continue;
      if (!map.has(w.name)) {
        map.set(w.name, { name: w.name, title: w.title, rating: w.rating, fed: w.fed, score: 0, games: 0 });
      }
      if (!map.has(b.name)) {
        map.set(b.name, { name: b.name, title: b.title, rating: b.rating, fed: b.fed, score: 0, games: 0 });
      }
      const wr = map.get(w.name)!;
      const br = map.get(b.name)!;
      if (g.status === '1-0') {
        wr.score += 1;
        wr.games += 1;
        br.games += 1;
      } else if (g.status === '0-1') {
        br.score += 1;
        wr.games += 1;
        br.games += 1;
      } else if (g.status === '1/2-1/2') {
        wr.score += 0.5;
        br.score += 0.5;
        wr.games += 1;
        br.games += 1;
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.score - a.score || (b.rating || 0) - (a.rating || 0)
    );
  }, [roundDetail]);

  const staleBanner = (staleError || isOffline) && roundDetail ? (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 bg-amber-900/25 border border-amber-500/35 rounded-xl px-3.5 py-2 text-xs text-amber-200"
    >
      <div className="flex items-center gap-2 min-w-0">
        {isOffline ? (
          <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
        )}
        <span className="truncate">
          Showing last received positions. {getErrorHint(staleError, isOffline)}
        </span>
      </div>
      <button
        onClick={manualRefreshRound}
        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 font-semibold text-amber-100 shrink-0 cursor-pointer flex items-center gap-1"
      >
        <RefreshCw className="w-3 h-3" />
        Retry
      </button>
    </div>
  ) : null;

  if (selected && focusedGame) {
    const games = roundDetail?.games || [];
    const idx = games.findIndex((g) => g.id === focusedGame.id);
    const [w, b] = focusedGame.players;
    const isLive = focusedGame.status === '*';
    const turn = getFenTurn(focusedGame.fen);
    const inVariation = activeVariation !== null;
    const liveAdvanced = inVariation && activeVariation.baseFen !== baseLiveFen;

    // Pair played moves into [moveNumber, whiteMove?, blackMove?] rows for crisp display
    const moveRows: Array<{
      moveNumber: number;
      white?: { move: PlayedMove; index: number };
      black?: { move: PlayedMove; index: number };
    }> = [];
    for (let i = 0; i < playedMoves.length; i++) {
      const mv = playedMoves[i];
      const existing = moveRows[moveRows.length - 1];
      if (mv.color === 'w' || !existing || existing.moveNumber !== mv.moveNumber) {
        moveRows.push({
          moveNumber: mv.moveNumber,
          white: mv.color === 'w' ? { move: mv, index: i } : undefined,
          black: mv.color === 'b' ? { move: mv, index: i } : undefined,
        });
      } else {
        existing.black = { move: mv, index: i };
      }
    }

    return (
      <div className="w-full min-w-0 max-w-[1240px] mx-auto px-4 py-4 flex flex-col gap-4">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setFocusedGameId(null)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              ← Round
            </button>
            <span className="text-xs font-bold text-white truncate">{selected.tour.name}</span>
            {isLive && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 shrink-0">
                ● LIVE
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!matchedPgnGame}
              onClick={() => void handleCopyPgn()}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 border border-white/10 text-[11px] font-semibold text-slate-200 flex items-center gap-1 cursor-pointer transition"
              title="Copy game PGN to clipboard"
            >
              {copiedPgn ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy PGN
                </>
              )}
            </button>
            {onOpenPgn && (
              <button
                type="button"
                disabled={!matchedPgnGame}
                onClick={() => matchedPgnGame && onOpenPgn(matchedPgnGame.rawPgn)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-35 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 flex items-center gap-1 cursor-pointer transition"
                title="Open this game in full Review / Analysis"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Review Game
              </button>
            )}
            <button
              onClick={() => setShowEvalBar((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                showEvalBar
                  ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-800 text-slate-300 border-white/10 hover:text-white'
              }`}
              title="Toggle evaluation bar"
            >
              Eval
            </button>
            <button
              disabled={idx <= 0}
              onClick={() => idx > 0 && setFocusedGameId(games[idx - 1].id)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
              title="Previous board"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono text-slate-300">
              Board {idx + 1}/{games.length}
            </span>
            <button
              disabled={idx < 0 || idx >= games.length - 1}
              onClick={() => idx >= 0 && idx < games.length - 1 && setFocusedGameId(games[idx + 1].id)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
              title="Next board"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {staleBanner}

        {/* Independent local variation banner */}
        {inVariation && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-900/25 border border-sky-500/40 rounded-xl px-3.5 py-2 text-xs text-sky-100">
            <div className="flex items-center gap-2 min-w-0">
              <GitBranch className="w-4 h-4 text-sky-300 shrink-0" />
              <span className="font-semibold">Local variation</span>
              <span className="text-sky-300/90 text-[11px] truncate">
                {liveAdvanced
                  ? 'Live game updated — your analysis branch is preserved.'
                  : 'Exploring locally. Moves are never sent to the broadcast.'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                disabled={activeVariation.cursor < 0}
                onClick={() =>
                  setVariation((prev) =>
                    prev ? { ...prev, cursor: Math.max(-1, prev.cursor - 1) } : null
                  )
                }
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
                title="Previous variation move"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                disabled={activeVariation.cursor >= activeVariation.moves.length - 1}
                onClick={() =>
                  setVariation((prev) =>
                    prev
                      ? { ...prev, cursor: Math.min(prev.moves.length - 1, prev.cursor + 1) }
                      : null
                  )
                }
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
                title="Next variation move"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setVariation(null)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Return to live
              </button>
            </div>
          </div>
        )}

        {/* Live Board + Right-Side Info Panel (Lichess-style, stable board width) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex justify-center">
            <div className="w-full max-w-[648px] flex flex-col gap-2">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs mr-7 sm:mr-8">
                <div className="flex items-center gap-1.5 min-w-0">
                  {b?.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[10px] shrink-0">
                      {b.title}
                    </span>
                  )}
                  <span className="font-bold text-white truncate">{b?.name || 'Black'}</span>
                  {b?.rating ? <span className="text-slate-400 font-mono shrink-0">{b.rating}</span> : null}
                  {b?.fed ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] shrink-0">
                      {b.fed}
                    </span>
                  ) : null}
                </div>
                <ClockDisplay
                  baseClockCs={b?.clock}
                  fetchedAt={fetchedAt}
                  isRunning={isLive && turn === 'b'}
                  className={`font-mono text-sm px-2 py-0.5 rounded font-bold shrink-0 ${
                    isLive && turn === 'b' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-300'
                  }`}
                />
              </div>

              {/* Reserved EvalBar slot keeps board width identical whether EvalBar is shown or hidden */}
              <div className="flex items-stretch gap-2 w-full">
                <div className="flex-1 min-w-0 aspect-square">
                  <ChessBoard
                    fen={displayedFen}
                    orientation="w"
                    theme="classic"
                    pieceTheme="cburnett"
                    interactive={true}
                    allowedColor="both"
                    lastMove={displayedLastMove}
                    bestMoveArrow={bestMoveArrow}
                    moveBadge={currentBoardMoveBadge}
                    gameResult={
                      !inVariation &&
                      !isViewingHistory &&
                      (focusedGame.status === '1-0' ||
                        focusedGame.status === '0-1' ||
                        focusedGame.status === '1/2-1/2')
                        ? { result: focusedGame.status, reason: focusedGame.status }
                        : null
                    }
                    onMove={handleBoardMove}
                  />
                </div>
                <div
                  className={`w-5 sm:w-6 shrink-0 flex transition-opacity ${
                    showEvalBar ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                  aria-hidden={!showEvalBar}
                >
                  <EvalBar scoreCp={evalDisplay.cp} scoreMate={evalDisplay.mate} orientation="w" />
                </div>
              </div>

              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs mr-7 sm:mr-8">
                <div className="flex items-center gap-1.5 min-w-0">
                  {w?.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[10px] shrink-0">
                      {w.title}
                    </span>
                  )}
                  <span className="font-bold text-white truncate">{w?.name || 'White'}</span>
                  {w?.rating ? <span className="text-slate-400 font-mono shrink-0">{w.rating}</span> : null}
                  {w?.fed ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] shrink-0">
                      {w.fed}
                    </span>
                  ) : null}
                </div>
                <ClockDisplay
                  baseClockCs={w?.clock}
                  fetchedAt={fetchedAt}
                  isRunning={isLive && turn === 'w'}
                  className={`font-mono text-sm px-2 py-0.5 rounded font-bold shrink-0 ${
                    isLive && turn === 'w' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-300'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Right-Side Info Panel */}
          <div className="lg:col-span-4 flex flex-col gap-3">
            {/* Evaluation & Engine Control Card */}
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Cpu className={`w-4 h-4 shrink-0 ${engineEnabled ? 'text-emerald-400' : 'text-slate-400'}`} />
                  <span className="font-bold text-white truncate">
                    {inVariation ? 'Variation Evaluation' : 'Evaluation'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {engineEnabled && evalDisplay.depth !== null && evalDisplay.depth > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                      d{evalDisplay.depth}
                    </span>
                  )}
                  <span className="font-mono text-sm font-extrabold text-emerald-400 tabular-nums">
                    {formatEvalScore(evalDisplay.cp, evalDisplay.mate)}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={engineEnabled}
                    aria-label="Toggle chess engine"
                    onClick={() => setEngineEnabled((v) => !v)}
                    style={{ minHeight: 24, height: 24, width: 44, padding: 2 }}
                    className={`relative inline-flex items-center rounded-full border transition-colors cursor-pointer shrink-0 ${
                      engineEnabled
                        ? 'bg-emerald-500 border-emerald-400/70'
                        : 'bg-slate-700/90 border-white/15 hover:bg-slate-600/90'
                    }`}
                    title={engineEnabled ? 'Turn engine off' : 'Turn engine on'}
                  >
                    <span
                      style={{ width: 18, height: 18 }}
                      className={`inline-block transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
                        engineEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Engine MultiPV Top 3 Candidate Lines */}
              {engineEnabled && (
                <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
                  {engineLoading && engineLines.length === 0 ? (
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 py-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />
                      <span>Analyzing position…</span>
                    </div>
                  ) : engineLines.length > 0 ? (
                    engineLines.slice(0, 3).map((line) => {
                      const scoreText = formatEvalScore(line.scoreCp, line.scoreMate);
                      const moveText = (line.sanPv.length > 0 ? line.sanPv : line.pv)
                        .slice(0, 6)
                        .join(' ');
                      return (
                        <button
                          key={line.multipv}
                          type="button"
                          onClick={() => handleJumpToEngineLine(line)}
                          className="w-full text-left px-2 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-white/5 hover:border-emerald-500/40 flex items-baseline gap-2 cursor-pointer transition"
                          title="Click to explore this engine line locally"
                        >
                          <span className="font-mono font-bold text-emerald-400 text-[11px] shrink-0 w-10 tabular-nums">
                            {scoreText}
                          </span>
                          <span className="font-mono text-[11px] text-slate-200 truncate flex-1">
                            {moveText}
                          </span>
                        </button>
                      );
                    })
                  ) : engineError ? (
                    <div className="text-[11px] text-amber-300/90 py-0.5">{engineError}</div>
                  ) : (
                    <div className="text-[11px] text-slate-400 py-0.5">No candidate lines.</div>
                  )}
                </div>
              )}

              {/* Local variation moves */}
              {inVariation && activeVariation.moves.length > 0 && (
                <div className="border-t border-white/10 pt-2 flex flex-wrap gap-1">
                  {activeVariation.moves.map((m, i) => (
                    <button
                      key={`${i}-${m.san}`}
                      onClick={() => setVariation((prev) => (prev ? { ...prev, cursor: i } : null))}
                      className={`px-1.5 py-0.5 rounded font-mono text-[11px] cursor-pointer ${
                        i === activeVariation.cursor
                          ? 'bg-sky-500/30 text-sky-100 font-bold'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {m.san}
                    </button>
                  ))}
                </div>
              )}

              <div className="border-t border-white/10 pt-2.5 flex flex-col gap-1 text-[11px] text-slate-300">
                <div className="font-semibold text-white">{selected.round.name}</div>
                {selected.tour.info?.format && <div>Format: {selected.tour.info.format}</div>}
                {selected.tour.info?.tc && <div>Time control: {selected.tour.info.tc}</div>}
                {selected.tour.info?.location && <div>Location: {selected.tour.info.location}</div>}
              </div>
              <div className="border-t border-white/10 pt-2.5 flex flex-col gap-1.5 text-[11px]">
                <div className="text-slate-400">
                  White: <strong className="text-white">{w?.name}</strong>
                  {w?.team ? ` · ${w.team}` : ''}
                </div>
                <div className="text-slate-400">
                  Black: <strong className="text-white">{b?.name}</strong>
                  {b?.team ? ` · ${b.team}` : ''}
                </div>
              </div>
              <p className="text-[11px] text-slate-500 pt-1">
                Tip: drag or click pieces on the board to explore your own local lines.
              </p>
            </div>

            {/* Played Moves List with Prev/Next/Live navigation */}
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-white">Moves ({playedMoves.length})</span>
                  {autoTagging && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] text-emerald-400/90 font-medium"
                      title="Auto-tagging played moves via Lichess Cloud Eval"
                    >
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      Auto-tagging
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={playedMoves.length === 0 || effectiveHistoryIndex === -1}
                    onClick={() => {
                      setVariation(null);
                      setHistoryCursor(-1);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
                    title="Start position"
                  >
                    <ChevronsLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      playedMoves.length === 0 ||
                      effectiveHistoryIndex === null ||
                      effectiveHistoryIndex < 0
                    }
                    onClick={() => {
                      setVariation(null);
                      setHistoryCursor(Math.max(-1, (effectiveHistoryIndex ?? 0) - 1));
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
                    title="Previous move"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      playedMoves.length === 0 ||
                      effectiveHistoryIndex === null ||
                      effectiveHistoryIndex >= playedMoves.length - 1
                    }
                    onClick={() => {
                      setVariation(null);
                      const next = (effectiveHistoryIndex ?? -1) + 1;
                      setHistoryCursor(next >= playedMoves.length - 1 ? null : next);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-white cursor-pointer"
                    title="Next move"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!isViewingHistory && !inVariation}
                    onClick={() => {
                      setVariation(null);
                      setHistoryCursor(null);
                    }}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-[10px] font-bold text-white cursor-pointer flex items-center gap-0.5"
                    title="Jump to latest live move"
                  >
                    <ChevronsRight className="w-3 h-3" />
                    Live
                  </button>
                </div>
              </div>

              {moveRows.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-3 text-center">
                  No move history published for this game yet.
                </div>
              ) : (
                <div className="max-h-[210px] overflow-y-auto flex flex-col gap-0.5 pr-1">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[2rem_1fr_1fr] items-center text-xs font-mono"
                    >
                      <span className="text-slate-500 text-[11px]">{row.moveNumber}.</span>
                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVariation(null);
                            setHistoryCursor(
                              row.white!.index >= playedMoves.length - 1
                                ? null
                                : row.white!.index
                            );
                          }}
                          className={`text-left px-2 py-0.5 rounded cursor-pointer transition flex items-center justify-between gap-1 ${
                            !inVariation && effectiveHistoryIndex === row.white.index
                              ? 'bg-emerald-600/35 text-emerald-100 font-bold'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{row.white.move.san}</span>
                          {renderMoveListBadge(
                            moveBadgesRef.current.get(`${focusedGame.id}:${row.white.index}`)
                          )}
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 text-slate-600">…</span>
                      )}
                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVariation(null);
                            setHistoryCursor(
                              row.black!.index >= playedMoves.length - 1
                                ? null
                                : row.black!.index
                            );
                          }}
                          className={`text-left px-2 py-0.5 rounded cursor-pointer transition flex items-center justify-between gap-1 ${
                            !inVariation && effectiveHistoryIndex === row.black.index
                              ? 'bg-emerald-600/35 text-emerald-100 font-bold'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{row.black.move.san}</span>
                          {renderMoveListBadge(
                            moveBadgesRef.current.get(`${focusedGame.id}:${row.black.index}`)
                          )}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                  <div ref={moveListEndRef} />
                </div>
              )}
            </div>

            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-3 flex flex-col gap-1.5 max-h-[340px] overflow-y-auto">
              <div className="text-xs font-bold text-white px-1 pb-1 border-b border-white/10">
                Round Boards ({games.length})
              </div>
              {games.map((g, i) => (
                <button
                  key={g.id}
                  onClick={() => setFocusedGameId(g.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-[11px] flex items-center justify-between gap-2 cursor-pointer transition ${
                    g.id === focusedGame.id
                      ? 'bg-emerald-600/25 text-white border border-emerald-500/40'
                      : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
                  }`}
                >
                  <span className="truncate">
                    <span className="text-slate-500 font-mono mr-1.5">{i + 1}.</span>
                    {g.players[0]?.name} – {g.players[1]?.name}
                  </span>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      g.status === '*' ? 'text-red-300' : 'text-emerald-400'
                    }`}
                  >
                    {g.status === '*' ? '●' : g.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Other Live Boards Strip at Bottom */}
        <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
          <div className="text-xs font-bold text-slate-300">Other Boards ({games.length})</div>
          <div className="fw-no-scrollbar flex gap-2.5 overflow-x-auto pb-2">
            {games.map((g) => {
              const active = g.id === focusedGame.id;
              return (
                <button
                  key={g.id}
                  onClick={() => setFocusedGameId(g.id)}
                  className={`w-40 shrink-0 text-left rounded-xl p-2 border flex flex-col gap-1.5 cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600/20 border-emerald-400'
                      : 'bg-slate-900/80 border-white/10 hover:border-emerald-500/40'
                  }`}
                >
                  <div className="text-[10px] font-semibold text-white truncate">
                    {g.players[1]?.name}
                  </div>
                  <MiniBoard fen={g.fen} lastMove={g.lastMove} />
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="font-semibold text-white truncate">{g.players[0]?.name}</span>
                    <span className="font-mono text-emerald-300 shrink-0">
                      {g.status === '*' ? '●' : g.status}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (selected) {
    const games = roundDetail?.games || [];
    const ongoing = selected.round.ongoing || roundDetail?.round?.ongoing;

    return (
      <div className="w-full min-w-0 max-w-[1240px] mx-auto px-4 py-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-white/10 rounded-2xl p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-white truncate">{selected.tour.name}</h2>
              {ongoing && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 flex items-center gap-1 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                  LIVE
                </span>
              )}
            </div>
            <p className="text-xs text-emerald-400 mt-0.5">
              {selected.round.name}
              {selected.tour.info?.tc ? ` · ${selected.tour.info.tc}` : ''}
              {selected.tour.info?.location ? ` · ${selected.tour.info.location}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRound ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={() => {
                stopRoundPolling();
                setSelected(null);
                setRoundDetail(null);
                setFocusedGameId(null);
                setRoundError(null);
                setStaleError(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
            >
              ← All Tournaments
            </button>
          </div>
        </div>

        <div className="flex w-full sm:w-auto sm:inline-flex bg-slate-900 p-1 rounded-xl border border-white/10 gap-1">
          {([
            ['boards', 'Live Boards', LayoutGrid],
            ['pairings', 'Pairings', Clock],
            ['standings', 'Standings', ListOrdered],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                subTab === id ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {staleBanner}

        {roundError && !roundDetail && (
          <div
            role="alert"
            className="bg-red-900/25 border border-red-500/35 rounded-xl px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span>{getErrorHint(roundError, isOffline)}</span>
            <button
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 font-semibold text-red-100 cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {loadingRound && !roundDetail ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            Loading live boards…
          </div>
        ) : !roundDetail && roundError ? null : games.length === 0 ? (
          <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-3">
            <span>No live boards published for this round yet. Check back shortly or refresh.</span>
            <button
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        ) : subTab === 'boards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {games.map((g) => {
              const [w, b] = g.players;
              const isLive = g.status === '*';
              const turn = getFenTurn(g.fen);
              return (
                <button
                  key={g.id}
                  onClick={() => setFocusedGameId(g.id)}
                  className="text-left bg-slate-900/80 hover:bg-slate-800/80 border border-white/10 hover:border-emerald-500/40 rounded-2xl p-3 flex flex-col gap-2 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold text-white">
                      {b?.title ? <span className="text-amber-300 mr-1">{b.title}</span> : null}
                      {b?.name || 'Black'}
                      {b?.rating ? <span className="text-slate-400 ml-1">{b.rating}</span> : null}
                    </span>
                    <ClockDisplay
                      baseClockCs={b?.clock}
                      fetchedAt={fetchedAt}
                      isRunning={isLive && turn === 'b'}
                      className={`font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        isLive && turn === 'b'
                          ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                          : 'text-slate-300'
                      }`}
                    />
                  </div>

                  <MiniBoard fen={g.fen} lastMove={g.lastMove} />

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold text-white">
                      {w?.title ? <span className="text-amber-300 mr-1">{w.title}</span> : null}
                      {w?.name || 'White'}
                      {w?.rating ? <span className="text-slate-400 ml-1">{w.rating}</span> : null}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {typeof w?.clock === 'number' && (
                        <ClockDisplay
                          baseClockCs={w.clock}
                          fetchedAt={fetchedAt}
                          isRunning={isLive && turn === 'w'}
                          className={`font-mono px-1.5 py-0.5 rounded ${
                            isLive && turn === 'w'
                              ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                              : 'text-slate-300'
                          }`}
                        />
                      )}
                      <span
                        className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                          isLive ? 'bg-red-500/20 text-red-300' : 'bg-slate-800 text-emerald-300'
                        }`}
                      >
                        {isLive ? 'LIVE' : g.status}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : subTab === 'pairings' ? (
          <div className="bg-slate-900/80 border border-white/10 rounded-2xl overflow-hidden">
            {games.map((g, idx) => {
              const [w, b] = g.players;
              return (
                <button
                  key={g.id}
                  onClick={() => setFocusedGameId(g.id)}
                  className="w-full text-left px-4 py-3 border-b last:border-b-0 border-white/5 hover:bg-slate-800/70 flex items-center justify-between gap-3 text-xs cursor-pointer transition"
                >
                  <span className="w-6 text-slate-500 font-mono shrink-0">{idx + 1}</span>
                  <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    <span className="truncate text-white font-semibold">
                      {w?.title ? <span className="text-amber-300 mr-1">{w.title}</span> : null}
                      {w?.name}{' '}
                      {w?.rating ? (
                        <span className="text-slate-400 font-normal">({w.rating})</span>
                      ) : null}
                    </span>
                    <span className="truncate text-white font-semibold">
                      {b?.title ? <span className="text-amber-300 mr-1">{b.title}</span> : null}
                      {b?.name}{' '}
                      {b?.rating ? (
                        <span className="text-slate-400 font-normal">({b.rating})</span>
                      ) : null}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-bold px-2 py-0.5 rounded shrink-0 ${
                      g.status === '*' ? 'bg-red-500/20 text-red-300' : 'bg-slate-800 text-emerald-300'
                    }`}
                  >
                    {g.status === '*' ? 'LIVE' : g.status}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="bg-slate-900/80 border border-white/10 rounded-2xl overflow-hidden">
            <div className="grid grid-cols-[2.5rem_1fr_4rem_4rem] px-4 py-2.5 border-b border-white/10 text-[11px] font-bold text-slate-400">
              <span>#</span>
              <span>Player</span>
              <span className="text-right">Rating</span>
              <span className="text-right">Score</span>
            </div>
            {standings.map((p, idx) => (
              <div
                key={p.name}
                className="grid grid-cols-[2.5rem_1fr_4rem_4rem] px-4 py-2.5 border-b last:border-b-0 border-white/5 text-xs items-center"
              >
                <span className="font-mono text-slate-400">{idx + 1}</span>
                <span className="truncate text-white font-semibold">
                  {p.title ? <span className="text-amber-300 mr-1">{p.title}</span> : null}
                  {p.name}
                  {p.fed ? <span className="text-slate-500 ml-1.5 text-[10px]">{p.fed}</span> : null}
                </span>
                <span className="text-right font-mono text-slate-300">{p.rating || '—'}</span>
                <span className="text-right font-mono font-bold text-emerald-400">
                  {p.score}/{p.games}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-emerald-400" />
            Broadcasts
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Live boards, pairings &amp; standings from official tournaments.
          </p>
        </div>

        <button
          onClick={() => void loadTop()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {isOffline && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 bg-amber-900/25 border border-amber-500/35 rounded-xl px-4 py-2.5 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
            <span>You appear to be offline. Broadcast lists require an internet connection.</span>
          </div>
          <button
            onClick={() => void loadTop()}
            className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 font-semibold text-amber-100 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="fw-broadcast-tabs flex w-full sm:w-auto sm:inline-flex bg-slate-900 p-1 rounded-xl border border-white/10 gap-1">
        <button
          onClick={() => setFilter('live')}
          aria-pressed={filter === 'live'}
          className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
            filter === 'live' ? 'bg-red-600/90 text-white shadow' : 'text-slate-300 hover:text-white'
          }`}
        >
          ● Live ({liveCount})
        </button>
        <button
          onClick={() => setFilter('active')}
          aria-pressed={filter === 'active'}
          className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
            filter === 'active' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
          }`}
        >
          Active ({activeItems.length})
        </button>
        <button
          onClick={() => setFilter('upcoming')}
          aria-pressed={filter === 'upcoming'}
          className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
            filter === 'upcoming' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
          }`}
        >
          Upcoming ({upcomingItems.length})
        </button>
      </div>

      {topError && (
        <div
          role="alert"
          className="bg-red-900/25 border border-red-500/35 rounded-xl px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{getErrorHint(topError, isOffline)}</span>
          <button
            onClick={() => void loadTop()}
            className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 font-semibold text-red-100 cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          Loading tournaments…
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-3">
          <span>
            {filter === 'upcoming'
              ? 'No upcoming tournaments are currently listed.'
              : 'No tournaments in this view right now.'}
          </span>
          <button
            onClick={() => void loadTop()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleItems.map((item) => {
            const isLive = Boolean(item.round?.ongoing);
            const meta = [item.tour.info?.location, item.tour.info?.tc].filter(Boolean).join(' · ');
            return (
              <button
                key={`${item.tour.id}-${item.round.id}`}
                onClick={() => {
                  setSubTab('boards');
                  setFocusedGameId(null);
                  setRoundError(null);
                  setStaleError(null);
                  setSelected(item);
                }}
                className="text-left bg-slate-900/80 hover:bg-slate-800/80 border border-white/10 hover:border-emerald-500/40 rounded-2xl p-4 flex flex-col gap-2 cursor-pointer transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                    <Trophy className="w-4 h-4" />
                  </div>
                  {isLive && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                      LIVE
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-white leading-snug">{item.tour.name}</div>
                <div className="text-xs text-emerald-300 font-semibold">{item.round.name}</div>
                {meta && <div className="text-[11px] text-slate-400 truncate">{meta}</div>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
