import React, { useId, useMemo, useRef, useState } from 'react';
import type { AnalyzedMove, MoveClassification } from '../types/chess';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  height?: number;
}

interface GraphPoint {
  ply: number;
  x: number;
  y: number;
  cp: number;
  mate: number | null;
  move: AnalyzedMove | null;
}

const VIEW_WIDTH = 420;
const MAX_CP = 800;
const PAD_Y = 8;

import { CLASSIFICATION_THEME } from '../utils/classificationTheme';

const FLAGGED_COLORS: Partial<Record<MoveClassification, { dot: string; badge: string; text: string; soft: string }>> = {
  inaccuracy: {
    dot: CLASSIFICATION_THEME.inaccuracy.bgVar,
    badge: CLASSIFICATION_THEME.inaccuracy.symbol,
    text: CLASSIFICATION_THEME.inaccuracy.fgVar,
    soft: CLASSIFICATION_THEME.inaccuracy.softVar,
  },
  mistake: {
    dot: CLASSIFICATION_THEME.mistake.bgVar,
    badge: CLASSIFICATION_THEME.mistake.symbol,
    text: CLASSIFICATION_THEME.mistake.fgVar,
    soft: CLASSIFICATION_THEME.mistake.softVar,
  },
  blunder: {
    dot: CLASSIFICATION_THEME.blunder.bgVar,
    badge: CLASSIFICATION_THEME.blunder.symbol,
    text: CLASSIFICATION_THEME.blunder.fgVar,
    soft: CLASSIFICATION_THEME.blunder.softVar,
  },
};

function formatMoveEval(cp: number, mate: number | null): string {
  if (mate !== null) {
    if (mate === 0) return '#';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function cpToY(cp: number, height: number): number {
  const midY = height / 2;
  const clamped = Math.max(-MAX_CP, Math.min(MAX_CP, cp));
  return midY - (clamped / MAX_CP) * (midY - PAD_Y);
}

function formatMoveLabel(move: AnalyzedMove | null): string {
  if (!move) return 'Start';
  return `${move.moveNumber}.${move.playerColor === 'b' ? '..' : ''} ${move.sanNotation}`;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  moves,
  currentPly,
  onSelectPly,
  height = 112,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const rawId = useId();
  const safeId = rawId.replace(/:/g, '');
  const clipAboveId = `eval-above-${safeId}`;
  const clipBelowId = `eval-below-${safeId}`;

  const midY = height / 2;

  const points = useMemo<GraphPoint[]>(() => {
    if (moves.length === 0) return [];
    const total = moves.length;
    const result: GraphPoint[] = [
      {
        ply: 0,
        x: 0,
        y: cpToY(moves[0].evaluationBefore, height),
        cp: moves[0].evaluationBefore,
        mate: moves[0].mateBefore,
        move: null,
      },
    ];
    for (let i = 0; i < total; i++) {
      const m = moves[i];
      const ply = i + 1;
      const x = (ply / total) * VIEW_WIDTH;
      result.push({
        ply,
        x,
        y: cpToY(m.evaluationAfter, height),
        cp: m.evaluationAfter,
        mate: m.mateAfter,
        move: m,
      });
    }
    return result;
  }, [moves, height]);

  if (moves.length === 0 || points.length === 0) return null;

  const lineCoords = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `M 0,${midY} L ${points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' L ')} L ${VIEW_WIDTH},${midY} Z`;

  const clampedCurrent = Math.max(0, Math.min(currentPly, points.length - 1));
  const activePoint = points[clampedCurrent];
  const hoveredPoint =
    hoverPly !== null && hoverPly >= 0 && hoverPly < points.length ? points[hoverPly] : null;

  const getPlyFromClientX = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(ratio * moves.length);
  };

  const tooltipLeftPct = hoveredPoint ? (hoveredPoint.x / VIEW_WIDTH) * 100 : 0;
  const tooltipAlign =
    tooltipLeftPct < 18 ? 'translate-x-0' : tooltipLeftPct > 82 ? '-translate-x-full' : '-translate-x-1/2';

  const hoveredFlag = hoveredPoint?.move
    ? FLAGGED_COLORS[hoveredPoint.move.moveClassification]
    : undefined;

  return (
    <div
      className="fw-eval-graph rounded-xl p-2.5 select-none"
      style={{
        backgroundColor: 'var(--surface-inset)',
        border: '1px solid var(--line)',
      }}
    >
      <div
        className="flex items-center justify-between text-[11px] mb-1.5 px-0.5"
        style={{ color: 'var(--muted)' }}
      >
        <span className="font-medium">Evaluation</span>
        <span className="flex items-center gap-2 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: 'var(--accent)', opacity: 0.7 }}
            />
            W ↑
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: 'var(--subtle)', opacity: 0.7 }}
            />
            B ↓
          </span>
          <span className="hidden sm:inline opacity-75">• Click to jump</span>
        </span>
      </div>

      <div className="relative">
        {/* Interactive floating tooltip */}
        {hoveredPoint && (
          <div
            className={`pointer-events-none absolute -top-1 -translate-y-full z-20 px-2 py-1 rounded-lg shadow-lg whitespace-nowrap text-[11px] flex items-center gap-1.5 ${tooltipAlign}`}
            style={{
              left: `${tooltipLeftPct}%`,
              backgroundColor: 'var(--surface)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
            }}
          >
            <span className="font-semibold">{formatMoveLabel(hoveredPoint.move)}</span>
            <span
              className="font-mono font-bold tabular-nums"
              style={{ color: hoveredPoint.cp >= 0 ? 'var(--accent)' : 'var(--muted)' }}
            >
              {formatMoveEval(hoveredPoint.cp, hoveredPoint.mate)}
            </span>
            {hoveredFlag && (
              <span
                className="font-mono font-extrabold text-[10px] px-1 rounded"
                style={{
                  color: hoveredFlag.text,
                  backgroundColor: hoveredFlag.soft,
                }}
              >
                {hoveredFlag.badge}
              </span>
            )}
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
          preserveAspectRatio="none"
          role="slider"
          tabIndex={0}
          aria-label="Game evaluation timeline"
          aria-valuemin={0}
          aria-valuemax={moves.length}
          aria-valuenow={clampedCurrent}
          aria-valuetext={`${formatMoveLabel(activePoint.move)}, evaluation ${formatMoveEval(activePoint.cp, activePoint.mate)}`}
          className="w-full cursor-pointer rounded-lg block focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            height: `${height}px`,
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
            outlineColor: 'var(--accent)',
          }}
          onMouseMove={(e) => setHoverPly(getPlyFromClientX(e.clientX))}
          onMouseLeave={() => setHoverPly(null)}
          onClick={(e) => onSelectPly(getPlyFromClientX(e.clientX))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSelectPly(Math.max(0, clampedCurrent - 1));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSelectPly(Math.min(moves.length, clampedCurrent + 1));
            } else if (e.key === 'Home') {
              e.preventDefault();
              onSelectPly(0);
            } else if (e.key === 'End') {
              e.preventDefault();
              onSelectPly(moves.length);
            }
          }}
        >
          <defs>
            <clipPath id={clipAboveId}>
              <rect x={0} y={0} width={VIEW_WIDTH} height={midY} />
            </clipPath>
            <clipPath id={clipBelowId}>
              <rect x={0} y={midY} width={VIEW_WIDTH} height={height - midY} />
            </clipPath>
          </defs>

          {/* Subtle horizontal guide lines (±4 pawns) */}
          <line
            x1={0}
            y1={cpToY(400, height)}
            x2={VIEW_WIDTH}
            y2={cpToY(400, height)}
            stroke="var(--line)"
            strokeOpacity="0.45"
            strokeWidth="0.75"
          />
          <line
            x1={0}
            y1={cpToY(-400, height)}
            x2={VIEW_WIDTH}
            y2={cpToY(-400, height)}
            stroke="var(--line)"
            strokeOpacity="0.45"
            strokeWidth="0.75"
          />

          {/* White advantage fill (above zero) */}
          <path
            d={areaPath}
            clipPath={`url(#${clipAboveId})`}
            fill="var(--accent)"
            fillOpacity="0.34"
          />

          {/* Black advantage fill (below zero) */}
          <path
            d={areaPath}
            clipPath={`url(#${clipBelowId})`}
            fill="var(--subtle)"
            fillOpacity="0.32"
          />

          {/* Zero baseline */}
          <line
            x1={0}
            y1={midY}
            x2={VIEW_WIDTH}
            y2={midY}
            stroke="var(--line)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Advantage curve */}
          <polyline
            fill="none"
            stroke="var(--text)"
            strokeOpacity="0.82"
            strokeWidth="1.6"
            strokeLinejoin="round"
            points={lineCoords}
          />

          {/* Classification dots (inaccuracy, mistake, blunder only) */}
          {points.map((pt) => {
            if (!pt.move) return null;
            const flag = FLAGGED_COLORS[pt.move.moveClassification];
            if (!flag) return null;
            const radius = pt.move.moveClassification === 'blunder' ? 3.4 : 2.8;
            return (
              <circle
                key={pt.ply}
                cx={pt.x}
                cy={pt.y}
                r={radius}
                fill={flag.dot}
                stroke="var(--surface)"
                strokeWidth="1"
              />
            );
          })}

          {/* Hover crosshair */}
          {hoveredPoint && (
            <g>
              <line
                x1={hoveredPoint.x}
                y1={0}
                x2={hoveredPoint.x}
                y2={height}
                stroke="var(--muted)"
                strokeWidth="1"
                strokeDasharray="2 2"
                strokeOpacity="0.8"
              />
              <circle
                cx={hoveredPoint.x}
                cy={hoveredPoint.y}
                r={3.5}
                fill="var(--text)"
                stroke="var(--surface)"
                strokeWidth="1.4"
              />
            </g>
          )}

          {/* Active ply cursor */}
          <g>
            <line
              x1={activePoint.x}
              y1={0}
              x2={activePoint.x}
              y2={height}
              stroke="var(--accent)"
              strokeWidth="1.6"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r={4}
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth="1.5"
            />
          </g>
        </svg>

        <div
          className="flex items-center justify-between text-[10px] mt-1 px-0.5 tabular-nums font-mono"
          style={{ color: 'var(--subtle)' }}
        >
          <span>+8</span>
          <span>
            Current: <strong style={{ color: 'var(--text)' }}>{formatMoveLabel(activePoint.move)}</strong>{' '}
            ({formatMoveEval(activePoint.cp, activePoint.mate)})
          </span>
          <span>-8</span>
        </div>
      </div>
    </div>
  );
};
