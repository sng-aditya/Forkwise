import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Globe, Loader2, Play, Search } from 'lucide-react';
import {
  fetchMastersOpeningExplorer,
  type MastersExplorerResult,
} from '../services/lichessApi';
import type { SavedGame } from '../types/chess';
import { OPENINGS } from '../utils/openings';

interface OpeningExplorerScreenProps {
  games: SavedGame[];
  onLoadOpeningPgn: (sanMoves: string) => void;
}

export const OpeningExplorerScreen: React.FC<OpeningExplorerScreenProps> = ({
  games,
  onLoadOpeningPgn,
}) => {
  const [search, setSearch] = useState('');
  const [masters, setMasters] = useState<MastersExplorerResult | null>(null);
  const [loadingMasters, setLoadingMasters] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingMasters(true);
    fetchMastersOpeningExplorer('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
      .then((res) => {
        if (!cancelled) setMasters(res);
      })
      .finally(() => {
        if (!cancelled) setLoadingMasters(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div>
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-emerald-400" />
          Opening Explorer
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Browse ECO openings, check your personal results, and load any line directly into the
          Analysis Workspace.
        </p>
      </div>

      {/* Live Lichess Masters Database (Free Public Open Data) */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400" />
            Live Masters Database (Lichess Open Data)
          </span>
          {loadingMasters && <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />}
        </div>

        {masters && masters.moves.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {masters.moves.slice(0, 4).map((m) => {
              const total = m.white + m.draws + m.black || 1;
              const wPct = Math.round((m.white / total) * 100);
              const dPct = Math.round((m.draws / total) * 100);
              const bPct = Math.max(0, 100 - wPct - dPct);
              return (
                <button
                  key={m.uci}
                  onClick={() => onLoadOpeningPgn(m.san)}
                  className="text-left bg-slate-950/75 hover:bg-slate-800 border border-white/10 rounded-xl p-3 cursor-pointer transition"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-mono font-bold text-white text-sm">{m.san}</span>
                    <span className="text-[10px] text-slate-400">
                      {total.toLocaleString()} games • {m.averageRating}
                    </span>
                  </div>
                  <div className="flex h-2 rounded-full overflow-hidden text-[0px]">
                    <div className="bg-slate-100" style={{ width: `${wPct}%` }} />
                    <div className="bg-slate-500" style={{ width: `${dPct}%` }} />
                    <div className="bg-slate-800" style={{ width: `${bPct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
                    <span>W {wPct}%</span>
                    <span>D {dPct}%</span>
                    <span>B {bPct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          !loadingMasters && (
            <p className="text-xs text-slate-400">
              Live Masters stats unavailable offline — showing local ECO opening book below.
            </p>
          )
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search opening name, ECO code (e.g. B90, C50), or moves..."
          className="w-full bg-slate-900 border border-white/15 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((o, idx) => {
          const stat = openingStats.get(o.name);
          const avgAcc =
            stat && stat.accCount > 0 ? `${(stat.totalAcc / stat.accCount).toFixed(1)}%` : null;

          return (
            <div
              key={`${o.eco}-${idx}`}
              className="bg-slate-900/80 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-emerald-500/40 transition"
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono font-bold">
                    {o.eco}
                  </span>
                  {stat && (
                    <span className="text-[11px] text-slate-400">
                      {stat.count} saved{avgAcc ? ` • ${avgAcc} acc` : ''}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-white leading-snug">{o.name}</h3>
                <p className="text-[11px] font-mono text-slate-400 mt-1.5 break-words">{o.moves}</p>
              </div>
              <button
                onClick={() => onLoadOpeningPgn(o.moves)}
                className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Play className="w-3.5 h-3.5" />
                Explore in Board
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
