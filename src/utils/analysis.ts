import { Chess } from 'chess.js';
import { StockfishEngine, type PositionEvalResult } from '../engine/stockfishEngine';
import {
  DEFAULT_CLASSIFICATION_RULES,
  DEFAULT_ENGINE_CONFIG,
  type AnalyzedMove,
  type ClassificationRulesConfig,
  type EngineConfig,
  type GameAnalysisSummary,
  type MoveClassification,
  type MoveRecord,
  type PhasePerformance,
} from '../types/chess';
import { detectOpening } from './openings';

const PIECE_VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Converts centipawns (White perspective) to Expected Points in [0.0, 1.0].
 * Exact formula from Lichess open-source `lila` (`WinPercent.scala`).
 */
export function cpToExpectedPoints(cp: number): number {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 0.5 + 50 / 100 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converts expected points loss (0..1) into a 0..100 move accuracy score.
 * Exact formula from Lichess open-source `lila` (`AccuracyPercent.scala`).
 */
export function expectedPointsLossToAccuracy(epLoss: number): number {
  if (epLoss <= 0) return 100;
  const wpLoss = epLoss * 100;
  const raw = 103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Lichess open-source game-level accuracy aggregation:
 * 50/50 blend of arithmetic/weighted mean and harmonic mean so severe blunders
 * carry realistic weight instead of being masked by trivial moves.
 */
function aggregateLichessAccuracy(moveAccuracies: number[]): number | null {
  if (moveAccuracies.length === 0) return null;
  const mean = moveAccuracies.reduce((a, b) => a + b, 0) / moveAccuracies.length;
  // Clamp denominator slightly above 0 to prevent division by zero
  const harmSum = moveAccuracies.reduce((a, b) => a + 1 / Math.max(1, b), 0);
  const harmonic = moveAccuracies.length / harmSum;
  return Math.round(((mean + harmonic) / 2) * 10) / 10;
}

function getMaterialBalance(fen: string, perspective: 'w' | 'b'): number {
  const chess = new Chess(fen);
  let white = 0;
  let black = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.color === 'w') white += PIECE_VAL[sq.type] || 0;
      else black += PIECE_VAL[sq.type] || 0;
    }
  }
  return perspective === 'w' ? white - black : black - white;
}

function countNonPawnPieces(fen: string): number {
  const chess = new Chess(fen);
  let count = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.type !== 'p' && sq.type !== 'k') count++;
    }
  }
  return count;
}

/**
 * Detects whether a move genuinely offers a sound material sacrifice:
 * Either the moved piece is left en prise to a lower-value attacker or is a non-trivial
 * piece left attacked while undefended.
 */
function isSoundSacrificeOffer(fenAfter: string, toSquare: string, moverColor: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenAfter);
    const piece = chess.get(toSquare as 'e4');
    if (!piece || piece.color !== moverColor || piece.type === 'k' || piece.type === 'p') {
      return false;
    }
    const opponent = moverColor === 'w' ? 'b' : 'w';
    const attackedByOpponent = chess.isAttacked(toSquare as 'e4', opponent);
    if (!attackedByOpponent) return false;

    const defendedByMover = chess.isAttacked(toSquare as 'e4', moverColor);
    if (!defendedByMover) return true;

    // Check if an enemy pawn or cheaper piece attacks this piece
    const oppMoves = chess.moves({ verbose: true }).filter((m) => m.to === toSquare);
    const movedVal = PIECE_VAL[piece.type] || 0;
    return oppMoves.some((m) => (PIECE_VAL[m.piece] || 0) < movedVal);
  } catch {
    return false;
  }
}

export function classifyWithRules(
  params: {
    isBook: boolean;
    playedUci: string;
    bestMoveUci: string;
    bestMoveSan: string;
    san: string;
    epBeforeMover: number;
    epAfterMover: number;
    cpLoss: number;
    evalBeforeMover: number;
    evalAfterMover: number;
    secondBestDiffCp: number | null;
    materialSacrificed: boolean;
    mateBeforeMover: number | null;
    mateAfterMover: number | null;
  },
  rules: ClassificationRulesConfig
): {
  primary: MoveClassification;
  secondary: MoveClassification | null;
  reason: string;
} {
  const {
    isBook,
    playedUci,
    bestMoveUci,
    bestMoveSan,
    san,
    epBeforeMover,
    epAfterMover,
    cpLoss,
    evalBeforeMover,
    evalAfterMover,
    secondBestDiffCp,
    materialSacrificed,
    mateBeforeMover,
    mateAfterMover,
  } = params;

  const epLoss = Math.max(0, epBeforeMover - epAfterMover);
  const isTopMove = playedUci === bestMoveUci || epLoss <= rules.bestMaxLoss;

  // Generic classification from configurable thresholds
  let generic: MoveClassification = 'blunder';
  if (isTopMove) generic = 'best';
  else if (epLoss <= rules.excellentMaxLoss) generic = 'excellent';
  else if (epLoss <= rules.goodMaxLoss) generic = 'good';
  else if (epLoss <= rules.inaccuracyMaxLoss) generic = 'inaccuracy';
  else if (epLoss <= rules.mistakeMaxLoss) generic = 'mistake';

  // Precedence 1: Book move
  if (isBook && epLoss <= rules.goodMaxLoss) {
    return {
      primary: 'book',
      secondary: isTopMove ? 'best' : null,
      reason: `${san} follows established opening theory.`,
    };
  }

  // Precedence 2: Brilliant (sound sacrifice that is top/near-top, not already crushing, and not losing)
  if (
    materialSacrificed &&
    epLoss <= Math.min(rules.excellentMaxLoss, 0.025) &&
    evalAfterMover >= Math.max(rules.brilliantMinEvalCp, -20) &&
    epAfterMover >= 0.48 &&
    evalBeforeMover < 450 &&
    evalBeforeMover > -300
  ) {
    return {
      primary: 'brilliant',
      secondary: isTopMove ? 'best' : 'excellent',
      reason: `Brilliant! ${san} offers material for a concrete tactical or positional advantage.`,
    };
  }

  // Precedence 3: Great (the only viable move in a sharp, critical position)
  if (
    isTopMove &&
    secondBestDiffCp !== null &&
    secondBestDiffCp >= Math.max(rules.greatMinDiffCp, 190) &&
    evalAfterMover >= -40 &&
    evalBeforeMover < 550 &&
    evalBeforeMover > -350
  ) {
    return {
      primary: 'great',
      secondary: 'best',
      reason: `Great move! ${san} is the only move that keeps your position on track.`,
    };
  }

  // Precedence 4: Miss (opponent allowed a forced mate or big winning tactic that went unpunished)
  const missedMate =
    mateBeforeMover !== null &&
    mateBeforeMover > 0 &&
    (mateAfterMover === null || mateAfterMover <= 0);
  if (
    (missedMate ||
      (epBeforeMover >= 0.65 && evalAfterMover >= -20 && cpLoss >= Math.max(rules.missMinGainCp, 180))) &&
    epLoss >= 0.10 &&
    epLoss <= 0.32
  ) {
    return {
      primary: 'miss',
      secondary: null,
      reason: `Miss! ${bestMoveSan} won decisive material or a forcing attack.`,
    };
  }

  // Blunder check: avoid labelling minor drift in already-crushing or already-lost games as blunders
  if (generic === 'blunder' && (evalAfterMover >= 450 || evalBeforeMover <= -550) && mateAfterMover === null) {
    return {
      primary: 'mistake',
      secondary: null,
      reason: `${san} loses precision, though the outcome was already largely decided. ${bestMoveSan} was cleaner.`,
    };
  }

  const reasons: Record<MoveClassification, string> = {
    brilliant: `Brilliant! ${san} is a strong sacrifice.`,
    great: `Great move! ${san} is the only strong continuation.`,
    best: `${san} is the engine's top choice.`,
    excellent: `${san} is nearly as accurate as ${bestMoveSan}.`,
    good: `${san} is solid, though ${bestMoveSan} was slightly better.`,
    book: `${san} is a standard book move.`,
    inaccuracy: `${san} is an inaccuracy. ${bestMoveSan} was stronger.`,
    mistake: `${san} is a mistake (-${(cpLoss / 100).toFixed(1)}). ${bestMoveSan} was much better.`,
    miss: `Miss! ${bestMoveSan} was a winning continuation.`,
    blunder: `Blunder! ${san} loses major ground. ${bestMoveSan} was best.`,
  };

  return {
    primary: generic,
    secondary: null,
    reason: reasons[generic],
  };
}

function interpolateCurve(value: number, points: Array<[number, number]>): number {
  if (value <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (value <= x1) {
      const t = (value - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
}

/**
 * Calibrated single-game performance Elo estimate based on public Lichess
 * accuracy & ACPL benchmarks, with damping for short games (< 20 moves).
 */
export function estimateExpectedElo(accuracy: number, acpl: number, moveCount: number): number {
  if (moveCount === 0) return 1200;

  // Empirical accuracy -> Elo anchor points
  const accElo = interpolateCurve(accuracy, [
    [40, 450],
    [55, 700],
    [65, 900],
    [72, 1100],
    [80, 1400],
    [86, 1650],
    [90, 1850],
    [94, 2150],
    [97, 2450],
    [99.5, 2750],
  ]);

  // Empirical ACPL -> Elo anchor points (lower ACPL = stronger)
  const acplElo = interpolateCurve(acpl, [
    [5, 2700],
    [12, 2400],
    [20, 2100],
    [32, 1800],
    [48, 1500],
    [68, 1250],
    [95, 1000],
    [130, 750],
    [190, 500],
  ]);

  const rawEstimate = accElo * 0.55 + acplElo * 0.45;

  // Dampen short games toward 1200 so a 6-move trap doesn't produce extreme 2700/400 swings
  const confidence = Math.min(1, moveCount / 20);
  const damped = 1200 + (rawEstimate - 1200) * (0.45 + 0.55 * confidence);

  return Math.max(400, Math.min(2800, Math.round(damped / 10) * 10));
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function uciToSanSingle(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return '';
  try {
    const chess = new Chess(fen);
    const m = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
    });
    return m ? m.san : uci;
  } catch {
    return uci;
  }
}

export async function runFullGameAnalysis(
  engine: StockfishEngine,
  moves: MoveRecord[],
  onProgress: (completed: number, total: number) => void,
  shouldAbort: () => boolean,
  options?: {
    gameId?: string;
    engineConfig?: EngineConfig;
    rules?: ClassificationRulesConfig;
  }
): Promise<GameAnalysisSummary | null> {
  if (moves.length === 0) return null;

  const gameId = options?.gameId || `game-${Date.now()}`;
  const requestedConfig = options?.engineConfig || DEFAULT_ENGINE_CONFIG;
  // Cap full-game batch review at depth 11 (or user movetimeMs) by default so an entire
  // 40-move game finishes in ~8-15s on single-threaded WASM instead of several minutes.
  const reviewConfig: EngineConfig = {
    ...requestedConfig,
    depth: Math.min(requestedConfig.depth, 11),
    movetimeMs: requestedConfig.movetimeMs > 0 ? Math.min(requestedConfig.movetimeMs, 600) : 0,
  };
  const rules = options?.rules || DEFAULT_CLASSIFICATION_RULES;

  const evals: PositionEvalResult[] = [];
  const totalPositions = moves.length + 1;
  const fens = [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)];

  for (let i = 0; i < fens.length; i++) {
    if (shouldAbort()) return null;
    const res = await engine.evaluateOnce(fens[i], reviewConfig);
    evals.push(res);
    onProgress(i + 1, totalPositions);
  }

  const opening = detectOpening(moves.map((m) => m.san));
  const openingLimitPly = Math.max(opening.bookPlies, 12);

  const analyzedMoves: AnalyzedMove[] = [];
  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const whiteCpLosses: number[] = [];
  const blackCpLosses: number[] = [];

  const phaseAcc = {
    opening: { w: [] as number[], b: [] as number[], count: 0 },
    middlegame: { w: [] as number[], b: [] as number[], count: 0 },
    endgame: { w: [] as number[], b: [] as number[], count: 0 },
  };

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const before = evals[i];
    const after = evals[i + 1];

    const epBeforeWhite = cpToExpectedPoints(before.scoreCp);
    const epAfterWhite = cpToExpectedPoints(after.scoreCp);

    const epBeforeMover = m.color === 'w' ? epBeforeWhite : 1 - epBeforeWhite;
    const epAfterMover = m.color === 'w' ? epAfterWhite : 1 - epAfterWhite;

    const evalBeforeMover = m.color === 'w' ? before.scoreCp : -before.scoreCp;
    const evalAfterMover = m.color === 'w' ? after.scoreCp : -after.scoreCp;
    const mateBeforeMover =
      before.scoreMate !== null ? (m.color === 'w' ? before.scoreMate : -before.scoreMate) : null;
    const mateAfterMover =
      after.scoreMate !== null ? (m.color === 'w' ? after.scoreMate : -after.scoreMate) : null;

    const epLoss = Math.max(0, epBeforeMover - epAfterMover);
    const cpLoss = Math.max(0, evalBeforeMover - evalAfterMover);

    const secondBestDiffCp =
      before.secondScoreCp !== null
        ? Math.max(
            0,
            m.color === 'w'
              ? before.scoreCp - before.secondScoreCp
              : before.secondScoreCp - before.scoreCp
          )
        : null;

    const matBefore = getMaterialBalance(m.fenBefore, m.color);
    const matAfter = getMaterialBalance(m.fenAfter, m.color);
    const materialSacrificed =
      i >= 8 && (matAfter < matBefore || isSoundSacrificeOffer(m.fenAfter, m.to, m.color));

    const accuracy = expectedPointsLossToAccuracy(epLoss);
    const bestMoveSan = uciToSanSingle(m.fenBefore, before.bestMoveUci);
    const isBook = i < opening.bookPlies;

    const { primary, secondary, reason } = classifyWithRules(
      {
        isBook,
        playedUci: m.uci,
        bestMoveUci: before.bestMoveUci,
        bestMoveSan,
        san: m.san,
        epBeforeMover,
        epAfterMover,
        cpLoss,
        evalBeforeMover,
        evalAfterMover,
        secondBestDiffCp,
        materialSacrificed,
        mateBeforeMover,
        mateAfterMover,
      },
      rules
    );

    if (m.color === 'w') {
      whiteCounts[primary]++;
      whiteAccs.push(accuracy);
      whiteCpLosses.push(Math.min(1000, cpLoss));
    } else {
      blackCounts[primary]++;
      blackAccs.push(accuracy);
      blackCpLosses.push(Math.min(1000, cpLoss));
    }

    // Phase bucketing
    const nonPawns = countNonPawnPieces(m.fenBefore);
    const phase =
      nonPawns <= 6 ? 'endgame' : m.ply <= openingLimitPly ? 'opening' : 'middlegame';
    phaseAcc[phase].count++;
    if (m.color === 'w') phaseAcc[phase].w.push(accuracy);
    else phaseAcc[phase].b.push(accuracy);

    analyzedMoves.push({
      gameId,
      plyNumber: m.ply,
      moveNumber: m.moveNumber,
      playerColor: m.color,
      sanNotation: m.san,
      uciNotation: m.uci,
      from: m.from,
      to: m.to,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      evaluationBefore: before.scoreCp,
      evaluationAfter: after.scoreCp,
      evaluationLoss: cpLoss,
      mateBefore: before.scoreMate,
      mateAfter: after.scoreMate,
      expectedPointsBefore: Number(epBeforeMover.toFixed(4)),
      expectedPointsAfter: Number(epAfterMover.toFixed(4)),
      expectedPointsLoss: Number(epLoss.toFixed(4)),
      bestMoveUci: before.bestMoveUci,
      bestMoveSan,
      principalVariation: before.principalVariation,
      moveClassification: primary,
      secondaryClassification: secondary,
      tacticalReason: reason,
      engineDepth: before.depth,
      engineTimeMs: before.timeMs,
      openingStatus: isBook ? `${opening.eco}: ${opening.name}` : null,
      engineConfigVersion: reviewConfig.engineVersion,
    });
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const whiteAccuracy = aggregateLichessAccuracy(whiteAccs) ?? 100;
  const blackAccuracy = aggregateLichessAccuracy(blackAccs) ?? 100;
  const whiteAcpl = Math.round(
    whiteCpLosses.length ? whiteCpLosses.reduce((a, b) => a + b, 0) / whiteCpLosses.length : 0
  );
  const blackAcpl = Math.round(
    blackCpLosses.length ? blackCpLosses.reduce((a, b) => a + b, 0) / blackCpLosses.length : 0
  );

  const phasePerformance: PhasePerformance = {
    opening: {
      whiteAcc: avg(phaseAcc.opening.w),
      blackAcc: avg(phaseAcc.opening.b),
      moveCount: phaseAcc.opening.count,
    },
    middlegame: {
      whiteAcc: avg(phaseAcc.middlegame.w),
      blackAcc: avg(phaseAcc.middlegame.b),
      moveCount: phaseAcc.middlegame.count,
    },
    endgame: {
      whiteAcc: avg(phaseAcc.endgame.w),
      blackAcc: avg(phaseAcc.endgame.b),
      moveCount: phaseAcc.endgame.count,
    },
  };

  return {
    gameId,
    engineConfig: reviewConfig,
    moves: analyzedMoves,
    openingName: opening.name,
    ecoCode: opening.eco,
    lastBookPly: opening.bookPlies,
    whiteAccuracy,
    blackAccuracy,
    whiteAcpl,
    blackAcpl,
    whiteEstimatedElo: estimateExpectedElo(whiteAccuracy, whiteAcpl, whiteAccs.length),
    blackEstimatedElo: estimateExpectedElo(blackAccuracy, blackAcpl, blackAccs.length),
    whiteCounts,
    blackCounts,
    phasePerformance,
    analyzedAt: new Date().toISOString(),
  };
}
