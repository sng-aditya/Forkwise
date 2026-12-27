import React, { useEffect, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { BoardTheme, MoveClassification, PieceTheme } from '../types/chess';
import { ChessPiece } from '../utils/chessPieces';

export const BOARD_THEMES: Record<
  BoardTheme,
  { name: string; light: string; dark: string; highlight: string; selected: string }
> = {
  emerald: {
    name: 'Tournament Green',
    light: '#eeeed2',
    dark: '#769656',
    highlight: 'rgba(246, 246, 105, 0.55)',
    selected: 'rgba(186, 202, 68, 0.75)',
  },
  classic: {
    name: 'Classic Wood',
    light: '#f0d9b5',
    dark: '#b58863',
    highlight: 'rgba(255, 224, 92, 0.48)',
    selected: 'rgba(130, 151, 105, 0.72)',
  },
  walnut: {
    name: 'Walnut Heritage',
    light: '#e8d5b5',
    dark: '#7c5337',
    highlight: 'rgba(245, 208, 97, 0.46)',
    selected: 'rgba(155, 114, 72, 0.68)',
  },
  slate: {
    name: 'Midnight Slate',
    light: '#cbd5e1',
    dark: '#64748b',
    highlight: 'rgba(56, 189, 248, 0.4)',
    selected: 'rgba(14, 165, 233, 0.55)',
  },
  ocean: {
    name: 'Deep Ocean',
    light: '#dee3e6',
    dark: '#6c8ea4',
    highlight: 'rgba(250, 204, 21, 0.42)',
    selected: 'rgba(59, 130, 246, 0.52)',
  },
  ice: {
    name: 'Icy Glass',
    light: '#e7f0f5',
    dark: '#8ca2b5',
    highlight: 'rgba(125, 211, 252, 0.48)',
    selected: 'rgba(56, 189, 248, 0.6)',
  },
  sage: {
    name: 'Sage Mist',
    light: '#e9efe6',
    dark: '#7a9378',
    highlight: 'rgba(217, 249, 157, 0.5)',
    selected: 'rgba(132, 204, 22, 0.52)',
  },
  coral: {
    name: 'Warm Coral',
    light: '#f5e6dc',
    dark: '#b96f5b',
    highlight: 'rgba(253, 224, 71, 0.45)',
    selected: 'rgba(249, 115, 22, 0.5)',
  },
  burgundy: {
    name: 'Royal Burgundy',
    light: '#efe1dc',
    dark: '#85464f',
    highlight: 'rgba(251, 191, 36, 0.46)',
    selected: 'rgba(217, 70, 95, 0.52)',
  },
  newspaper: {
    name: 'Newspaper Minimal',
    light: '#f4f4f1',
    dark: '#a3a39e',
    highlight: 'rgba(250, 204, 21, 0.44)',
    selected: 'rgba(100, 116, 139, 0.52)',
  },
};

// Choose the neutral ink with the higher contrast on each square.
function coordinateInk(hex: string): string {
  const channels = hex.slice(1).match(/.{2}/g) || [];
  const [r, g, b] = channels.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}

export const CLASSIFICATION_BADGE: Record<
  MoveClassification,
  { label: string; bg: string; ring: string; title: string }
> = {
  brilliant: { label: '!!', bg: '#1baca6', ring: 'rgba(27,172,166,0.45)', title: 'Brilliant' },
  great: { label: '!', bg: '#4e89c4', ring: 'rgba(78,137,196,0.45)', title: 'Great' },
  best: { label: '★', bg: '#81b64c', ring: 'rgba(129,182,76,0.42)', title: 'Best' },
  excellent: { label: '✓', bg: '#96bc4b', ring: 'rgba(150,188,75,0.35)', title: 'Excellent' },
  good: { label: '✓', bg: '#739f49', ring: 'rgba(115,159,73,0.3)', title: 'Good' },
  book: { label: 'B', bg: '#a88865', ring: 'rgba(168,136,101,0.35)', title: 'Book' },
  inaccuracy: { label: '?!', bg: '#56b4e9', ring: 'rgba(86,180,233,0.45)', title: 'Inaccuracy' },
  mistake: { label: '?', bg: '#e6912c', ring: 'rgba(230,145,44,0.45)', title: 'Mistake' },
  miss: { label: '✕', bg: '#ff6b5c', ring: 'rgba(255,107,92,0.45)', title: 'Miss' },
  blunder: { label: '??', bg: '#db3832', ring: 'rgba(219,56,50,0.5)', title: 'Blunder' },
};

const renderBadgeGlyph = (cls: MoveClassification, label: string) => {
  if (cls === 'book') {
    return (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-none stroke-current" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  return <span className="leading-none tracking-tighter font-black">{label}</span>;
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

interface TrackedPiece {
  id: string;
  square: Square;
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
}

interface ChessBoardProps {
  fen: string;
  orientation: 'w' | 'b';
  theme: BoardTheme;
  pieceTheme: PieceTheme;
  interactive: boolean;
  allowedColor?: 'w' | 'b' | 'both';
  lastMove?: { from: string; to: string } | null;
  bestMoveArrow?: { from: string; to: string } | null;
  hintArrow?: { from: string; to: string } | null;
  premoveColor?: 'w' | 'b';
  queuedPremove?: { from: string; to: string } | null;
  onPremove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => void;
  showAnnotationTools?: boolean;
  moveBadge?: { square: string; classification: MoveClassification } | null;
  gameResult?: { result: string; reason?: string | null } | null;
  onMove: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean;
}

function squareToPercent(sq: string, orientation: 'w' | 'b'): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  theme,
  pieceTheme,
  interactive,
  allowedColor = 'both',
  lastMove,
  bestMoveArrow,
  hintArrow,
  premoveColor,
  queuedPremove,
  onPremove,
  showAnnotationTools = false,
  moveBadge,
  gameResult,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const nextIdRef = useRef(1);
  const promoBackdropDownRef = useRef(false);
  const prevPiecesRef = useRef<Map<Square, TrackedPiece>>(new Map());

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [focusSquare, setFocusSquare] = useState<Square>(orientation === 'w' ? 'a8' : 'h1');
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
    premove?: boolean;
  } | null>(null);

  const [dragState, setDragState] = useState<{
    from: Square;
    piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' };
    x: number;
    y: number;
    size: number;
  } | null>(null);

  // Right-click user drawn arrows
  const [userArrows, setUserArrows] = useState<Array<{ from: Square; to: Square }>>([]);
  const [rightDragFrom, setRightDragFrom] = useState<Square | null>(null);
  const [arrowPreview, setArrowPreview] = useState<Square | null>(null);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [markedSquares, setMarkedSquares] = useState<Square[]>([]);

  useEffect(() => {
    setUserArrows([]);
    setMarkedSquares([]);
    setArrowPreview(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  useEffect(() => {
    if (!showAnnotationTools) setAnnotationMode(false);
  }, [showAnnotationTools]);

  const chess = (() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  })();
  const turn = chess.turn();
  const isPremove = Boolean(premoveColor && turn !== premoveColor && onPremove);
  const movePosition = (() => {
    if (!isPremove) return chess;
    const fields = fen.split(' ');
    fields[1] = premoveColor!;
    fields[3] = '-';
    try { return new Chess(fields.join(' ')); } catch { return chess; }
  })();
  const inCheck = chess.inCheck();
  const board = chess.board();
  const themeColors = BOARD_THEMES[theme];

  // Reconcile tracked pieces for smooth 60fps CSS transform animations
  const currentBoardMap = new Map<Square, { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' }>();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p) {
        const sq = `${FILES[c]}${RANKS[r]}` as Square;
        currentBoardMap.set(sq, { type: p.type, color: p.color });
      }
    }
  }

  const nextTrackedMap = new Map<Square, TrackedPiece>();
  const usedPrevSquares = new Set<Square>();

  // 1. Keep stationary identical pieces
  for (const [sq, piece] of currentBoardMap.entries()) {
    const prev = prevPiecesRef.current.get(sq);
    if (prev && prev.type === piece.type && prev.color === piece.color) {
      nextTrackedMap.set(sq, { ...prev, square: sq });
      usedPrevSquares.add(sq);
    }
  }

  // 2. Match moved pieces by (color, type) from unused previous squares
  for (const [sq, piece] of currentBoardMap.entries()) {
    if (nextTrackedMap.has(sq)) continue;

    // Prefer lastMove.from if it matches
    let matchedPrevSq: Square | null = null;
    if (lastMove && lastMove.to === sq) {
      const fromSq = lastMove.from as Square;
      const fromPrev = prevPiecesRef.current.get(fromSq);
      if (fromPrev && !usedPrevSquares.has(fromSq) && fromPrev.color === piece.color) {
        matchedPrevSq = fromSq;
      }
    }

    if (!matchedPrevSq) {
      for (const [prevSq, prevPiece] of prevPiecesRef.current.entries()) {
        if (
          !usedPrevSquares.has(prevSq) &&
          prevPiece.type === piece.type &&
          prevPiece.color === piece.color
        ) {
          matchedPrevSq = prevSq;
          break;
        }
      }
    }

    if (matchedPrevSq) {
      const prevPiece = prevPiecesRef.current.get(matchedPrevSq)!;
      usedPrevSquares.add(matchedPrevSq);
      nextTrackedMap.set(sq, {
        id: prevPiece.id,
        square: sq,
        type: piece.type,
        color: piece.color,
      });
    } else {
      nextTrackedMap.set(sq, {
        id: `pc-${nextIdRef.current++}`,
        square: sq,
        type: piece.type,
        color: piece.color,
      });
    }
  }

  useEffect(() => {
    prevPiecesRef.current = nextTrackedMap;
  });

  const trackedPieces = Array.from(nextTrackedMap.values()).sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  const legalTargets = new Map<string, boolean>();
  if (selectedSquare && interactive) {
    const moves = movePosition.moves({ square: selectedSquare, verbose: true });
    for (const m of moves) {
      legalTargets.set(m.to, Boolean(m.captured));
    }
    if (isPremove) {
      const piece = chess.get(selectedSquare);
      if (piece?.type === 'p') {
        const rank = Number(selectedSquare[1]) + (piece.color === 'w' ? 1 : -1);
        for (const offset of [-1, 1]) {
          const file = FILES.indexOf(selectedSquare[0]) + offset;
          if (file < 0 || file > 7 || rank < 1 || rank > 8) continue;
          const target = `${FILES[file]}${rank}` as Square;
          if (!chess.get(target)) legalTargets.set(target, true);
        }
      }
    }
  }

  const canControlPiece = (pieceColor: 'w' | 'b') => {
    if (!interactive) return false;
    if (pieceColor !== (isPremove ? premoveColor : turn)) return false;
    if (allowedColor !== 'both' && pieceColor !== allowedColor) return false;
    return true;
  };

  const tryExecuteMove = (from: Square, to: Square) => {
    const piece = chess.get(from);
    if (!piece) return false;
    if (isPremove && !legalTargets.has(to)) return false;

    const isPromo =
      piece.type === 'p' &&
      ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));

    if (isPromo) {
      const legal = isPremove ? legalTargets.has(to) :
        movePosition.moves({ square: from, verbose: true }).some((m) => m.to === to);
      if (legal) {
        setPendingPromotion({ from, to, color: piece.color, premove: isPremove });
        setSelectedSquare(null);
        return true;
      }
      return false;
    }

    if (isPremove) {
      onPremove?.(from, to);
      setSelectedSquare(null);
      return true;
    }
    const ok = onMove(from, to);
    if (ok) {
      setSelectedSquare(null);
    }
    return ok;
  };

  const getSquareFromCoords = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
    const col = Math.floor((relX / rect.width) * 8);
    const row = Math.floor((relY / rect.height) * 8);
    const file = orientation === 'w' ? FILES[col] : FILES[7 - col];
    const rank = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
    return `${file}${rank}` as Square;
  };

  const handlePointerDown = (e: React.PointerEvent, sq: Square) => {
    if (e.button === 2 || (e.button === 0 && annotationMode)) {
      e.preventDefault();
      setRightDragFrom(sq);
      setArrowPreview(sq);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0 || pendingPromotion) return;
    if (userArrows.length > 0) setUserArrows([]);

    const piece = chess.get(sq);

    if (selectedSquare && legalTargets.has(sq)) {
      setDragState(null);
      tryExecuteMove(selectedSquare, sq);
      return;
    }

    if (piece && canControlPiece(piece.color)) {
      setSelectedSquare(sq);
      const rect = boardRef.current?.getBoundingClientRect();
      const sqSize = rect ? rect.width / 8 : 64;
      setDragState({
        from: sq,
        piece: { type: piece.type, color: piece.color },
        x: e.clientX,
        y: e.clientY,
        size: sqSize,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (rightDragFrom) {
      setArrowPreview(getSquareFromCoords(e.clientX, e.clientY));
      return;
    }
    if (!dragState) return;
    setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (rightDragFrom) {
      const targetSq = getSquareFromCoords(e.clientX, e.clientY);
      if (targetSq && targetSq !== rightDragFrom) {
        setUserArrows((prev) => {
          const exists = prev.some((a) => a.from === rightDragFrom && a.to === targetSq);
          return exists
            ? prev.filter((a) => !(a.from === rightDragFrom && a.to === targetSq))
            : [...prev, { from: rightDragFrom, to: targetSq }];
        });
      } else if (targetSq === rightDragFrom) {
        setMarkedSquares(prev => prev.includes(targetSq) ? prev.filter(s => s !== targetSq) : [...prev, targetSq]);
      }
      setRightDragFrom(null);
      setArrowPreview(null);
      return;
    }

    if (!dragState) return;
    const targetSq = getSquareFromCoords(e.clientX, e.clientY);
    if (targetSq && targetSq !== dragState.from) {
      tryExecuteMove(dragState.from, targetSq);
    }
    setDragState(null);
  };

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const handleSquareKey = (event: React.KeyboardEvent, square: Square, _row: number, _col: number) => {
    // Allow Arrow keys to bubble up to the app so Left/Right always step moves
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (!interactive || pendingPromotion) return;
      if (selectedSquare && legalTargets.has(square)) {
        tryExecuteMove(selectedSquare, square);
      } else {
        const piece = chess.get(square);
        setSelectedSquare(piece && canControlPiece(piece.color) && selectedSquare !== square ? square : null);
      }
    } else if (event.key === 'Escape') {
      setSelectedSquare(null);
    }
  };

  const activeArrow = hintArrow || bestMoveArrow;
  const arrowColor = hintArrow ? '#3b82f6' : 'rgba(21, 120, 27, 0.78)';

  const renderArrow = (from: string, to: string, color: string, key: string) => {
    const start = squareToPercent(from, orientation);
    const end = squareToPercent(to, orientation);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const shorten = 2.6;
    const ex = end.x - (dx / len) * shorten;
    const ey = end.y - (dy / len) * shorten;
    const markerId = `arrowhead-${key}`;

    const knight = (Math.abs(dx) === 12.5 && Math.abs(dy) === 25) ||
      (Math.abs(dx) === 25 && Math.abs(dy) === 12.5);
    const elbowX = Math.abs(dx) > Math.abs(dy) ? end.x : start.x;
    const elbowY = Math.abs(dx) > Math.abs(dy) ? start.y : end.y;
    const finalDx = knight ? end.x - elbowX : dx;
    const finalDy = knight ? end.y - elbowY : dy;
    const finalLen = Math.hypot(finalDx, finalDy) || 1;
    const pathEndX = knight ? end.x - finalDx / finalLen * shorten : ex;
    const pathEndY = knight ? end.y - finalDy / finalLen * shorten : ey;

    return (
      <g key={key}>
        <defs>
          <marker
            id={markerId}
            markerWidth="3.5"
            markerHeight="3.5"
            refX="2.3"
            refY="1.75"
            orient="auto"
          >
            <polygon points="0 0, 3.5 1.75, 0 3.5" fill={color} opacity="0.9" />
          </marker>
        </defs>
        <polyline
          points={knight
            ? `${start.x},${start.y} ${elbowX},${elbowY} ${pathEndX},${pathEndY}`
            : `${start.x},${start.y} ${pathEndX},${pathEndY}`}
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="butt"
          strokeLinejoin="round"
          opacity="0.85"
          markerEnd={`url(#${markerId})`}
        />
      </g>
    );
  };

  return (
    <>
    <div
      className="relative select-none w-full aspect-square max-w-[680px] rounded-md overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.45)] ring-1 ring-black/40"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Square Grid */}
      <div
        ref={boardRef}
        role="group"
        aria-label="Chessboard. Use arrow keys to navigate and Enter to select or move."
        className="grid grid-cols-8 grid-rows-8 w-full h-full touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDragState(null);
          setRightDragFrom(null);
          setArrowPreview(null);
        }}
      >
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const boardRow = RANKS.indexOf(rank);
            const boardCol = FILES.indexOf(file);
            const isLight = (boardRow + boardCol) % 2 === 0;
            const piece = board[boardRow][boardCol];

            const isSelected = selectedSquare === sq;
            const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isLegalTarget = legalTargets.has(sq);
            const isCaptureTarget = legalTargets.get(sq) === true;
            const isCheckSquare = inCheck && piece?.type === 'k' && piece.color === turn;

            return (
              <div
                key={sq}
                data-square={sq}
                role="button"
                tabIndex={interactive && focusSquare === sq ? 0 : -1}
                aria-label={`${sq}, ${piece ? (piece.color === 'w' ? 'white ' : 'black ') + ({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[piece.type]) : 'empty'}${isLegalTarget ? ', legal move' : ''}${isCheckSquare ? ', check' : ''}`}
                aria-pressed={isSelected}
                onFocus={() => setFocusSquare(sq)}
                onKeyDown={e => handleSquareKey(e, sq, rIdx, fIdx)}
                onPointerDown={(e) => handlePointerDown(e, sq)}
                style={{ backgroundColor: isLight ? themeColors.light : themeColors.dark }}
                className="relative flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
              >
                {isLastMove && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: themeColors.highlight }}
                  />
                )}
                {isSelected && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: themeColors.selected }}
                  />
                )}
                {markedSquares.includes(sq) && (
                  <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: 'rgba(245, 158, 11, 0.55)' }} />
                )}
                {isCheckSquare && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(220,38,38,0.45) 55%, transparent 75%)',
                    }}
                  />
                )}

                {fIdx === 0 && (
                  <span
                    className="absolute top-0.5 left-1 text-[11px] font-bold leading-none pointer-events-none"
                    style={{ color: coordinateInk(isLight ? themeColors.light : themeColors.dark) }}
                  >
                    {rank}
                  </span>
                )}
                {rIdx === 7 && (
                  <span
                    className="absolute bottom-0.5 right-1 text-[11px] font-bold leading-none pointer-events-none"
                    style={{ color: coordinateInk(isLight ? themeColors.light : themeColors.dark) }}
                  >
                    {file}
                  </span>
                )}

                {isLegalTarget && !isCaptureTarget && (
                  <div className="w-[28%] h-[28%] rounded-full bg-black/25 pointer-events-none z-10" />
                )}
                {isLegalTarget && isCaptureTarget && (
                  <div className="absolute inset-[6%] rounded-full border-[5px] border-black/25 pointer-events-none z-10" />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Smooth 60fps Animated Pieces Layer */}
      <div className="absolute inset-0 pointer-events-none z-10">
        {trackedPieces.map((tp) => {
          const isDraggingSource = dragState?.from === tp.square;
          if (isDraggingSource) return null;

          const fileIdx = FILES.indexOf(tp.square[0]);
          const rankIdx = RANKS.indexOf(tp.square[1]);
          const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
          const row = orientation === 'w' ? rankIdx : 7 - rankIdx;

          return (
            <div
              key={tp.id}
              className="absolute top-0 left-0 w-[12.5%] h-[12.5%] flex items-center justify-center p-[0.25%] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              style={{
                transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
              }}
            >
              <ChessPiece type={tp.type} color={tp.color} theme={pieceTheme} />
            </div>
          );
        })}
      </div>

      {/* Lichess-style classification badge on destination square (only ?!, ?, ??) */}
      {moveBadge &&
        (moveBadge.classification === 'inaccuracy' ||
          moveBadge.classification === 'mistake' ||
          moveBadge.classification === 'blunder') &&
        (() => {
          const fileIdx = FILES.indexOf(moveBadge.square[0]);
          const rankIdx = RANKS.indexOf(moveBadge.square[1]);
          const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
          const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
          const meta = CLASSIFICATION_BADGE[moveBadge.classification];

          return (
            <div
              key={`${moveBadge.square}-${moveBadge.classification}`}
              className="badge-pop absolute z-30 pointer-events-none w-[20px] h-[20px] sm:w-[24px] sm:h-[24px] rounded-full flex items-center justify-center text-[10px] sm:text-[12px] font-black text-white shadow-md"
              style={{
                right: `calc(${(7 - col) * 12.5}% + 2px)`,
                top: `calc(${row * 12.5}% + 2px)`,
                backgroundColor: meta.bg,
                boxShadow: '0 2px 6px rgba(0,0,0,0.42)',
              }}
              title={meta.title}
            >
              {renderBadgeGlyph(moveBadge.classification, meta.label)}
            </div>
          );
        })()}

      {/* Lichess-style Winner / Loser / Draw / Flag / Resign King Badges */}
      {gameResult && (gameResult.result === '1-0' || gameResult.result === '0-1' || gameResult.result === '1/2-1/2') && (() => {
        const board = chess.board();
        let wKingSq: string | null = null;
        let bKingSq: string | null = null;
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p?.type === 'k') {
              if (p.color === 'w') wKingSq = p.square;
              else bKingSq = p.square;
            }
          }
        }
        const reasonLower = (gameResult.reason || '').toLowerCase();
        const isResignOrFlag = reasonLower.includes('resign') || reasonLower.includes('time') || reasonLower.includes('flag');
        const renderKingBadge = (sq: string | null, bg: string, glyph: 'crown' | 'flag' | 'half' | 'hash', title: string) => {
          if (!sq) return null;
          const fi = FILES.indexOf(sq[0]);
          const ri = RANKS.indexOf(sq[1]);
          const col = orientation === 'w' ? fi : 7 - fi;
          const row = orientation === 'w' ? ri : 7 - ri;
          return (
            <div
              key={`kbadge-${sq}`}
              className="badge-pop absolute z-30 pointer-events-none w-[20px] h-[20px] sm:w-[24px] sm:h-[24px] rounded-full flex items-center justify-center text-white shadow-md"
              style={{
                right: `calc(${(7 - col) * 12.5}% + 2px)`,
                top: `calc(${row * 12.5}% + 2px)`,
                backgroundColor: bg,
                boxShadow: '0 2px 6px rgba(0,0,0,0.48)',
              }}
              title={title}
            >
              {glyph === 'flag' ? (
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                  <path d="M5 3v18h2v-7h5l1 2h6V6h-5l-1-2H5z" />
                </svg>
              ) : glyph === 'crown' ? (
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
                  <path d="M3 18h18v2H3v-2zm0-3L2 6l5 4 5-6 5 6 5-4-1 9H3z" />
                </svg>
              ) : glyph === 'half' ? (
                <span className="text-[11px] font-black leading-none">½</span>
              ) : (
                <span className="text-[12px] font-black leading-none">#</span>
              )}
            </div>
          );
        };
        if (gameResult.result === '1/2-1/2') {
          return (
            <>
              {renderKingBadge(wKingSq, '#8a8f98', 'half', 'Draw')}
              {renderKingBadge(bKingSq, '#8a8f98', 'half', 'Draw')}
            </>
          );
        }
        const whiteWon = gameResult.result === '1-0';
        return (
          <>
            {renderKingBadge(whiteWon ? wKingSq : bKingSq, '#629924', 'crown', whiteWon ? 'White wins' : 'Black wins')}
            {renderKingBadge(whiteWon ? bKingSq : wKingSq, '#db3832', isResignOrFlag ? 'flag' : 'hash', isResignOrFlag ? 'Resigned / Flagged' : 'Checkmated')}
          </>
        );
      })()}

      {/* Arrows SVG Overlay */}
      {(activeArrow || queuedPremove || userArrows.length > 0 || (rightDragFrom && arrowPreview)) && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none z-20">
          {activeArrow && renderArrow(activeArrow.from, activeArrow.to, arrowColor, 'engine')}
          {queuedPremove && renderArrow(queuedPremove.from, queuedPremove.to, '#60a5fa', 'premove')}
          {rightDragFrom && arrowPreview && rightDragFrom !== arrowPreview &&
            renderArrow(rightDragFrom, arrowPreview, '#f59e0b', 'preview')}
          {userArrows.map((ua, idx) =>
            renderArrow(ua.from, ua.to, '#f59e0b', `user-${idx}`)
          )}
        </svg>
      )}

      {/* Dragging ghost piece */}
      {dragState && (
        <div
          className="fixed pointer-events-none z-50 scale-110"
          style={{
            left: dragState.x - dragState.size * 0.48,
            top: dragState.y - dragState.size * 0.48,
            width: dragState.size * 0.96,
            height: dragState.size * 0.96,
          }}
        >
          <ChessPiece type={dragState.piece.type} color={dragState.piece.color} theme={pieceTheme} />
        </div>
      )}

      {/* Promotion Modal */}
      {pendingPromotion && (
        <div
          className="absolute inset-0 bg-black/65 backdrop-blur-sm z-40 flex items-center justify-center p-4"
          onPointerDown={(e) => {
            promoBackdropDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && promoBackdropDownRef.current) {
              setPendingPromotion(null);
            }
            promoBackdropDownRef.current = false;
          }}
        >
          <div
            className="bg-[#17251e] border border-[#3a5141] rounded-2xl p-5 shadow-2xl flex flex-col items-center gap-4 max-w-sm w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-center">
              <div className="text-xs font-bold uppercase tracking-widest text-[#9bc9a8]">
                Pawn Promotion
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Choose a piece</div>
            </div>
            <div className="grid grid-cols-4 gap-2.5 w-full">
              {([
                { p: 'q', label: 'Queen' },
                { p: 'r', label: 'Rook' },
                { p: 'b', label: 'Bishop' },
                { p: 'n', label: 'Knight' },
              ] as const).map(({ p, label }) => (
                <button
                  key={p}
                  onClick={() => {
                    if (pendingPromotion.premove) {
                      onPremove?.(pendingPromotion.from, pendingPromotion.to, p);
                    } else {
                      onMove(pendingPromotion.from, pendingPromotion.to, p);
                    }
                    setPendingPromotion(null);
                  }}
                  className="group flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl bg-[#213529] hover:bg-[#304b37] border border-[#405746] hover:border-[#a8d58d] transition cursor-pointer"
                >
                  <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <ChessPiece
                      type={p}
                      color={pendingPromotion.color}
                      theme={pieceTheme}
                      className="w-full h-full"
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-[#d7e4d4]">{label}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingPromotion(null)}
              className="text-xs text-[#9bae9e] hover:text-white px-4 py-1 rounded-lg hover:bg-white/5 transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
    </>
  );
};
