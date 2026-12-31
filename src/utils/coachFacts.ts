import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export type CoachFactType =
  | 'check'
  | 'checkmate'
  | 'stalemate'
  | 'draw'
  | 'capture'
  | 'castling'
  | 'promotion'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'hanging_piece'
  | 'material_change'
  | 'missed_mate'
  | 'allowed_mate'
  | 'only_good_move'
  | 'development'
  | 'passed_pawn'
  | 'open_file'
  | 'book';

export interface VerifiedFact {
  type: CoachFactType;
  squares: string[];
  pieces: string[];
  evidence: string[];
}

export interface ExtractCoachFactsInput {
  fenBefore: string;
  fenAfter?: string;
  moveUci: string;
  moveSan?: string;
  engineLineUci?: string[];
  secondLineGapWc?: number | null;
  mateBefore?: number | null;
  mateAfter?: number | null;
  isBook?: boolean;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const ONLY_GOOD_MOVE_WC_GAP = 0.20;

const FILES = 'abcdefgh';

const ROOK_DIRS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const BISHOP_DIRS: ReadonlyArray<[number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const KNIGHT_OFFSETS: ReadonlyArray<[number, number]> = [
  [2, 1],
  [2, -1],
  [-2, 1],
  [-2, -1],
  [1, 2],
  [1, -2],
  [-1, 2],
  [-1, -2],
];

const WHITE_DEV_SQUARES = new Set(['b1', 'c1', 'f1', 'g1']);
const BLACK_DEV_SQUARES = new Set(['b8', 'c8', 'f8', 'g8']);

function toCoords(square: string): [number, number] {
  return [FILES.indexOf(square[0]), Number(square[1]) - 1];
}

function toSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function pieceLabel(type: PieceSymbol): string {
  return PIECE_NAMES[type];
}

function materialBalance(chess: Chess, perspective: Color): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const val = PIECE_VALUES[cell.type];
      total += cell.color === perspective ? val : -val;
    }
  }
  return total;
}

/**
 * Returns all squares currently attacked by the piece standing on `origin`.
 */
function getPieceAttackedSquares(chess: Chess, origin: Square): Square[] {
  const piece = chess.get(origin);
  if (!piece) return [];

  const [f, r] = toCoords(origin);
  const attacked: Square[] = [];

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      const sq = toSquare(f + df, r + dir);
      if (sq) attacked.push(sq);
    }
    return attacked;
  }

  if (piece.type === 'n') {
    for (const [df, dr] of KNIGHT_OFFSETS) {
      const sq = toSquare(f + df, r + dr);
      if (sq) attacked.push(sq);
    }
    return attacked;
  }

  if (piece.type === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const sq = toSquare(f + df, r + dr);
        if (sq) attacked.push(sq);
      }
    }
    return attacked;
  }

  const dirs =
    piece.type === 'r'
      ? ROOK_DIRS
      : piece.type === 'b'
        ? BISHOP_DIRS
        : [...ROOK_DIRS, ...BISHOP_DIRS];

  for (const [df, dr] of dirs) {
    let nf = f + df;
    let nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const sq = toSquare(nf, nr)!;
      attacked.push(sq);
      if (chess.get(sq)) break;
      nf += df;
      nr += dr;
    }
  }

  return attacked;
}

function getAttackers(chess: Chess, target: Square, byColor: Color): Square[] {
  const attackers: Square[] = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== byColor) continue;
      if (getPieceAttackedSquares(chess, cell.square).includes(target)) {
        attackers.push(cell.square);
      }
    }
  }
  return attackers;
}

function detectFork(
  chessAfter: Chess,
  movedTo: Square,
  moverColor: Color
): VerifiedFact | null {
  const moverPiece = chessAfter.get(movedTo);
  if (!moverPiece || moverPiece.color !== moverColor) return null;

  const oppColor = oppositeColor(moverColor);
  const attackerVal = PIECE_VALUES[moverPiece.type];
  const targets: Array<{ square: Square; type: PieceSymbol; reason: string }> = [];

  for (const sq of getPieceAttackedSquares(chessAfter, movedTo)) {
    const target = chessAfter.get(sq);
    if (!target || target.color !== oppColor) continue;

    const isKing = target.type === 'k';
    const isHigherValue = PIECE_VALUES[target.type] > attackerVal;
    const isUndefended = !chessAfter.isAttacked(sq, oppColor);

    if (isKing || isHigherValue || isUndefended) {
      const reason = isKing
        ? 'king in check'
        : isHigherValue
          ? `higher-value ${pieceLabel(target.type)}`
          : `undefended ${pieceLabel(target.type)}`;
      targets.push({ square: sq, type: target.type, reason });
    }
  }

  if (targets.length < 2) return null;

  return {
    type: 'fork',
    squares: [movedTo, ...targets.map((t) => t.square)],
    pieces: [pieceLabel(moverPiece.type), ...targets.map((t) => pieceLabel(t.type))],
    evidence: [
      `${pieceLabel(moverPiece.type)} on ${movedTo} attacks ${targets
        .map((t) => `${t.reason} on ${t.square}`)
        .join(' and ')}`,
    ],
  };
}

function detectPinsAndSkewers(
  chessAfter: Chess,
  movedTo: Square,
  moverColor: Color
): VerifiedFact[] {
  const moverPiece = chessAfter.get(movedTo);
  if (!moverPiece || moverPiece.color !== moverColor) return [];
  if (moverPiece.type !== 'b' && moverPiece.type !== 'r' && moverPiece.type !== 'q') {
    return [];
  }

  const dirs =
    moverPiece.type === 'r'
      ? ROOK_DIRS
      : moverPiece.type === 'b'
        ? BISHOP_DIRS
        : [...ROOK_DIRS, ...BISHOP_DIRS];

  const [f, r] = toCoords(movedTo);
  const oppColor = oppositeColor(moverColor);
  const facts: VerifiedFact[] = [];

  for (const [df, dr] of dirs) {
    let nf = f + df;
    let nr = r + dr;
    let first: { square: Square; type: PieceSymbol; color: Color } | null = null;
    let second: { square: Square; type: PieceSymbol; color: Color } | null = null;

    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const sq = toSquare(nf, nr)!;
      const cell = chessAfter.get(sq);
      if (cell) {
        if (!first) {
          if (cell.color !== oppColor) break;
          first = { square: sq, ...cell };
        } else {
          if (cell.color === oppColor) {
            second = { square: sq, ...cell };
          }
          break;
        }
      }
      nf += df;
      nr += dr;
    }

    if (!first || !second) continue;

    const firstVal = PIECE_VALUES[first.type];
    const secondVal = PIECE_VALUES[second.type];

    if (second.type === 'k') {
      facts.push({
        type: 'pin',
        squares: [movedTo, first.square, second.square],
        pieces: [pieceLabel(moverPiece.type), pieceLabel(first.type), 'king'],
        evidence: [
          `${pieceLabel(moverPiece.type)} on ${movedTo} pins ${pieceLabel(first.type)} on ${first.square} to king on ${second.square}`,
        ],
      });
    } else if (first.type === 'k') {
      facts.push({
        type: 'skewer',
        squares: [movedTo, first.square, second.square],
        pieces: [pieceLabel(moverPiece.type), 'king', pieceLabel(second.type)],
        evidence: [
          `${pieceLabel(moverPiece.type)} on ${movedTo} skewers king on ${first.square} with ${pieceLabel(second.type)} on ${second.square} behind`,
        ],
      });
    } else if (secondVal > firstVal && secondVal >= 3) {
      facts.push({
        type: 'pin',
        squares: [movedTo, first.square, second.square],
        pieces: [pieceLabel(moverPiece.type), pieceLabel(first.type), pieceLabel(second.type)],
        evidence: [
          `${pieceLabel(moverPiece.type)} on ${movedTo} pins ${pieceLabel(first.type)} on ${first.square} to ${pieceLabel(second.type)} on ${second.square}`,
        ],
      });
    } else if (firstVal > secondVal && firstVal >= 5 && secondVal >= 3) {
      facts.push({
        type: 'skewer',
        squares: [movedTo, first.square, second.square],
        pieces: [pieceLabel(moverPiece.type), pieceLabel(first.type), pieceLabel(second.type)],
        evidence: [
          `${pieceLabel(moverPiece.type)} on ${movedTo} skewers ${pieceLabel(first.type)} on ${first.square} with ${pieceLabel(second.type)} on ${second.square} behind`,
        ],
      });
    }
  }

  return facts;
}

function detectHangingPieces(
  chessAfter: Chess,
  movedTo: Square,
  moverColor: Color
): VerifiedFact[] {
  const oppColor = oppositeColor(moverColor);
  const facts: VerifiedFact[] = [];

  // 1. Check mover's own non-king pieces left attacked and undefended (prioritize moved piece)
  const moverCandidates: Array<{ square: Square; type: PieceSymbol; value: number }> = [];
  for (const row of chessAfter.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== moverColor || cell.type === 'k' || cell.type === 'p') continue;
      const attacked = chessAfter.isAttacked(cell.square, oppColor);
      const defended = chessAfter.isAttacked(cell.square, moverColor);
      if (attacked && !defended) {
        moverCandidates.push({
          square: cell.square,
          type: cell.type,
          value: PIECE_VALUES[cell.type],
        });
      }
    }
  }

  moverCandidates.sort((a, b) => {
    if (a.square === movedTo) return -1;
    if (b.square === movedTo) return 1;
    return b.value - a.value;
  });

  if (moverCandidates.length > 0) {
    const worst = moverCandidates[0];
    const attackers = getAttackers(chessAfter, worst.square, oppColor);
    facts.push({
      type: 'hanging_piece',
      squares: [worst.square, ...attackers],
      pieces: [pieceLabel(worst.type)],
      evidence: [
        `own ${pieceLabel(worst.type)} on ${worst.square} is undefended and attacked from ${attackers.join(', ')}`,
      ],
    });
  }

  return facts;
}

function isPassedPawn(chessAfter: Chess, square: Square, color: Color): boolean {
  const piece = chessAfter.get(square);
  if (!piece || piece.type !== 'p' || piece.color !== color) return false;

  const [file, rank] = toCoords(square);
  const oppColor = oppositeColor(color);
  const step = color === 'w' ? 1 : -1;

  for (let nr = rank + step; nr >= 0 && nr < 8; nr += step) {
    for (let nf = Math.max(0, file - 1); nf <= Math.min(7, file + 1); nf++) {
      const sq = toSquare(nf, nr)!;
      const blocker = chessAfter.get(sq);
      if (blocker && blocker.type === 'p' && blocker.color === oppColor) {
        return false;
      }
    }
  }
  return true;
}

function isOpenFile(chessAfter: Chess, square: Square): boolean {
  const [file] = toCoords(square);
  for (let r = 0; r < 8; r++) {
    const sq = toSquare(file, r)!;
    const cell = chessAfter.get(sq);
    if (cell && cell.type === 'p') return false;
  }
  return true;
}

function isDevelopmentMove(
  from: Square,
  to: Square,
  pieceType: PieceSymbol,
  moverColor: Color
): boolean {
  if (pieceType !== 'n' && pieceType !== 'b') return false;
  const startSet = moverColor === 'w' ? WHITE_DEV_SQUARES : BLACK_DEV_SQUARES;
  if (!startSet.has(from)) return false;
  const backRank = moverColor === 'w' ? '1' : '8';
  return to[1] !== backRank;
}

/**
 * Extracts strictly deterministic, board-verified chess facts for a move.
 * Never infers intent, plans, or unverified strategy.
 */
export function extractCoachFacts(input: ExtractCoachFactsInput): VerifiedFact[] {
  const {
    fenBefore,
    moveUci,
    secondLineGapWc,
    mateBefore,
    mateAfter,
    isBook,
  } = input;

  const facts: VerifiedFact[] = [];

  if (isBook) {
    facts.push({
      type: 'book',
      squares: [],
      pieces: [],
      evidence: ['Move matches known opening theory'],
    });
  }

  let chessBefore: Chess;
  try {
    chessBefore = new Chess(fenBefore);
  } catch {
    return facts;
  }

  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;
  const promotion =
    moveUci.length > 4 ? (moveUci[4] as 'q' | 'r' | 'b' | 'n') : undefined;

  const chessWorking = new Chess(fenBefore);
  let move: ReturnType<Chess['move']> | null = null;
  try {
    move = chessWorking.move({ from, to, promotion });
  } catch {
    return facts;
  }
  if (!move) {
    return facts;
  }

  const chessAfter = input.fenAfter ? safeChess(input.fenAfter, chessWorking) : chessWorking;
  const moverColor = move.color;
  const movedPieceLabel = pieceLabel(move.piece);

  // Move-intrinsic facts
  if (move.captured) {
    const isEnPassant = move.flags.includes('e');
    const capturedSq = isEnPassant
      ? (`${to[0]}${from[1]}` as Square)
      : to;
    facts.push({
      type: 'capture',
      squares: isEnPassant ? [to, capturedSq] : [to],
      pieces: [movedPieceLabel, pieceLabel(move.captured)],
      evidence: [
        isEnPassant
          ? `${movedPieceLabel} captures pawn en passant on ${capturedSq}`
          : `${movedPieceLabel} captures ${pieceLabel(move.captured)} on ${to}`,
      ],
    });
  }

  if (move.flags.includes('k') || move.flags.includes('q')) {
    const side = move.flags.includes('k') ? 'kingside' : 'queenside';
    facts.push({
      type: 'castling',
      squares: [from, to],
      pieces: ['king', 'rook'],
      evidence: [`Castled ${side}`],
    });
  }

  if (move.promotion) {
    facts.push({
      type: 'promotion',
      squares: [to],
      pieces: ['pawn', pieceLabel(move.promotion)],
      evidence: [`Pawn promoted to ${pieceLabel(move.promotion)} on ${to}`],
    });
  }

  // Board outcome facts via chess.js
  if (chessAfter.isCheckmate()) {
    facts.push({
      type: 'checkmate',
      squares: [to],
      pieces: [movedPieceLabel, 'king'],
      evidence: [`${move.san} delivers checkmate`],
    });
  } else if (chessAfter.isCheck()) {
    facts.push({
      type: 'check',
      squares: [to],
      pieces: [movedPieceLabel, 'king'],
      evidence: [`${move.san} gives check`],
    });
  } else if (chessAfter.isStalemate()) {
    facts.push({
      type: 'stalemate',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [`${move.san} results in stalemate`],
    });
  } else if (chessAfter.isDraw()) {
    facts.push({
      type: 'draw',
      squares: [],
      pieces: [],
      evidence: [`${move.san} results in a draw`],
    });
  }

  // Mate score facts (mover-perspective)
  if (
    typeof mateBefore === 'number' &&
    mateBefore > 0 &&
    (mateAfter === null || mateAfter === undefined || mateAfter <= 0)
  ) {
    facts.push({
      type: 'missed_mate',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [`Missed forced mate in ${mateBefore}`],
    });
  }

  if (
    typeof mateAfter === 'number' &&
    mateAfter < 0 &&
    (mateBefore === null || mateBefore === undefined || mateBefore >= 0)
  ) {
    facts.push({
      type: 'allowed_mate',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [`Allowed forced mate in ${Math.abs(mateAfter)}`],
    });
  }

  // Engine gap fact
  if (
    typeof secondLineGapWc === 'number' &&
    Number.isFinite(secondLineGapWc) &&
    secondLineGapWc >= ONLY_GOOD_MOVE_WC_GAP
  ) {
    facts.push({
      type: 'only_good_move',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [`Gap to second-best move is ${(secondLineGapWc * 100).toFixed(0)}% winning chances`],
    });
  }

  // Material change
  const matBefore = materialBalance(chessBefore, moverColor);
  const matAfter = materialBalance(chessAfter, moverColor);
  const matDelta = matAfter - matBefore;
  if (matDelta !== 0) {
    facts.push({
      type: 'material_change',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [
        `Material balance changed by ${matDelta > 0 ? `+${matDelta}` : `${matDelta}`} points`,
      ],
    });
  }

  // Tactical ray / attack facts
  const forkFact = detectFork(chessAfter, to, moverColor);
  if (forkFact) facts.push(forkFact);

  for (const rayFact of detectPinsAndSkewers(chessAfter, to, moverColor)) {
    facts.push(rayFact);
  }

  for (const hangingFact of detectHangingPieces(chessAfter, to, moverColor)) {
    facts.push(hangingFact);
  }

  // Positional deterministic facts
  if (isDevelopmentMove(from, to, move.piece, moverColor)) {
    facts.push({
      type: 'development',
      squares: [from, to],
      pieces: [movedPieceLabel],
      evidence: [`Developed ${movedPieceLabel} from ${from} to ${to}`],
    });
  }

  if (move.piece === 'p' && !move.promotion && isPassedPawn(chessAfter, to, moverColor)) {
    facts.push({
      type: 'passed_pawn',
      squares: [to],
      pieces: ['pawn'],
      evidence: [`Pawn on ${to} has no opposing pawns ahead on the ${to[0]}-file or adjacent files`],
    });
  }

  if ((move.piece === 'r' || move.piece === 'q') && isOpenFile(chessAfter, to)) {
    facts.push({
      type: 'open_file',
      squares: [to],
      pieces: [movedPieceLabel],
      evidence: [`${movedPieceLabel} occupies the open ${to[0]}-file`],
    });
  }

  return facts;
}

function safeChess(fen: string, fallback: Chess): Chess {
  try {
    return new Chess(fen);
  } catch {
    return fallback;
  }
}
