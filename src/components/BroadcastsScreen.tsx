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
  Trophy,
  Volume2,
  VolumeX,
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
import { computeCapturedAndMaterial } from '../utils/material';
import { soundEngine } from '../utils/sound';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { useChessShortcuts } from '../hooks/useChessShortcuts';
import { buildBroadcastPath, parseBroadcastPath } from '../utils/routes';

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
const POLL_FOCUSED_MS = 4500;
const POLL_ROUND_MS = 8000;
const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

type ParsedPieceCell = { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' } | null;

/**
 * Single-pass direct FEN parser for MiniBoard: returns 8x8 piece grid + material score
 * without constructing a chess.js instance.
 */
function parseFenBoardAndMaterial(fen: string): { board: ParsedPieceCell[][]; materialCp: number } {
  const placement = (fen || STARTING_FEN).trim().split(/\s+/)[0] || '';
  const ranks = placement.split('/');
  const board: ParsedPieceCell[][] = [];
  let materialCp = 0;

  for (let r = 0; r < 8; r++) {
    const row: ParsedPieceCell[] = [];
    const rankStr = ranks[r] || '';
    for (let i = 0; i < rankStr.length && row.length < 8; i++) {
      const ch = rankStr[i];
      const code = ch.charCodeAt(0);
      if (code >= 49 && code <= 56) {
        const emptyCount = code - 48;
        for (let k = 0; k < emptyCount && row.length < 8; k++) {
          row.push(null);
        }
      } else {
        const lower = ch.toLowerCase();
        if (lower === 'p' || lower === 'n' || lower === 'b' || lower === 'r' || lower === 'q' || lower === 'k') {
          const color: 'w' | 'b' = ch === lower ? 'b' : 'w';
          row.push({ type: lower, color });
          materialCp += color === 'w' ? MAT_VAL[lower] : -MAT_VAL[lower];
        }
      }
    }
    while (row.length < 8) row.push(null);
    board.push(row);
  }
  return { board, materialCp };
}

function computeRoundSignature(detail: BroadcastRoundDetail): string {
  return detail.games
    .map(
      (g) =>
        `${g.id}:${g.fen}:${g.status}:${g.lastMove || ''}:${g.players[0]?.clock ?? ''}:${g.players[1]?.clock ?? ''}`
    )
    .join('|');
}

// Single shared 1s clock ticker so all live ClockDisplay instances tick in lockstep.
const clockListeners = new Set<() => void>();
let sharedClockTimer: number | null = null;
let sharedClockNow = Date.now();

function startSharedClockTimer() {
  if (sharedClockTimer !== null) return;
  sharedClockNow = Date.now();
  sharedClockTimer = window.setInterval(() => {
    sharedClockNow = Date.now();
    clockListeners.forEach((fn) => fn());
  }, 1000);
}

function stopSharedClockTimerIfIdle() {
  if (clockListeners.size === 0 && sharedClockTimer !== null) {
    window.clearInterval(sharedClockTimer);
    sharedClockTimer = null;
  }
}

function useClockTick(enabled: boolean): number {
  const [tick, setTick] = useState(() => sharedClockNow);

  useEffect(() => {
    if (!enabled) return;
    const listener = () => setTick(sharedClockNow);
    clockListeners.add(listener);
    startSharedClockTimer();
    setTick(Date.now());
    return () => {
      clockListeners.delete(listener);
      stopSharedClockTimerIfIdle();
    };
  }, [enabled]);

  return tick;
}

function playMoveSound(san?: string, fen?: string) {
  if (!soundEngine.enabled) return;
  if (san) {
    if (san.includes('#')) {
      soundEngine.playCheckmate();
      return;
    }
    if (san.includes('+')) {
      soundEngine.playCheck();
      return;
    }
    if (san.includes('O-O')) {
      soundEngine.playCastle();
      return;
    }
    if (san.includes('x')) {
      soundEngine.playCapture();
      return;
    }
    soundEngine.playMove();
    return;
  }
  if (fen) {
    try {
      const chess = new Chess(normalizeFen(fen));
      if (chess.isCheckmate()) {
        soundEngine.playCheckmate();
        return;
      }
      if (chess.isCheck()) {
        soundEngine.playCheck();
        return;
      }
    } catch {
      // Fall through to generic move sound
    }
  }
  soundEngine.playMove();
}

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
 * Isolated ticking clock component backed by one shared 1s timer so all live clocks tick in lockstep.
 */
const ClockDisplay = React.memo<ClockDisplayProps>(
  ({ baseClockCs, fetchedAt, isRunning, className }) => {
    const hasClock = typeof baseClockCs === 'number' && Number.isFinite(baseClockCs);
    const now = useClockTick(isRunning && hasClock);

    const displayCs = useMemo(() => {
      if (!hasClock) return undefined;
      if (!isRunning) return Math.max(0, baseClockCs!);
      const elapsedCs = Math.max(0, Math.floor((now - fetchedAt) / 10));
      return Math.max(0, baseClockCs! - elapsedCs);
    }, [baseClockCs, fetchedAt, hasClock, isRunning, now]);

    return <span className={className}>{formatClockCs(displayCs)}</span>;
  }
);
ClockDisplay.displayName = 'ClockDisplay';

const MiniBoard = React.memo<{ fen: string; lastMove?: string }>(({ fen, lastMove }) => {
  const { board, materialCp } = useMemo(() => parseFenBoardAndMaterial(fen), [fen]);
  const whitePct = Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.004 * materialCp)) - 1)));
  const from = lastMove && lastMove.length >= 4 ? lastMove.slice(0, 2) : null;
  const to = lastMove && lastMove.length >= 4 ? lastMove.slice(2, 4) : null;

  return (
    <div className="flex items-stretch gap-1 w-full">
      <div
        className="relative grid grid-cols-8 grid-rows-8 flex-1 aspect-square rounded-lg overflow-hidden ring-1 ring-[var(--line)]"
        style={{ backgroundColor: 'var(--surface-inset)' }}
      >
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
                      disableShadow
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => soundEngine.enabled);

  // Live Engine On/Off state (ON by default; Cloud Eval fast-path + Stockfish 19 WASM)
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Live move classification caches (real engine / cloud evals only)
  const [evalCacheVersion, setEvalCacheVersion] = useState(0);
  const [autoTagging, setAutoTagging] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [copyError, setCopyError] = useState(false);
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
  const lastRawPgnRef = useRef<string>('');
  const lastRoundSigRef = useRef<string>('');
  const engineRef = useRef<StockfishEngine | null>(null);
  const engineSeqRef = useRef<number>(0);
  const moveListContainerRef = useRef<HTMLDivElement | null>(null);
  const focusedGameIdRef = useRef<string | null>(null);
  const prevLiveMoveRef = useRef<{
    gameId: string;
    lastMove: string;
    moveCount: number;
    fen: string;
    playedLastMove: string;
  } | null>(null);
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

  const restoredUrlRef = useRef(false);
  const initialUrlParams = useMemo(() => {
    if (typeof window === 'undefined') return { round: null as string | null, board: null as string | null };
    const fromPath = parseBroadcastPath(window.location.pathname);
    const params = new URLSearchParams(window.location.search);
    return {
      round: fromPath.roundId || params.get('round'),
      board: fromPath.boardId || params.get('board'),
    };
  }, []);

  // Sync clean Lichess/Chess.com-style path URLs: /broadcasts/<tour-slug>/<roundId>/<boardId>
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!restoredUrlRef.current && (initialUrlParams.round || initialUrlParams.board)) return;
    const desiredPath = buildBroadcastPath(
      selected?.tour?.name,
      selected?.round?.id,
      selected?.round?.id ? focusedGameId : null,
    );
    const url = new URL(window.location.href);
    url.searchParams.delete('tour');
    url.searchParams.delete('round');
    url.searchParams.delete('board');
    const nextUrl = `${desiredPath}${url.search}${url.hash}`;
    const currUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currUrl) {
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  }, [selected, focusedGameId, initialUrlParams.round, initialUrlParams.board]);

  // Restore exact tournament round & focused board on initial mount from URL query params
  useEffect(() => {
    if (restoredUrlRef.current) return;
    if (!initialUrlParams.round) {
      restoredUrlRef.current = true;
      return;
    }
    const all = [...activeItems, ...upcomingItems];
    if (all.length === 0) return;
    const match = all.find((item) => item.round?.id === initialUrlParams.round);
    restoredUrlRef.current = true;
    if (match) {
      setSelected(match);
      if (initialUrlParams.board) {
        setFocusedGameId(initialUrlParams.board);
      }
    }
  }, [activeItems, upcomingItems, initialUrlParams.round, initialUrlParams.board]);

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
    if (pgnText === lastRawPgnRef.current) return;

    const parsed = parseRoundPgnGames(pgnText);
    if (parsed.length > 0) {
      lastRawPgnRef.current = pgnText;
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
        const nextSig = computeRoundSignature(res.data);
        if (nextSig !== lastRoundSigRef.current) {
          lastRoundSigRef.current = nextSig;
          setRoundDetail(res.data);
          setFetchedAt(Date.now());
        }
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
    [fetchRoundPgnSilent]
  );

  // Adaptive polling interval: 4.5s focused on a live board, 8s on round grid
  const getPollIntervalMs = useCallback(() => {
    return focusedGameIdRef.current ? POLL_FOCUSED_MS : POLL_ROUND_MS;
  }, []);

  // Keep focusedGameIdRef synced for adaptive polling
  useEffect(() => {
    focusedGameIdRef.current = focusedGameId;
  }, [focusedGameId]);

  // Sequential anti-overlap polling that pauses while tab is hidden and resumes immediately on visibilitychange
  useEffect(() => {
    if (!selected) {
      stopRoundPolling();
      return;
    }

    stopRoundPolling();
    const currentGen = pollGenRef.current;

    const scheduleNext = () => {
      if (pollGenRef.current !== currentGen) return;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      pollTimerRef.current = window.setTimeout(() => {
        void runLoop(false);
      }, getPollIntervalMs());
    };

    const runLoop = async (first: boolean) => {
      if (pollGenRef.current !== currentGen) return;
      if (typeof document !== 'undefined' && document.hidden && !first) return;
      await fetchRoundOnce(selected, !first, currentGen);
      scheduleNext();
    };

    const onVisibilityChange = () => {
      if (pollGenRef.current !== currentGen) return;
      if (typeof document !== 'undefined' && document.hidden) {
        if (pollTimerRef.current !== null) {
          window.clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        return;
      }
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      void runLoop(false);
    };

    void runLoop(true);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopRoundPolling();
    };
  }, [selected?.round.id, selected, fetchRoundOnce, stopRoundPolling, getPollIntervalMs]);

  // Reset variation branch, move cursor & copy confirmation whenever user selects a different game or round
  useEffect(() => {
    setVariation(null);
    setHistoryCursor(null);
    setCopiedPgn(false);
    setCopyError(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [focusedGameId, selected?.round.id]);

  // Clear round PGN games & diff signatures when switching rounds
  useEffect(() => {
    setRoundPgnGames([]);
    lastRawPgnRef.current = '';
    lastRoundSigRef.current = '';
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
          pollTimerRef.current = window.setTimeout(() => void nextPoll(), getPollIntervalMs());
        };
        void nextPoll();
      }, getPollIntervalMs());
    };
    void run();
  }, [selected, stopRoundPolling, fetchRoundOnce, getPollIntervalMs]);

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

  const playedMoves = useMemo(() => matchedPgnGame?.moves || [], [matchedPgnGame]);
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

    const MAX_AUTO_TAG_UNCACHED = 15;
    const MAX_CONSECUTIVE_MISSES = 5;

    void (async () => {
      let misses = 0;
      let checked = 0;

      for (let i = 0; i < positions.length && checked < MAX_AUTO_TAG_UNCACHED; i++) {
        if (controller.signal.aborted) return;
        const { plyPos, fen } = positions[i];
        const existing = evalCacheRef.current.get(gameId)?.get(plyPos);
        if (existing) {
          misses = 0;
          continue;
        }

        checked += 1;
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
  }, [focusedGame?.id, matchedPgnGame?.startFen, playedMoves, recordPositionEval]);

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
        playMoveSound(move.san, nextMove.fen);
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
        playMoveSound(built[0].san, built[0].fen);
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

  // Play sound only when a NEW live move arrives on the focused board (skip initial load / duplicate polls)
  useEffect(() => {
    if (!focusedGame) {
      prevLiveMoveRef.current = null;
      return;
    }

    const gameId = focusedGame.id;
    const lastMove = focusedGame.lastMove || '';
    const fen = focusedGame.fen || '';
    const moveCount = playedMoves.length;
    const latestPgnMove = moveCount > 0 ? playedMoves[moveCount - 1] : null;
    const prev = prevLiveMoveRef.current;

    if (!prev || prev.gameId !== gameId) {
      prevLiveMoveRef.current = {
        gameId,
        lastMove,
        moveCount,
        fen,
        playedLastMove: lastMove,
      };
      return;
    }

    const pgnAdvanced = moveCount > prev.moveCount && prev.moveCount > 0;
    const liveFenChanged = Boolean(lastMove && lastMove !== prev.lastMove && fen !== prev.fen);
    const notAlreadyPlayed = lastMove !== prev.playedLastMove;

    let nextPlayedLastMove = prev.playedLastMove;
    if (!activeVariation && !isViewingHistory) {
      if (pgnAdvanced && latestPgnMove && (latestPgnMove.uci.slice(0, 4) !== prev.playedLastMove.slice(0, 4) || notAlreadyPlayed)) {
        playMoveSound(latestPgnMove.san, latestPgnMove.fen);
        nextPlayedLastMove = lastMove || latestPgnMove.uci;
      } else if (liveFenChanged && notAlreadyPlayed) {
        playMoveSound(
          latestPgnMove && latestPgnMove.uci.slice(0, 4) === lastMove.slice(0, 4)
            ? latestPgnMove.san
            : undefined,
          fen
        );
        nextPlayedLastMove = lastMove;
      }
    }

    prevLiveMoveRef.current = {
      gameId,
      lastMove,
      moveCount,
      fen,
      playedLastMove: nextPlayedLastMove,
    };
  }, [focusedGame?.id, focusedGame?.lastMove, focusedGame?.fen, playedMoves, activeVariation, isViewingHistory]);

  // Keep latest live move scrolled inside the Moves container ONLY (never scroll the page window!)
  useEffect(() => {
    if (!isViewingHistory && playedMoves.length > 0) {
      const el = moveListContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [playedMoves.length, isViewingHistory, focusedGame?.id]);

  // Material advantage & captured pieces for both player strips
  const material = useMemo(() => {
    if (!displayedFen) {
      return { capturedByWhite: [], capturedByBlack: [], whiteAdvantage: 0 };
    }
    try {
      return computeCapturedAndMaterial(normalizeFen(displayedFen));
    } catch {
      return { capturedByWhite: [], capturedByBlack: [], whiteAdvantage: 0 };
    }
  }, [displayedFen]);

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
      setCopyError(false);
      setCopiedPgn(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedPgn(false);
        copyTimerRef.current = null;
      }, 1800);
    } else {
      setCopiedPgn(false);
      setCopyError(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopyError(false);
        copyTimerRef.current = null;
      }, 2400);
    }
  }, [matchedPgnGame?.rawPgn]);

  const handleToggleSound = useCallback(() => {
    const next = !soundEnabled;
    soundEngine.enabled = next;
    setSoundEnabled(next);
  }, [soundEnabled]);

  const handleShortcutPrev = useCallback(() => {
    if (activeVariation) {
      const nextCursor = Math.max(-1, activeVariation.cursor - 1);
      if (nextCursor !== activeVariation.cursor) {
        const mv = nextCursor >= 0 ? activeVariation.moves[nextCursor] : null;
        playMoveSound(mv?.san, mv?.fen);
      }
      setVariation((prev) =>
        prev ? { ...prev, cursor: Math.max(-1, prev.cursor - 1) } : null
      );
      return;
    }
    if (playedMoves.length === 0) return;
    const prevIdx = Math.max(-1, (effectiveHistoryIndex ?? 0) - 1);
    if (prevIdx !== effectiveHistoryIndex) {
      const mv = prevIdx >= 0 ? playedMoves[prevIdx] : null;
      playMoveSound(mv?.san, mv?.fen);
    }
    setHistoryCursor(prevIdx);
  }, [activeVariation, playedMoves, effectiveHistoryIndex]);

  const handleShortcutNext = useCallback(() => {
    if (activeVariation) {
      const nextCursor = Math.min(activeVariation.moves.length - 1, activeVariation.cursor + 1);
      if (nextCursor !== activeVariation.cursor) {
        const mv = activeVariation.moves[nextCursor];
        playMoveSound(mv?.san, mv?.fen);
      }
      setVariation((prev) =>
        prev
          ? { ...prev, cursor: Math.min(prev.moves.length - 1, prev.cursor + 1) }
          : null
      );
      return;
    }
    if (playedMoves.length === 0) return;
    const next = (effectiveHistoryIndex ?? -1) + 1;
    const clamped = Math.min(playedMoves.length - 1, next);
    if (clamped !== effectiveHistoryIndex && playedMoves[clamped]) {
      playMoveSound(playedMoves[clamped].san, playedMoves[clamped].fen);
    }
    setHistoryCursor(next >= playedMoves.length - 1 ? null : next);
  }, [activeVariation, playedMoves, effectiveHistoryIndex]);

  const handleShortcutStart = useCallback(() => {
    if (activeVariation) {
      if (activeVariation.cursor !== -1) playMoveSound();
      setVariation((prev) => (prev ? { ...prev, cursor: -1 } : null));
      return;
    }
    if (playedMoves.length === 0) return;
    if (effectiveHistoryIndex !== -1) playMoveSound();
    setHistoryCursor(-1);
  }, [activeVariation, playedMoves.length, effectiveHistoryIndex]);

  const handleShortcutEnd = useCallback(() => {
    if (activeVariation) {
      const last = activeVariation.moves.length - 1;
      if (activeVariation.cursor !== last && last >= 0) {
        const mv = activeVariation.moves[last];
        playMoveSound(mv?.san, mv?.fen);
      }
      setVariation((prev) =>
        prev ? { ...prev, cursor: prev.moves.length - 1 } : null
      );
      return;
    }
    if (playedMoves.length > 0 && isViewingHistory) {
      const mv = playedMoves[playedMoves.length - 1];
      playMoveSound(mv?.san, mv?.fen);
    }
    setHistoryCursor(null);
  }, [activeVariation, playedMoves, isViewingHistory]);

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
      className="flex flex-wrap items-center justify-between gap-2 border rounded-xl px-3.5 py-2 text-xs"
      style={{
        backgroundColor: 'var(--warn-soft)',
        borderColor: 'var(--warn)',
        color: 'var(--text)',
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isOffline ? (
          <WifiOff className="w-4 h-4 shrink-0" style={{ color: 'var(--warn)' }} />
        ) : (
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--warn)' }} />
        )}
        <span className="truncate">
          Showing last received positions. {getErrorHint(staleError, isOffline)}
        </span>
      </div>
      <button
        type="button"
        onClick={manualRefreshRound}
        className="px-2.5 py-1 rounded-lg border font-semibold shrink-0 cursor-pointer flex items-center gap-1"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--warn)',
          color: 'var(--warn)',
        }}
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
    const blackAdv = material.whiteAdvantage < 0 ? Math.abs(material.whiteAdvantage) : 0;
    const whiteAdv = material.whiteAdvantage > 0 ? material.whiteAdvantage : 0;
    const metaParts = [selected.round.name, selected.tour.info?.tc, selected.tour.info?.location].filter(Boolean);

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
      <div className="w-full min-w-0 max-w-[1360px] mx-auto px-3 sm:px-4 py-2 flex flex-col gap-2.5 overflow-x-clip">
        {staleBanner}

        {/* Board-first layout: flexible big desktop board, compact right panel, zero bloat */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start min-w-0 w-full">
          <div className="lg:col-span-7 xl:col-span-8 flex justify-center min-w-0 w-full">
            <div className="w-full max-w-[min(740px,calc(100dvh-165px))] grid grid-cols-[minmax(0,1fr)_28px] sm:grid-cols-[minmax(0,1fr)_32px] gap-x-2 gap-y-1.5 min-w-0">
              {/* Top player strip (Black) — exact pixel width of board */}
              <div className="col-start-1 row-start-1 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {b?.title && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[10px] shrink-0">
                        {b.title}
                      </span>
                    )}
                    <span className="font-bold text-[var(--text)] truncate">{b?.name || 'Black'}</span>
                    {b?.rating ? (
                      <span className="text-[var(--muted)] font-mono text-[11px] shrink-0">{b.rating}</span>
                    ) : null}
                    {b?.fed ? (
                      <span className="hidden sm:inline px-1 py-0.5 rounded bg-[var(--surface-inset)] border border-[var(--line)] text-[var(--muted)] font-mono text-[9px] shrink-0">
                        {b.fed}
                      </span>
                    ) : null}
                  </div>
                  {(material.capturedByBlack.length > 0 || blackAdv > 0) && (
                    <div className="flex items-center gap-1 shrink-0 pl-1">
                      <div className="hidden sm:flex items-center -space-x-1">
                        {material.capturedByBlack.map((piece, i) => (
                          <div key={`cb-${piece}-${i}`} className="w-3.5 h-3.5 opacity-90">
                            <ChessPiece type={piece} color="w" theme="cburnett" className="w-full h-full" />
                          </div>
                        ))}
                      </div>
                      {blackAdv > 0 && (
                        <span className="px-1.5 py-0 rounded bg-[var(--surface-raised)] border border-[var(--line)] text-[10px] font-mono font-bold text-[var(--text)] tabular-nums">
                          +{blackAdv}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <ClockDisplay
                  baseClockCs={b?.clock}
                  fetchedAt={fetchedAt}
                  isRunning={isLive && turn === 'b'}
                  className={`font-mono text-sm px-2 py-0.5 rounded-md font-bold shrink-0 tabular-nums border ${
                    isLive && turn === 'b'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-[var(--surface-inset)] text-[var(--muted)] border-transparent'
                  }`}
                />
              </div>

              {/* ChessBoard in col 1, reserved EvalBar in col 2 (exact height match, zero shift) */}
              <div className="col-start-1 row-start-2 min-w-0 aspect-square">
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
                className={`col-start-2 row-start-2 w-full flex transition-opacity duration-200 ${
                  engineEnabled ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                aria-hidden={!engineEnabled}
              >
                {engineEnabled && (
                  <EvalBar scoreCp={evalDisplay.cp} scoreMate={evalDisplay.mate} orientation="w" />
                )}
              </div>

              {/* Bottom player strip (White) — exact pixel width of board */}
              <div className="col-start-1 row-start-3 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {w?.title && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[10px] shrink-0">
                        {w.title}
                      </span>
                    )}
                    <span className="font-bold text-[var(--text)] truncate">{w?.name || 'White'}</span>
                    {w?.rating ? (
                      <span className="text-[var(--muted)] font-mono text-[11px] shrink-0">{w.rating}</span>
                    ) : null}
                    {w?.fed ? (
                      <span className="hidden sm:inline px-1 py-0.5 rounded bg-[var(--surface-inset)] border border-[var(--line)] text-[var(--muted)] font-mono text-[9px] shrink-0">
                        {w.fed}
                      </span>
                    ) : null}
                  </div>
                  {(material.capturedByWhite.length > 0 || whiteAdv > 0) && (
                    <div className="flex items-center gap-1 shrink-0 pl-1">
                      <div className="hidden sm:flex items-center -space-x-1 px-1 py-0.5 rounded bg-white/10">
                        {material.capturedByWhite.map((piece, i) => (
                          <div key={`cw-${piece}-${i}`} className="w-3.5 h-3.5">
                            <ChessPiece type={piece} color="b" theme="cburnett" className="w-full h-full" />
                          </div>
                        ))}
                      </div>
                      {whiteAdv > 0 && (
                        <span className="px-1.5 py-0 rounded bg-[var(--surface-raised)] border border-[var(--line)] text-[10px] font-mono font-bold text-[var(--text)] tabular-nums">
                          +{whiteAdv}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <ClockDisplay
                  baseClockCs={w?.clock}
                  fetchedAt={fetchedAt}
                  isRunning={isLive && turn === 'w'}
                  className={`font-mono text-sm px-2 py-0.5 rounded-md font-bold shrink-0 tabular-nums border ${
                    isLive && turn === 'w'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-[var(--surface-inset)] text-[var(--muted)] border-transparent'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Right-Side Info Panel */}
          <div className="lg:col-span-5 xl:col-span-4 flex flex-col gap-2.5 min-w-0">
            {/* Minimal inline navigation & quick actions */}
            <div className="flex items-center justify-between gap-1.5 px-1">
              <button
                type="button"
                onClick={() => setFocusedGameId(null)}
                className="fw-compact-btn h-8 px-2.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-raised)] border border-[var(--line)] text-xs font-semibold text-[var(--text)] shrink-0 cursor-pointer whitespace-nowrap"
              >
                ← Round
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={idx <= 0}
                  onClick={() => idx > 0 && setFocusedGameId(games[idx - 1].id)}
                  className="fw-compact-btn w-7 h-7 flex items-center justify-center rounded-md bg-[var(--surface)] hover:bg-[var(--surface-raised)] disabled:opacity-35 text-[var(--text)] border border-[var(--line)] cursor-pointer"
                  title="Previous board"
                  aria-label="Previous board"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono text-[var(--muted)] whitespace-nowrap px-0.5 tabular-nums">
                  {idx + 1}/{games.length}
                </span>
                <button
                  type="button"
                  disabled={idx < 0 || idx >= games.length - 1}
                  onClick={() => idx >= 0 && idx < games.length - 1 && setFocusedGameId(games[idx + 1].id)}
                  className="fw-compact-btn w-7 h-7 flex items-center justify-center rounded-md bg-[var(--surface)] hover:bg-[var(--surface-raised)] disabled:opacity-35 text-[var(--text)] border border-[var(--line)] cursor-pointer"
                  title="Next board"
                  aria-label="Next board"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  className={`fw-compact-btn w-8 h-8 flex items-center justify-center rounded-lg border cursor-pointer transition ${
                    soundEnabled
                      ? 'bg-[var(--surface)] text-[var(--accent)] border-[var(--line)] hover:bg-[var(--surface-raised)]'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--line)] opacity-65 hover:opacity-100'
                  }`}
                  title={soundEnabled ? 'Mute board sounds' : 'Unmute board sounds'}
                  aria-label={soundEnabled ? 'Mute board sounds' : 'Unmute board sounds'}
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={!matchedPgnGame}
                  onClick={() => void handleCopyPgn()}
                  className="fw-compact-btn w-8 h-8 flex items-center justify-center rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-raised)] disabled:opacity-35 border border-[var(--line)] text-[var(--text)] cursor-pointer transition"
                  title={copyError ? 'Copy PGN failed' : copiedPgn ? 'Copied PGN!' : 'Copy game PGN'}
                  aria-label={copyError ? 'Copy PGN failed' : copiedPgn ? 'PGN copied' : 'Copy game PGN'}
                >
                  {copiedPgn ? (
                    <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  ) : copyError ? (
                    <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--danger)' }} />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--muted)]" />
                  )}
                </button>
                {onOpenPgn && (
                  <button
                    type="button"
                    disabled={!matchedPgnGame}
                    onClick={() => matchedPgnGame && onOpenPgn(matchedPgnGame.rawPgn)}
                    className="fw-compact-btn h-8 px-2.5 rounded-lg bg-[var(--accent-soft)] hover:brightness-110 disabled:opacity-35 border border-[var(--accent)] text-[11px] font-semibold text-[var(--accent)] flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                    title="Open in full Review / Analysis"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Review
                  </button>
                )}
              </div>
            </div>

            {/* 1. Evaluation & Engine Control Card */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Cpu className={`w-4 h-4 shrink-0 ${engineEnabled ? 'text-emerald-400' : 'text-[var(--muted)]'}`} />
                  <span className="font-bold text-[var(--text)] truncate">
                    {inVariation ? 'Variation Eval' : 'Evaluation'}
                  </span>
                  {engineEnabled && evalDisplay.depth !== null && evalDisplay.depth > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-inset)] border border-[var(--line)] text-[var(--muted)] font-mono text-[10px] shrink-0">
                      d{evalDisplay.depth}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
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

              {/* Engine MultiPV Top 3 Candidate Lines (reserved min-height prevents CLS) */}
              {engineEnabled && (
                <div className="border-t border-[var(--line)] pt-2 flex flex-col gap-1 min-h-[82px]">
                  {engineLoading && engineLines.length === 0 ? (
                    <div className="flex items-center gap-2 text-[11px] text-[var(--muted)] py-1">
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
                          className="w-full text-left px-2 py-1 rounded-lg bg-[var(--surface-inset)] hover:bg-[var(--surface-raised)] border border-transparent hover:border-emerald-500/40 flex items-baseline gap-2 cursor-pointer transition"
                          title="Click to explore this line locally"
                        >
                          <span className="font-mono font-bold text-emerald-400 text-[11px] shrink-0 w-10 tabular-nums">
                            {scoreText}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text)] truncate flex-1">
                            {moveText}
                          </span>
                        </button>
                      );
                    })
                  ) : engineError ? (
                    <div className="text-[11px] text-amber-300/90 py-0.5">{engineError}</div>
                  ) : (
                    <div className="text-[11px] text-[var(--muted)] py-0.5">No candidate lines.</div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Moves Card with inner-container scroll & crisp Live return button */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--line)]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[var(--text)]">Moves ({playedMoves.length})</span>
                  {autoTagging && (
                    <Loader2
                      className="w-3 h-3 animate-spin text-emerald-400 shrink-0"
                      aria-label="Auto-tagging moves"
                    />
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={playedMoves.length === 0 || (!inVariation && effectiveHistoryIndex === -1)}
                    onClick={() => {
                      if (inVariation || effectiveHistoryIndex !== -1) playMoveSound();
                      setVariation(null);
                      setHistoryCursor(-1);
                    }}
                    className="p-1 rounded-md bg-[var(--surface-inset)] hover:bg-[var(--surface-raised)] border border-[var(--line)] disabled:opacity-35 text-[var(--text)] cursor-pointer"
                    title="Start position"
                    aria-label="Go to start position"
                  >
                    <ChevronsLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      inVariation
                        ? activeVariation.cursor < 0
                        : playedMoves.length === 0 ||
                          effectiveHistoryIndex === null ||
                          effectiveHistoryIndex < 0
                    }
                    onClick={handleShortcutPrev}
                    className="p-1 rounded-md bg-[var(--surface-inset)] hover:bg-[var(--surface-raised)] border border-[var(--line)] disabled:opacity-35 text-[var(--text)] cursor-pointer"
                    title="Previous move"
                    aria-label="Previous move"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={
                      inVariation
                        ? activeVariation.cursor >= activeVariation.moves.length - 1
                        : playedMoves.length === 0 ||
                          effectiveHistoryIndex === null ||
                          effectiveHistoryIndex >= playedMoves.length - 1
                    }
                    onClick={handleShortcutNext}
                    className="p-1 rounded-md bg-[var(--surface-inset)] hover:bg-[var(--surface-raised)] border border-[var(--line)] disabled:opacity-35 text-[var(--text)] cursor-pointer"
                    title="Next move"
                    aria-label="Next move"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!isViewingHistory && !inVariation}
                    onClick={() => {
                      if (playedMoves.length > 0) {
                        const latest = playedMoves[playedMoves.length - 1];
                        playMoveSound(latest.san, latest.fen);
                      }
                      setVariation(null);
                      setHistoryCursor(null);
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer flex items-center gap-0.5 transition border ${
                      inVariation
                        ? 'bg-sky-500/25 hover:bg-sky-500/35 text-sky-200 border-sky-400/50 shadow-sm'
                        : isViewingHistory
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/60 shadow-sm'
                          : 'bg-[var(--surface-inset)] text-[var(--muted)] border-[var(--line)] opacity-45 cursor-default'
                    }`}
                    title="Return to live position"
                  >
                    <ChevronsRight className="w-3 h-3" />
                    Live
                  </button>
                </div>
              </div>

              {/* Compact inline variation line chips (replaces bulky banner!) */}
              {inVariation && activeVariation.moves.length > 0 && (
                <div className="flex items-center gap-1 flex-wrap bg-sky-500/10 border border-sky-500/25 rounded-lg px-2 py-1">
                  <GitBranch className="w-3 h-3 text-sky-300 shrink-0" />
                  {activeVariation.moves.map((m, i) => (
                    <button
                      key={`${i}-${m.san}`}
                      type="button"
                      onClick={() => {
                        playMoveSound(m.san, m.fen);
                        setVariation((prev) => (prev ? { ...prev, cursor: i } : null));
                      }}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer transition ${
                        i === activeVariation.cursor
                          ? 'bg-sky-500/35 text-sky-100 font-bold'
                          : 'text-sky-200/80 hover:bg-sky-500/20'
                      }`}
                    >
                      {m.san}
                    </button>
                  ))}
                </div>
              )}

              {moveRows.length === 0 ? (
                <div className="min-h-[260px] flex items-center justify-center text-[11px] text-[var(--muted)] py-4 text-center">
                  No move history published yet.
                </div>
              ) : (
                <div
                  ref={moveListContainerRef}
                  className="min-h-[220px] max-h-[280px] overflow-y-auto flex flex-col gap-0.5 pr-1"
                >
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[2rem_1fr_1fr] items-center text-xs font-mono"
                    >
                      <span className="text-[var(--subtle)] text-[11px]">{row.moveNumber}.</span>
                      {row.white ? (
                        <button
                          type="button"
                          aria-current={!inVariation && effectiveHistoryIndex === row.white.index ? 'step' : undefined}
                          onClick={() => {
                            playMoveSound(row.white!.move.san, row.white!.move.fen);
                            setVariation(null);
                            setHistoryCursor(
                              row.white!.index >= playedMoves.length - 1
                                ? null
                                : row.white!.index
                            );
                          }}
                          className={`text-left px-2 py-0.5 rounded cursor-pointer transition flex items-center justify-between gap-1 ${
                            !inVariation && effectiveHistoryIndex === row.white.index
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                              : 'text-[var(--text)] hover:bg-[var(--surface-raised)]'
                          }`}
                        >
                          <span className="truncate">{row.white.move.san}</span>
                          {renderMoveListBadge(
                            moveBadgesRef.current.get(`${focusedGame.id}:${row.white.index}`)
                          )}
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 text-[var(--subtle)]">…</span>
                      )}
                      {row.black ? (
                        <button
                          type="button"
                          aria-current={!inVariation && effectiveHistoryIndex === row.black.index ? 'step' : undefined}
                          onClick={() => {
                            playMoveSound(row.black!.move.san, row.black!.move.fen);
                            setVariation(null);
                            setHistoryCursor(
                              row.black!.index >= playedMoves.length - 1
                                ? null
                                : row.black!.index
                            );
                          }}
                          className={`text-left px-2 py-0.5 rounded cursor-pointer transition flex items-center justify-between gap-1 ${
                            !inVariation && effectiveHistoryIndex === row.black.index
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                              : 'text-[var(--text)] hover:bg-[var(--surface-raised)]'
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
                </div>
              )}
            </div>

            {/* 3. Compact event metadata line */}
            {metaParts.length > 0 && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl px-3 py-2 text-[11px] text-[var(--muted)] truncate">
                {metaParts.join(' · ')}
              </div>
            )}
          </div>
        </div>

        {/* Other Live Boards Strip at Bottom */}
        <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--line)] min-w-0 w-full overflow-hidden">
          <div className="text-xs font-bold text-[var(--muted)]">Other Boards ({games.length})</div>
          <div className="fw-no-scrollbar flex gap-2.5 overflow-x-auto pb-2 min-w-0 w-full max-w-full">
            {games.map((g) => {
              const active = g.id === focusedGame.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setFocusedGameId(g.id)}
                  className="w-40 shrink-0 text-left rounded-xl p-2 border flex flex-col gap-1.5 cursor-pointer transition"
                  style={
                    active
                      ? { backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)' }
                      : { backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }
                  }
                >
                  <div className="text-[10px] font-semibold truncate" style={{ color: 'var(--text)' }}>
                    {g.players[1]?.name}
                  </div>
                  <MiniBoard fen={g.fen} lastMove={g.lastMove} />
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {g.players[0]?.name}
                    </span>
                    <span
                      className="font-mono shrink-0"
                      style={{ color: g.status === '*' ? 'var(--danger)' : 'var(--accent)' }}
                    >
                      {g.status === '*' ? (
                        <>
                          <span aria-hidden="true">●</span>
                          <span className="sr-only">Live</span>
                        </>
                      ) : (
                        g.status
                      )}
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
        <div
          className="flex flex-wrap items-center justify-between gap-3 border rounded-2xl p-4"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold truncate" style={{ color: 'var(--text)' }}>
                {selected.tour.name}
              </h1>
              {ongoing && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" aria-hidden="true" />
                  LIVE
                </span>
              )}
            </div>
            <p className="text-xs mt-0.5 font-medium" style={{ color: 'var(--accent)' }}>
              {selected.round.name}
              {selected.tour.info?.tc ? ` · ${selected.tour.info.tc}` : ''}
              {selected.tour.info?.location ? ` · ${selected.tour.info.location}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-raised)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRound ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                stopRoundPolling();
                setSelected(null);
                setRoundDetail(null);
                setFocusedGameId(null);
                setRoundError(null);
                setStaleError(null);
              }}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-raised)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              ← All Tournaments
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Round view"
          className="flex w-full sm:w-auto sm:inline-flex p-1 rounded-xl border gap-1"
          style={{ backgroundColor: 'var(--surface-inset)', borderColor: 'var(--line)' }}
        >
          {([
            ['boards', 'Live Boards', LayoutGrid],
            ['pairings', 'Pairings', Clock],
            ['standings', 'Standings', ListOrdered],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subTab === id}
              onClick={() => setSubTab(id)}
              className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              style={
                subTab === id
                  ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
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
            className="border rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--text)',
            }}
          >
            <span>{getErrorHint(roundError, isOffline)}</span>
            <button
              type="button"
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--danger)',
                color: 'var(--danger)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {loadingRound && !roundDetail ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--muted)' }}>
            <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent)' }} />
            Loading live boards…
          </div>
        ) : !roundDetail && roundError ? null : games.length === 0 ? (
          <div
            className="border rounded-2xl p-8 text-center text-xs flex flex-col items-center gap-3"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
              color: 'var(--muted)',
            }}
          >
            <span>No live boards published for this round yet. Check back shortly or refresh.</span>
            <button
              type="button"
              onClick={manualRefreshRound}
              className="px-3 py-1.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--surface-raised)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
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
                  type="button"
                  onClick={() => setFocusedGameId(g.id)}
                  className="text-left border rounded-2xl p-3 flex flex-col gap-2 cursor-pointer transition-colors"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold" style={{ color: 'var(--text)' }}>
                      {b?.title ? (
                        <span className="mr-1 font-bold" style={{ color: 'var(--warn)' }}>
                          {b.title}
                        </span>
                      ) : null}
                      {b?.name || 'Black'}
                      {b?.rating ? (
                        <span className="ml-1" style={{ color: 'var(--muted)' }}>
                          {b.rating}
                        </span>
                      ) : null}
                    </span>
                    <ClockDisplay
                      baseClockCs={b?.clock}
                      fetchedAt={fetchedAt}
                      isRunning={isLive && turn === 'b'}
                      className="font-mono px-1.5 py-0.5 rounded shrink-0 tabular-nums"
                    />
                  </div>

                  <MiniBoard fen={g.fen} lastMove={g.lastMove} />

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold" style={{ color: 'var(--text)' }}>
                      {w?.title ? (
                        <span className="mr-1 font-bold" style={{ color: 'var(--warn)' }}>
                          {w.title}
                        </span>
                      ) : null}
                      {w?.name || 'White'}
                      {w?.rating ? (
                        <span className="ml-1" style={{ color: 'var(--muted)' }}>
                          {w.rating}
                        </span>
                      ) : null}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {typeof w?.clock === 'number' && (
                        <ClockDisplay
                          baseClockCs={w.clock}
                          fetchedAt={fetchedAt}
                          isRunning={isLive && turn === 'w'}
                          className="font-mono px-1.5 py-0.5 rounded tabular-nums"
                        />
                      )}
                      <span
                        className="font-mono font-bold px-1.5 py-0.5 rounded"
                        style={
                          isLive
                            ? { backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }
                            : { backgroundColor: 'var(--surface-raised)', color: 'var(--accent)' }
                        }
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
          <div
            className="border rounded-2xl overflow-hidden"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            {games.map((g, idx) => {
              const [w, b] = g.players;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setFocusedGameId(g.id)}
                  className="w-full text-left px-4 py-3 border-b last:border-b-0 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <span className="w-6 font-mono shrink-0" style={{ color: 'var(--subtle)' }}>
                    {idx + 1}
                  </span>
                  <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    <span className="truncate font-semibold" style={{ color: 'var(--text)' }}>
                      {w?.title ? (
                        <span className="mr-1 font-bold" style={{ color: 'var(--warn)' }}>
                          {w.title}
                        </span>
                      ) : null}
                      {w?.name}{' '}
                      {w?.rating ? (
                        <span className="font-normal" style={{ color: 'var(--muted)' }}>
                          ({w.rating})
                        </span>
                      ) : null}
                    </span>
                    <span className="truncate font-semibold" style={{ color: 'var(--text)' }}>
                      {b?.title ? (
                        <span className="mr-1 font-bold" style={{ color: 'var(--warn)' }}>
                          {b.title}
                        </span>
                      ) : null}
                      {b?.name}{' '}
                      {b?.rating ? (
                        <span className="font-normal" style={{ color: 'var(--muted)' }}>
                          ({b.rating})
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <span
                    className="font-mono font-bold px-2 py-0.5 rounded shrink-0"
                    style={
                      g.status === '*'
                        ? { backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }
                        : { backgroundColor: 'var(--surface-raised)', color: 'var(--accent)' }
                    }
                  >
                    {g.status === '*' ? 'LIVE' : g.status}
                  </span>
                </button>
              );
            })}
          </div>
        ) : standings.length === 0 ? (
          <div
            className="border rounded-2xl p-8 text-center text-xs"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--line)',
              color: 'var(--muted)',
            }}
          >
            Standings will appear once players and results are published for this round.
          </div>
        ) : (
          <div
            className="border rounded-2xl overflow-x-auto"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className="border-b text-[11px] font-bold"
                  style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
                >
                  <th scope="col" className="w-10 px-4 py-2.5">#</th>
                  <th scope="col" className="px-4 py-2.5">Player</th>
                  <th scope="col" className="w-20 px-4 py-2.5 text-right">Rating</th>
                  <th scope="col" className="w-20 px-4 py-2.5 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((p, idx) => (
                  <tr
                    key={p.name}
                    className="border-b last:border-b-0 text-xs"
                    style={{ borderColor: 'var(--line)' }}
                  >
                    <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2.5 font-semibold" style={{ color: 'var(--text)' }}>
                      {p.title ? (
                        <span className="mr-1 font-bold" style={{ color: 'var(--warn)' }}>
                          {p.title}
                        </span>
                      ) : null}
                      {p.name}
                      {p.fed ? (
                        <span className="ml-1.5 text-[10px]" style={{ color: 'var(--subtle)' }}>
                          {p.fed}
                        </span>
                      ) : null}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right font-mono tabular-nums"
                      style={{ color: 'var(--muted)' }}
                    >
                      {p.rating || '—'}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right font-mono font-bold tabular-nums"
                      style={{ color: 'var(--accent)' }}
                    >
                      {p.score}/{p.games}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-[1200px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--text)' }}>
            <Radio className="w-5 h-5" style={{ color: 'var(--accent)' }} />
            Broadcasts
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
            Live boards, pairings &amp; standings from official tournaments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadTop()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          style={{
            backgroundColor: 'var(--surface-raised)',
            borderColor: 'var(--line)',
            color: 'var(--text)',
          }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {(isOffline || topError) && (
        <div
          role={topError ? 'alert' : 'status'}
          className="flex flex-wrap items-center justify-between gap-2 border rounded-xl px-4 py-2.5 text-xs"
          style={{
            backgroundColor: isOffline ? 'var(--warn-soft)' : 'var(--danger-soft)',
            borderColor: isOffline ? 'var(--warn)' : 'var(--danger)',
            color: 'var(--text)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {isOffline ? (
              <WifiOff className="w-4 h-4 shrink-0" style={{ color: 'var(--warn)' }} />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--danger)' }} />
            )}
            <span>
              {isOffline
                ? 'You appear to be offline. Broadcast lists require an internet connection.'
                : getErrorHint(topError, isOffline)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadTop()}
            className="px-3 py-1 rounded-lg border font-semibold cursor-pointer flex items-center gap-1.5 shrink-0"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: isOffline ? 'var(--warn)' : 'var(--danger)',
              color: isOffline ? 'var(--warn)' : 'var(--danger)',
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Broadcast filter"
        className="fw-broadcast-tabs flex w-full sm:w-auto sm:inline-flex p-1 rounded-xl border gap-1"
        style={{ backgroundColor: 'var(--surface-inset)', borderColor: 'var(--line)' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'live'}
          onClick={() => setFilter('live')}
          className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
          style={
            filter === 'live'
              ? { backgroundColor: 'var(--danger)', color: '#ffffff' }
              : { color: 'var(--muted)' }
          }
        >
          <span aria-hidden="true">●</span> <span className="sr-only">Live</span>Live ({liveCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'active'}
          onClick={() => setFilter('active')}
          className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
          style={
            filter === 'active'
              ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
              : { color: 'var(--muted)' }
          }
        >
          Active ({activeItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'upcoming'}
          onClick={() => setFilter('upcoming')}
          className="flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
          style={
            filter === 'upcoming'
              ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
              : { color: 'var(--muted)' }
          }
        >
          Upcoming ({upcomingItems.length})
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--muted)' }}>
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--accent)' }} />
          Loading tournaments…
        </div>
      ) : visibleItems.length === 0 ? (
        <div
          className="border rounded-2xl p-8 text-center text-xs flex flex-col items-center gap-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--line)',
            color: 'var(--muted)',
          }}
        >
          <span>
            {filter === 'upcoming'
              ? 'No upcoming tournaments are currently listed.'
              : filter === 'live'
                ? 'No live rounds are playing right now.'
                : 'No tournaments in this view right now.'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {filter === 'live' && activeItems.length > 0 && (
              <button
                type="button"
                onClick={() => setFilter('active')}
                className="px-3.5 py-1.5 rounded-lg font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
              >
                View Active
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadTop()}
              className="px-3 py-1.5 rounded-lg border font-semibold cursor-pointer flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--surface-raised)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleItems.map((item) => {
            const isLive = Boolean(item.round?.ongoing);
            const meta = [item.tour.info?.location, item.tour.info?.tc].filter(Boolean).join(' · ');
            return (
              <button
                key={`${item.tour.id}-${item.round.id}`}
                type="button"
                onClick={() => {
                  setSubTab('boards');
                  setFocusedGameId(null);
                  setRoundError(null);
                  setStaleError(null);
                  setSelected(item);
                }}
                className="text-left border rounded-2xl p-4 flex flex-col gap-2 cursor-pointer transition-colors"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Trophy className="w-4 h-4" />
                  </div>
                  {isLive && (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1"
                      style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" aria-hidden="true" />
                      LIVE
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold leading-snug" style={{ color: 'var(--text)' }}>
                  {item.tour.name}
                </div>
                <div className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  {item.round.name}
                </div>
                {meta && (
                  <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                    {meta}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
