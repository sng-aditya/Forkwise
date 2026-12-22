import React from 'react';
import type { AnalyzedMove } from '../types/chess';
import { CLASS_META } from './GameReviewPanel';

interface MoveTimelineProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const MoveTimeline: React.FC<MoveTimelineProps> = ({ moves, currentPly, onSelectPly }) => {
  if (moves.length === 0) return null;

  return (
    <div className="bg-slate-950/70 rounded-xl border border-white/10 p-2.5 flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span className="font-semibold uppercase tracking-wider">Game Timeline</span>
        <span>Click any bar to jump</span>
      </div>
      <div className="flex items-end gap-[2px] h-7 w-full overflow-hidden">
        {moves.map((m) => {
          const meta = CLASS_META[m.moveClassification];
          const isCurrent = currentPly === m.plyNumber;
          const isCritical = ['brilliant', 'great', 'miss', 'blunder', 'mistake'].includes(
            m.moveClassification
          );
          const heightPct =
            m.moveClassification === 'blunder'
              ? 100
              : m.moveClassification === 'miss' || m.moveClassification === 'brilliant'
                ? 92
                : m.moveClassification === 'mistake' || m.moveClassification === 'great'
                  ? 78
                  : m.moveClassification === 'inaccuracy'
                    ? 60
                    : 40;

          return (
            <button
              key={m.plyNumber}
              onClick={() => onSelectPly(m.plyNumber)}
              title={`${m.moveNumber}.${m.playerColor === 'b' ? '..' : ''} ${m.sanNotation} (${meta.label})`}
              className={`fw-timeline-bar flex-1 min-w-[3px] rounded-t-xs transition-all cursor-pointer ${
                isCurrent ? 'ring-2 ring-white z-10' : isCritical ? 'opacity-95' : 'opacity-65 hover:opacity-100'
              }`}
              style={{
                height: `${heightPct}%`,
                backgroundColor: meta.hex,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
