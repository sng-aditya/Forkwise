import React from 'react';
import type { AnalyzedMove } from '../types/chess';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({ moves, currentPly, onSelectPly }) => {
  if (moves.length === 0) return null;

  const width = 320;
  const height = 84;
  const midY = height / 2;

  const values = [moves[0].evaluationBefore, ...moves.map((m) => m.evaluationAfter)];
  const maxCp = 800;

  const points = values.map((cp, idx) => {
    const x = values.length === 1 ? width / 2 : (idx / (values.length - 1)) * width;
    const clamped = Math.max(-maxCp, Math.min(maxCp, cp));
    const y = midY - (clamped / maxCp) * (midY - 6);
    return { x, y, idx };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `M 0,${midY} L ${points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' L ')} L ${width},${midY} Z`;

  const activePoint = points[Math.min(currentPly, points.length - 1)];

  return (
    <div className="fw-eval-graph bg-slate-950/70 rounded-xl border border-white/10 p-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1 px-1">
        <span>Evaluation Graph (White ↑ / Black ↓)</span>
        <span>Click to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-20 cursor-pointer rounded-md bg-slate-900/90"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const ply = Math.round(ratio * moves.length);
          onSelectPly(ply);
        }}
      >
        <line
          x1={0}
          y1={midY}
          x2={width}
          y2={midY}
          stroke="#475569"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <path d={areaPath} fill="rgba(248, 250, 252, 0.22)" />
        <polyline fill="none" stroke="#e2e8f0" strokeWidth="1.6" points={polyline} />

        {moves.map((m, idx) => {
          const cls = m.moveClassification;
          if (cls !== 'blunder' && cls !== 'mistake' && cls !== 'brilliant' && cls !== 'miss') {
            return null;
          }
          const pt = points[idx + 1];
          if (!pt) return null;
          const color =
            cls === 'blunder'
              ? '#ca3431'
              : cls === 'miss'
                ? '#ff7769'
                : cls === 'brilliant'
                  ? '#1baca6'
                  : '#e58f2a';
          return <circle key={m.plyNumber} cx={pt.x} cy={pt.y} r={3} fill={color} />;
        })}

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={0}
              x2={activePoint.x}
              y2={height}
              stroke="#38bdf8"
              strokeWidth="1.4"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r={3.5} fill="#38bdf8" />
          </>
        )}
      </svg>
    </div>
  );
};
