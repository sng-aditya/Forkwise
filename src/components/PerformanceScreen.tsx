import React, { useMemo } from 'react';
import { Activity, Award, BarChart3, TrendingUp } from 'lucide-react';
import type { SavedGame } from '../types/chess';

interface PerformanceScreenProps {
  games: SavedGame[];
  onGoAnalyse: () => void;
}

export const PerformanceScreen: React.FC<PerformanceScreenProps> = ({ games, onGoAnalyse }) => {
  const analyzed = useMemo(
    () =>
      games
        .filter((g) => g.analysisSummary !== null)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [games]
  );

  const metrics = useMemo(() => {
    if (analyzed.length === 0) return null;

    let whiteAccSum = 0;
    let blackAccSum = 0;
    let blunders = 0;
    let mistakes = 0;
    let openSum = 0, openCount = 0;
    let midSum = 0, midCount = 0;
    let endSum = 0, endCount = 0;

    const byOpening = new Map<string, { games: number; accSum: number }>();

    for (const g of analyzed) {
      const s = g.analysisSummary!;
      whiteAccSum += s.whiteAccuracy;
      blackAccSum += s.blackAccuracy;
      blunders += s.whiteCounts.blunder + s.blackCounts.blunder;
      mistakes += s.whiteCounts.mistake + s.blackCounts.mistake;

      if (s.phasePerformance.opening.whiteAcc !== null) {
        openSum += s.phasePerformance.opening.whiteAcc;
        openCount++;
      }
      if (s.phasePerformance.opening.blackAcc !== null) {
        openSum += s.phasePerformance.opening.blackAcc;
        openCount++;
      }
      if (s.phasePerformance.middlegame.whiteAcc !== null) {
        midSum += s.phasePerformance.middlegame.whiteAcc;
        midCount++;
      }
      if (s.phasePerformance.middlegame.blackAcc !== null) {
        midSum += s.phasePerformance.middlegame.blackAcc;
        midCount++;
      }
      if (s.phasePerformance.endgame.whiteAcc !== null) {
        endSum += s.phasePerformance.endgame.whiteAcc;
        endCount++;
      }
      if (s.phasePerformance.endgame.blackAcc !== null) {
        endSum += s.phasePerformance.endgame.blackAcc;
        endCount++;
      }

      const op = byOpening.get(s.openingName) || { games: 0, accSum: 0 };
      op.games++;
      op.accSum += (s.whiteAccuracy + s.blackAccuracy) / 2;
      byOpening.set(s.openingName, op);
    }

    const avg = (sum: number, n: number) => (n > 0 ? Math.round((sum / n) * 10) / 10 : 0);
    return {
      avgWhiteAcc: avg(whiteAccSum, analyzed.length),
      avgBlackAcc: avg(blackAccSum, analyzed.length),
      blundersPerGame: (blunders / analyzed.length).toFixed(1),
      mistakesPerGame: (mistakes / analyzed.length).toFixed(1),
      openingAcc: avg(openSum, openCount),
      middlegameAcc: avg(midSum, midCount),
      endgameAcc: avg(endSum, endCount),
      openings: Array.from(byOpening.entries())
        .map(([name, d]) => ({ name, games: d.games, avgAcc: avg(d.accSum, d.games) }))
        .sort((a, b) => b.games - a.games),
    };
  }, [analyzed]);

  if (!metrics) {
    return (
      <div className="max-w-[900px] mx-auto px-4 py-12 text-center">
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-10 flex flex-col items-center gap-3">
          <BarChart3 className="w-10 h-10 text-emerald-400" />
          <h2 className="text-lg font-bold text-white">No Analysed Games Yet</h2>
          <p className="text-xs text-slate-400 max-w-md">
            Import and analyse at least one game to unlock accuracy trends, phase performance, and
            opening statistics.
          </p>
          <button
            onClick={onGoAnalyse}
            className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            Analyse Your First Game
          </button>
        </div>
      </div>
    );
  }

  // Build simple SVG accuracy trend polyline
  const trendW = 480;
  const trendH = 120;
  const points = analyzed.map((g, idx) => {
    const s = g.analysisSummary!;
    const avg = (s.whiteAccuracy + s.blackAccuracy) / 2;
    const x = analyzed.length === 1 ? trendW / 2 : (idx / (analyzed.length - 1)) * trendW;
    const y = trendH - 12 - (avg / 100) * (trendH - 24);
    return { x, y, avg };
  });

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div>
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <TrendingUp className="w-6 h-6 text-emerald-400" />
          Performance Analytics
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Calculated across {analyzed.length} analysed game(s) in your library.
        </p>
      </div>

      {/* Top stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 mb-1">Avg White Accuracy</div>
          <div className="text-2xl font-bold text-emerald-400">{metrics.avgWhiteAcc}%</div>
        </div>
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 mb-1">Avg Black Accuracy</div>
          <div className="text-2xl font-bold text-sky-400">{metrics.avgBlackAcc}%</div>
        </div>
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 mb-1">Blunders / Game</div>
          <div className="text-2xl font-bold text-red-400">{metrics.blundersPerGame}</div>
        </div>
        <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400 mb-1">Mistakes / Game</div>
          <div className="text-2xl font-bold text-orange-400">{metrics.mistakesPerGame}</div>
        </div>
      </div>

      {/* Trend chart + Phase comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-slate-900/80 border border-white/10 rounded-2xl p-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-emerald-400" />
            Accuracy Trend
          </h3>
          <svg viewBox={`0 0 ${trendW} ${trendH}`} className="w-full h-36 bg-slate-950/70 rounded-xl">
            <line x1="0" y1={trendH / 2} x2={trendW} y2={trendH / 2} stroke="#334155" strokeDasharray="4 4" />
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2.4"
                points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              />
            )}
            {points.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r="4" fill="#34d399" />
            ))}
          </svg>
        </div>

        <div className="lg:col-span-5 bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400" />
            Performance by Game Phase
          </h3>
          {[
            { label: 'Opening', val: metrics.openingAcc, color: 'bg-amber-400' },
            { label: 'Middlegame', val: metrics.middlegameAcc, color: 'bg-emerald-400' },
            { label: 'Endgame', val: metrics.endgameAcc, color: 'bg-sky-400' },
          ].map((row) => (
            <div key={row.label} className="text-xs">
              <div className="flex justify-between mb-1">
                <span className="text-slate-300 font-medium">{row.label}</span>
                <span className="font-mono font-bold text-white">{row.val}%</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full ${row.color}`} style={{ width: `${row.val}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Performance by opening */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4">
        <h3 className="text-sm font-bold text-white mb-3">Performance by Opening</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {metrics.openings.map((op) => (
            <div
              key={op.name}
              className="bg-slate-950/70 border border-white/5 rounded-xl p-3 flex items-center justify-between text-xs"
            >
              <div className="min-w-0 pr-2">
                <div className="font-semibold text-white truncate">{op.name}</div>
                <div className="text-[11px] text-slate-400">{op.games} game(s)</div>
              </div>
              <span className="font-mono font-bold text-emerald-400 shrink-0">{op.avgAcc}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
