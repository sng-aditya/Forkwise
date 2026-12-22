import { Chess } from 'chess.js';

/**
 * Checks whether a single side has insufficient mating material under FIDE timeout rules:
 * King alone, King + single Bishop, or King + single Knight cannot force checkmate.
 */
export function hasInsufficientMaterialForColor(chess: Chess, color: 'w' | 'b'): boolean {
  const pieces = chess
    .board()
    .flat()
    .filter((sq): sq is NonNullable<typeof sq> => sq !== null && sq.color === color && sq.type !== 'k');

  if (pieces.length === 0) return true; // Lone King
  if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) {
    return true; // King + minor piece only
  }
  return false;
}

export interface GameEndState {
  reason: string;
  result: '1-0' | '0-1' | '1/2-1/2';
  winner: 'w' | 'b' | 'draw';
}

/**
 * Evaluates all official FIDE end-of-game conditions after a move.
 * Covers: Checkmate, Stalemate, Threefold/Fivefold Repetition,
 * 50-Move & 75-Move Rules, and Insufficient Material.
 */
export function evaluateFideGameEnd(chess: Chess, lastMover: 'w' | 'b'): GameEndState | null {
  if (chess.isCheckmate()) {
    return {
      reason: `Checkmate — ${lastMover === 'w' ? 'White' : 'Black'} wins`,
      result: lastMover === 'w' ? '1-0' : '0-1',
      winner: lastMover,
    };
  }
  if (chess.isStalemate()) {
    return {
      reason: 'Draw by Stalemate (no legal moves available)',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }
  if (chess.isInsufficientMaterial()) {
    return {
      reason: 'Draw by Insufficient Mating Material',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }

  // Extract halfmove clock from FEN to distinguish 50-move vs mandatory 75-move rule
  const halfMoveClock = parseInt(chess.fen().split(' ')[4] || '0', 10);
  if (halfMoveClock >= 150) {
    return {
      reason: 'Draw by 75-Move Rule (FIDE automatic draw)',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }
  if (chess.isThreefoldRepetition()) {
    return {
      reason: 'Draw by Threefold Repetition',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }
  if (halfMoveClock >= 100 || chess.isDraw()) {
    return {
      reason: 'Draw by 50-Move Rule',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }
  return null;
}

/**
 * Evaluates FIDE timeout rule: flagging results in a DRAW if the opponent
 * does not have sufficient material to deliver checkmate.
 */
export function evaluateTimeoutResult(chess: Chess, flaggedColor: 'w' | 'b'): GameEndState {
  const opponent: 'w' | 'b' = flaggedColor === 'w' ? 'b' : 'w';
  if (hasInsufficientMaterialForColor(chess, opponent)) {
    return {
      reason: 'Draw — Timeout vs Insufficient Material',
      result: '1/2-1/2',
      winner: 'draw',
    };
  }
  return {
    reason: `${opponent === 'w' ? 'White' : 'Black'} wins on time`,
    result: opponent === 'w' ? '1-0' : '0-1',
    winner: opponent,
  };
}
