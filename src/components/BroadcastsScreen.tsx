import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  ListOrdered,
  Loader2,
  Radio,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { fetchLichessCloudEval } from '../services/lichessApi';
import { ChessPiece } from '../utils/chessPieces';
import { ChessBoard } from './ChessBoard';
import { EvalBar } from './EvalBar';

interface TopRound {
  id: string;
  name: string;
  ongoing?: boolean;
  finished?: boolean;
  startsAt?: number;
}

interface TopTour {
  id: string;
  name: string;
  info?: { format?: string; tc?: string; location?: string };
  tier?: number;
  url?: string;
}

interface TopItem {
  tour: TopTour;
  round: TopRound;
}

interface LivePlayer {
  name: string;
  title?: string;
  rating?: number;
  fed?: string;
  team?: string;
  clock?: number; // centiseconds
}

interface LiveGame {
  id: string;
  name: string;
  fen: string;
  players: [LivePlayer, LivePlayer];
  lastMove?: string;
  status: string; // '*', '1-0', '0-1', '1/2-1/2'
}

interface RoundDetail {
  tour: TopTour;
  round: TopRound;
  games: LiveGame[];
}

interface BroadcastsScreenProps {
  onOpenPgn: (pgn: string) => void;
}

const MAT_VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function quickMaterialCp(fen: string): number {
  try {
    const board = new Chess(fen).board();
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

function formatClockCs(cs?: number): string {
  if (typeof cs !== 'number' || !Number.isFinite(cs)) return '—';
  const totalSec = Math.max(0, Math.floor(cs / 100));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function MiniBoard({ fen, lastMove }: { fen: string; lastMove?: string }) {
  const board = useMemo(() => {
    try {
      return new Chess(fen).board();
    } catch {
      return new Chess().board();
    }
  }, [fen]);

  const evalCp = useMemo(() => quickMaterialCp(fen), [fen]);
  const whitePct = Math.max(5, Math.min(95, 50 + 50 * (2 / (1 + Math.exp(-0.004 * evalCp)) - 1)));
  const from = lastMove && lastMove.length >= 4 ? lastMove.slice(0, 2) : null;
  const to = lastMove && lastMove.length >= 4 ? lastMove.slice(2, 4) : null;

  return (
    <div className="flex items-stretch gap-1 w-full">
      <div className="grid grid-cols-8 grid-rows-8 flex-1 aspect-square rounded-lg overflow-hidden ring-1 ring-white/15 bg-slate-950">
        {board.map((row, r) =>
          row.map((sq, c) => {
            const coord = `${'abcdefgh'[c]}${8 - r}`;
            const isLight = (r + c) % 2 === 0;
            const isLast = coord === from || coord === to;
            return (
              <div
                key={coord}
                style={{
                  backgroundColor: isLast ? '#cdd26a' : isLight ? '#f0d9b5' : '#b58863',
                }}
                className="flex items-center justify-center"
              >
                {sq && (
                  <div className="w-[88%] h-[88%]">
                    <ChessPiece type={sq.type} color={sq.color} theme="cburnett" />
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
}

export const BroadcastsScreen: React.FC<BroadcastsScreenProps> = () => {
  const [filter, setFilter] = useState<'live' | 'active' | 'upcoming'>('live');
  const [activeItems, setActiveItems] = useState<TopItem[]>([]);
  const [upcomingItems, setUpcomingItems] = useState<TopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<TopItem | null>(null);
  const [roundDetail, setRoundDetail] = useState<RoundDetail | null>(null);
  const [fetchedAt, setFetchedAt] = useState<number>(Date.now());
  const [now, setNow] = useState<number>(Date.now());
  const [loadingRound, setLoadingRound] = useState(false);
  const [subTab, setSubTab] = useState<'boards' | 'pairings' | 'standings'>('boards');

  // Stay right inside /broadcasts when watching a live board!
  const [focusedGameId, setFocusedGameId] = useState<string | null>(null);
  const [cloudEval, setCloudEval] = useState<{ cp: number | null; mate: number | null }>({
    cp: 0,
    mate: null,
  });

  const loadTop = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('https://lichess.org/api/broadcast/top');
      if (!res.ok) throw new Error('Failed to load broadcasts.');
      const data = (await res.json()) as { active?: TopItem[]; upcoming?: TopItem[] };
      const act = data.active || [];
      const up = data.upcoming || [];
      setActiveItems(act);
      setUpcomingItems(up);
      if (filter === 'live' && act.filter((i) => i.round?.ongoing).length === 0) {
        setFilter('active');
      }
    } catch {
      setError('Could not load live tournaments right now. Try refreshing.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchRound = async (item: TopItem, silent = false) => {
    if (!silent) setLoadingRound(true);
    setError('');
    try {
      const res = await fetch(`https://lichess.org/api/broadcast/-/-/${item.round.id}`);
      if (!res.ok) throw new Error('Failed to fetch round.');
      const json = (await res.json()) as RoundDetail;
      setRoundDetail(json);
      setFetchedAt(Date.now());
    } catch {
      if (!silent) setError('Could not load live games for this round.');
    } finally {
      if (!silent) setLoadingRound(false);
    }
  };

  // Auto-refresh every 4s while watching a tournament + 1s local clock ticker
  useEffect(() => {
    if (!selected) return;
    void fetchRound(selected, false);
    const timer = window.setInterval(() => void fetchRound(selected, true), 4000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.round.id]);

  const focusedGame = useMemo(
    () => (roundDetail?.games || []).find((g) => g.id === focusedGameId) || null,
    [roundDetail, focusedGameId]
  );

  // Fetch free Lichess Cloud Eval (depth 40-75) for the focused live board
  useEffect(() => {
    if (!focusedGame?.fen) return;
    let alive = true;
    const fallbackCp = quickMaterialCp(focusedGame.fen);
    setCloudEval({ cp: fallbackCp, mate: null });
    void fetchLichessCloudEval(focusedGame.fen).then((res) => {
      if (!alive || !res?.pvs?.[0]) return;
      const pv0 = res.pvs[0];
      setCloudEval({
        cp: typeof pv0.cp === 'number' ? pv0.cp : fallbackCp,
        mate: typeof pv0.mate === 'number' ? pv0.mate : null,
      });
    });
    return () => {
      alive = false;
    };
  }, [focusedGame?.fen]);

  const liveCount = useMemo(() => activeItems.filter((i) => i.round?.ongoing).length, [activeItems]);

  const visibleItems = useMemo(() => {
    if (filter === 'live') return activeItems.filter((i) => i.round?.ongoing);
    if (filter === 'upcoming') return upcomingItems;
    return activeItems;
  }, [filter, activeItems, upcomingItems]);

  const standings = useMemo(() => {
    const map = new Map<string, { name: string; title?: string; rating?: number; fed?: string; score: number; games: number }>();
    for (const g of roundDetail?.games || []) {
      const [w, b] = g.players;
      if (!w || !b) continue;
      if (!map.has(w.name)) map.set(w.name, { name: w.name, title: w.title, rating: w.rating, fed: w.fed, score: 0, games: 0 });
      if (!map.has(b.name)) map.set(b.name, { name: b.name, title: b.title, rating: b.rating, fed: b.fed, score: 0, games: 0 });
      const wr = map.get(w.name)!;
      const br = map.get(b.name)!;
      if (g.status === '1-0') { wr.score += 1; wr.games += 1; br.games += 1; }
      else if (g.status === '0-1') { br.score += 1; wr.games += 1; br.games += 1; }
      else if (g.status === '1/2-1/2') { wr.score += 0.5; br.score += 0.5; wr.games += 1; br.games += 1; }
    }
    return Array.from(map.values()).sort((a, b) => b.score - a.score || (b.rating || 0) - (a.rating || 0));
  }, [roundDetail]);

  if (selected && focusedGame) {
    const games = roundDetail?.games || [];
    const idx = games.findIndex((g) => g.id === focusedGame.id);
    const [w, b] = focusedGame.players;
    const isLive = focusedGame.status === '*';
    let turn: 'w' | 'b' = 'w';
    try {
      turn = new Chess(focusedGame.fen).turn();
    } catch {
      // fallback
    }
    const elapsedCs = isLive ? Math.max(0, Math.floor((now - fetchedAt) / 10)) : 0;
    const wClock = typeof w?.clock === 'number' ? Math.max(0, w.clock - (turn === 'w' ? elapsedCs : 0)) : undefined;
    const bClock = typeof b?.clock === 'number' ? Math.max(0, b.clock - (turn === 'b' ? elapsedCs : 0)) : undefined;
    const lastMove =
      focusedGame.lastMove && focusedGame.lastMove.length >= 4
        ? { from: focusedGame.lastMove.slice(0, 2), to: focusedGame.lastMove.slice(2, 4) }
        : null;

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
          <div className="flex items-center gap-2 shrink-0">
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

        {/* Live Board + Right-Side Info Panel (Lichess-style) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex justify-center">
            <div className="w-full max-w-[620px] flex flex-col gap-2">
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs">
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
                <span
                  className={`font-mono text-sm px-2 py-0.5 rounded font-bold shrink-0 ${
                    isLive && turn === 'b' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-300'
                  }`}
                >
                  {formatClockCs(bClock)}
                </span>
              </div>

              <div className="relative">
                <ChessBoard
                  fen={focusedGame.fen}
                  orientation="w"
                  theme="classic"
                  pieceTheme="cburnett"
                  interactive={false}
                  lastMove={lastMove}
                  gameResult={
                    focusedGame.status === '1-0' ||
                    focusedGame.status === '0-1' ||
                    focusedGame.status === '1/2-1/2'
                      ? { result: focusedGame.status, reason: focusedGame.status }
                      : null
                  }
                  onMove={() => false}
                />
                <div className="hidden sm:flex absolute top-0 bottom-0 left-[calc(100%+8px)]">
                  <EvalBar scoreCp={cloudEval.cp} scoreMate={cloudEval.mate} orientation="w" />
                </div>
              </div>

              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-white/10 text-xs">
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
                <span
                  className={`font-mono text-sm px-2 py-0.5 rounded font-bold shrink-0 ${
                    isLive && turn === 'w' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-300'
                  }`}
                >
                  {formatClockCs(wClock)}
                </span>
              </div>
            </div>
          </div>

          {/* Right-Side Info Panel */}
          <div className="lg:col-span-4 flex flex-col gap-3">
            <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Live Evaluation</span>
                <span className="font-mono text-sm font-extrabold text-emerald-400">
                  {cloudEval.mate !== null
                    ? `${cloudEval.mate > 0 ? '+' : '-'}M${Math.abs(cloudEval.mate)}`
                    : cloudEval.cp !== null
                      ? `${cloudEval.cp > 0 ? '+' : ''}${(cloudEval.cp / 100).toFixed(1)}`
                      : '0.0'}
                </span>
              </div>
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
                  <span className={`font-mono font-bold shrink-0 ${g.status === '*' ? 'text-red-300' : 'text-emerald-400'}`}>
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
              onClick={() => void fetchRound(selected, false)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRound ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={() => {
                setSelected(null);
                setRoundDetail(null);
                setFocusedGameId(null);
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

        {error && (
          <div className="bg-red-900/25 border border-red-500/35 rounded-xl px-4 py-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {loadingRound && !roundDetail ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            Loading live boards…
          </div>
        ) : games.length === 0 ? (
          <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400">
            No live boards published for this round yet. Check back shortly or refresh.
          </div>
        ) : subTab === 'boards' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {games.map((g) => {
              const [w, b] = g.players;
              const isLive = g.status === '*';
              let turn: 'w' | 'b' = 'w';
              try {
                turn = new Chess(g.fen).turn();
              } catch {
                // fallback
              }
              const elapsedCs = isLive ? Math.max(0, Math.floor((now - fetchedAt) / 10)) : 0;
              const wClock = typeof w?.clock === 'number' ? Math.max(0, w.clock - (turn === 'w' ? elapsedCs : 0)) : undefined;
              const bClock = typeof b?.clock === 'number' ? Math.max(0, b.clock - (turn === 'b' ? elapsedCs : 0)) : undefined;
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
                    <span
                      className={`font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        isLive && turn === 'b' ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-300'
                      }`}
                    >
                      {formatClockCs(bClock)}
                    </span>
                  </div>

                  <MiniBoard fen={g.fen} lastMove={g.lastMove} />

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold text-white">
                      {w?.title ? <span className="text-amber-300 mr-1">{w.title}</span> : null}
                      {w?.name || 'White'}
                      {w?.rating ? <span className="text-slate-400 ml-1">{w.rating}</span> : null}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {wClock !== undefined && (
                        <span
                          className={`font-mono px-1.5 py-0.5 rounded ${
                            isLive && turn === 'w' ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-300'
                          }`}
                        >
                          {formatClockCs(wClock)}
                        </span>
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
                      {w?.name} {w?.rating ? <span className="text-slate-400 font-normal">({w.rating})</span> : null}
                    </span>
                    <span className="truncate text-white font-semibold">
                      {b?.title ? <span className="text-amber-300 mr-1">{b.title}</span> : null}
                      {b?.name} {b?.rating ? <span className="text-slate-400 font-normal">({b.rating})</span> : null}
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

      {error && (
        <div className="bg-red-900/25 border border-red-500/35 rounded-xl px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          Loading tournaments…
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-slate-900/70 border border-white/10 rounded-2xl p-8 text-center text-xs text-slate-400">
          No tournaments in this view right now.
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
