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
  const labelOnWhite = whiteAdvantage;
  const labelAtBottom = whiteAdvantage ? whiteOnBottom : !whiteOnBottom;

  return (
    <div
      role="img"
      aria-label={`Position evaluation: ${label}`}
      className="fw-eval-bar w-4 sm:w-5 lg:w-6 self-stretch rounded-[4px] border border-white/15 overflow-hidden flex flex-col relative select-none shrink-0"
      title={`Evaluation: ${label}`}
    >
      {/* Top section */}
      <div
        className="w-full transition-all duration-200 ease-out"
        style={{
          height: `${topHeight}%`,
          backgroundColor: topIsWhite ? '#f8fafc' : '#18181b',
        }}
      />
      {/* Bottom section */}
      <div
        className="w-full flex-1 transition-all duration-200 ease-out"
        style={{
          backgroundColor: whiteOnBottom ? '#f8fafc' : '#18181b',
        }}
      />
      {/* Zero midpoint tick */}
      <div
        aria-hidden="true"
        className="fw-eval-midpoint absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 pointer-events-none"
      />
      {/* Readable numeric advantage with explicit contrast-safe ink */}
      <span
        aria-hidden="true"
        className={`fw-eval-label absolute left-0 right-0 text-center text-[8px] sm:text-[9px] leading-none font-bold tracking-tighter pointer-events-none tabular-nums px-0 ${
          labelAtBottom ? 'bottom-1' : 'top-1'
        }`}
        style={{
          color: labelOnWhite ? '#0f172a' : '#f8fafc',
        }}
      >
        {label}
      </span>
    </div>
  );
};
