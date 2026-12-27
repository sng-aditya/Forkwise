import React from 'react';

interface EvalBarProps {
  scoreCp: number | null;
  scoreMate: number | null;
  orientation: 'w' | 'b';
}

export const EvalBar: React.FC<EvalBarProps> = ({ scoreCp, scoreMate, orientation }) => {
  // Compute White fill percentage (0..100)
  let whitePct = 50;
  let label = '0.0';

  if (scoreMate !== null) {
    whitePct = scoreMate > 0 ? 100 : 0;
    label = `M${Math.abs(scoreMate)}`;
  } else if (scoreCp !== null) {
    // Smooth sigmoid mapping for eval bar
    const clamped = Math.max(-1200, Math.min(1200, scoreCp));
    whitePct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
    const pawns = Math.abs(scoreCp / 100);
    label = scoreCp === 0 ? '0.0' : `${scoreCp > 0 ? '+' : '-'}${pawns.toFixed(1)}`;
  }

  const whiteOnBottom = orientation === 'w';
  const topIsWhite = !whiteOnBottom;
  const topHeight = topIsWhite ? whitePct : 100 - whitePct;

  const whiteAdvantage = (scoreMate !== null && scoreMate > 0) || (scoreCp !== null && scoreCp >= 0);

  return (
    <div
      className="fw-eval-bar w-3.5 sm:w-4 self-stretch rounded-sm overflow-hidden bg-slate-900 border border-white/15 flex flex-col relative select-none shadow-md shrink-0"
      title={`Evaluation: ${label}`}
    >
      {/* Top section */}
      <div
        className="w-full transition-all duration-500 ease-out"
        style={{
          height: `${topHeight}%`,
          backgroundColor: topIsWhite ? '#f8fafc' : '#262626',
        }}
      />
      {/* Bottom section */}
      <div
        className="w-full flex-1 transition-all duration-500 ease-out"
        style={{
          backgroundColor: whiteOnBottom ? '#f8fafc' : '#262626',
        }}
      />
      {/* Zero midpoint tick */}
      <div className="absolute left-0 right-0 top-1/2 h-[2px] -translate-y-1/2 bg-orange-400/80 pointer-events-none" />
      {/* Compact numeric advantage */}
      <span
        className={`absolute left-0 right-0 text-center text-[7px] leading-none font-extrabold tracking-tighter pointer-events-none tabular-nums ${
          whiteAdvantage
            ? whiteOnBottom
              ? 'bottom-1 text-slate-900'
              : 'top-1 text-slate-900'
            : whiteOnBottom
              ? 'top-1 text-slate-100'
              : 'bottom-1 text-slate-100'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
