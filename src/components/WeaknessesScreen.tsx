import React, { useMemo } from 'react';
import { AlertTriangle, Dumbbell, Target } from 'lucide-react';
import type { SavedGame } from '../types/chess';
import { computeWeaknessInsights } from '../utils/insights';
import { CLASS_META } from './GameReviewPanel';

interface WeaknessesScreenProps {
  games: SavedGame[];
  onPracticeWeakness: () => void;
  onJumpToGamePly: (gameId: string, plyNumber: number) => void;
  onGoAnalyse: () => void;
}

export const WeaknessesScreen: React.FC<WeaknessesScreenProps> = ({
  games,
  onPracticeWeakness,
  onJumpToGamePly,
  onGoAnalyse,
}) => {
  const insights = useMemo(() => computeWeaknessInsights(games), [games]);

  if (insights.length === 0) {
    return (
      <div className="max-w-[900px] mx-auto px-4 py-12 text-center">
        <div className="fw-empty-state bg-slate-900/80 border border-white/10 rounded-2xl p-10 flex flex-col items-center gap-3">
          <Target className="w-10 h-10 text-emerald-400" />
          <h2 className="text-lg font-bold text-white">No Weakness Data Yet</h2>
          <p className="text-xs text-slate-400 max-w-md">
            Analyse your games first so Forkwise can detect recurring blunders, missed tactics, and
            phase-specific patterns backed by real engine evaluations.
          </p>
          <button
            onClick={onGoAnalyse}
            className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            Analyse a Game
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            My Weaknesses
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Recurring patterns identified across your analysed games. Turn each weakness into a
            training exercise.
          </p>
        </div>
        <button
          onClick={onPracticeWeakness}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Dumbbell className="w-4 h-4" />
          Practice These Mistakes
        </button>
      </div>

      <div className="flex flex-col gap-4">
        {insights.map((w) => {
          const badgeCls =
            w.severity === 'high'
              ? 'bg-red-500/15 text-red-300 border-red-500/30'
              : w.severity === 'medium'
                ? 'bg-orange-500/15 text-orange-300 border-orange-500/30'
                : 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30';

          return (
            <div
              key={w.id}
              className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white">{w.title}</h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${badgeCls}`}
                    >
                      {w.severity} impact
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{w.description}</p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-extrabold text-white">{w.count}</div>
                  <div className="text-[10px] text-slate-500">occurrences</div>
                </div>
              </div>

              {w.examples.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                  {w.examples.map((ex, idx) => {
                    const meta = CLASS_META[ex.classification];
                    return (
                      <button
                        key={`${ex.gameId}-${ex.plyNumber}-${idx}`}
                        onClick={() => onJumpToGamePly(ex.gameId, ex.plyNumber)}
                        className="text-left bg-slate-950/75 hover:bg-slate-800/80 border border-white/10 rounded-xl p-2.5 text-xs transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono font-bold text-white">{ex.moveSan}</span>
                          <span className={`text-[10px] font-extrabold ${meta.color}`}>
                            {meta.badge} {meta.label}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{ex.gameLabel}</div>
                        <div className="text-[10px] text-emerald-400 mt-0.5">
                          Best: <span className="font-mono font-bold">{ex.bestMoveSan}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
