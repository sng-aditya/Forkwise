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
import {
  INITIAL_WHITE_CP,
  computeGameAccuracy,
  moveAccuracy,
  winPercent,
  winPercentMate,
} from './analysisV2';

const PIECE_VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Threshold configuration accepted by `classifyWithRules`.
 * Extends `ClassificationRulesConfig` with an optional explicit `blunderMinLoss`.
 */
export type RulesThresholdInput = ClassificationRulesConfig & {
  blunderMinLoss?: number;
};

/**
 * Lichess-compatible Winning Chances (ΔWC) default thresholds.
 * Documented formula provenance: public Lichess winning-chances & accuracy model
 * (mathematical re-implementation; no AGPL lila source code copied).
 */
export const LICHESS_DEFAULT_THRESHOLDS = {
  inaccuracy: 0.10,
  mistake: 0.20,
  blunder: 0.30,
} as const;

/**
 * Converts centipawns to Lichess-style Winning Chances on the [-1.0, +1.0] scale:
 *   WC(cp) = 2 / (1 + exp(-0.00368208 * cp)) - 1
 *
 * Perspective invariant: output has the same perspective as the input `cp`.
 */
export function cpToWinningChances(cp: number): number {
  const clamped = Math.max(-4000, Math.min(4000, cp));
  return 2 / (1 + Math.exp(-0.00368208 * clamped)) - 1;
}

/**
 * Converts centipawns to Expected Points (Win%) in [0.0, 1.0].
 *   EP(cp) = 0.5 + 0.5 * WC(cp)
 *
 * Perspective invariant: output has the same perspective as the input `cp`.
 * Callers passing White-positive internal scores must invert via `1 - ep` for Black.
 */
export function cpToExpectedPoints(cp: number): number {
  return 0.5 + 0.5 * cpToWinningChances(cp);
}

/**
 * Converts expected points loss (0..1, equivalent to Win% loss / 100)
 * into a 0..100 move accuracy score:
 *   accuracy = clamp(0, 100, 103.1668 * exp(-0.04354 * wpLoss) - 3.1669)
 */
export function expectedPointsLossToAccuracy(epLoss: number): number {
  if (epLoss <= 0) return 100;
  const wpLoss = epLoss * 100;
  const raw = 103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Computes population standard deviation of a numeric array.
 */
function stdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Lichess-style uncertainty/volatility-weighted game accuracy aggregation:
 *   - Sliding-window standard deviation of Win% (0..100) gives each move's volatility weight,
 *     clamped to [0.5, 12.0] so sharp tactical stretches carry higher weight than flat positions.
 *   - Final score is the 50/50 blend of the volatility-weighted mean and the harmonic mean
 *     so severe blunders are not masked by trivial moves.
 *
 * When `winPercents` is omitted (e.g. direct tests with accuracies only), falls back to
 * uniform weights while still blending arithmetic and harmonic means.
 */
export function aggregateLichessAccuracy(
  moveAccuracies: number[],
  winPercents?: number[]
): number | null {
  if (moveAccuracies.length === 0) return null;

  const n = moveAccuracies.length;
  const weights: number[] = new Array(n).fill(1);

  if (winPercents && winPercents.length === n && n >= 2) {
    const windowSize = Math.max(2, Math.min(8, Math.floor(n / 2)));
    for (let i = 0; i < n; i++) {
      const start = Math.max(0, i - Math.floor(windowSize / 2));
      const end = Math.min(n, start + windowSize);
      const slice = winPercents.slice(start, end);
      const volatility = stdDev(slice);
      weights[i] = Math.max(0.5, Math.min(12.0, volatility));
    }
  }

  let weightSum = 0;
  let weightedAccSum = 0;
  let harmSum = 0;

  for (let i = 0; i < n; i++) {
    const acc = Math.max(0, Math.min(100, moveAccuracies[i]));
    weightedAccSum += acc * weights[i];
    weightSum += weights[i];
    harmSum += 1 / Math.max(1, acc);
  }

  const weightedMean = weightSum > 0 ? weightedAccSum / weightSum : 0;
  const harmonicMean = n / harmSum;
  return Math.round(((weightedMean + harmonicMean) / 2) * 10) / 10;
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

/**
 * Pure open-source Lichess-compatible Winning Chances classification model:
 *   WC(cp) = 2 / (1 + exp(-0.00368208 * cp)) - 1   (in [-1, +1])
 *   Mate scores clamped to +1.0 / -1.0.
 *   ΔWC = max(0, WC_before - WC_after) from the moving player's perspective.
 *
 * Perspective invariant:
 *   All inputs (`epBeforeMover`, `epAfterMover`, `evalBeforeMover`, `evalAfterMover`,
 *   `mateBeforeMover`, `mateAfterMover`) MUST already be converted to the mover's perspective.
 *   For mates: positive = forced mate FOR the mover; negative = forced mate AGAINST the mover;
 *   `mateAfterMover === 0` = mover just delivered checkmate.
 *
 * Default thresholds (matching documented Lichess defaults; overridable via `rules`):
 *   ΔWC >= 0.30  -> blunder    (??)
 *   ΔWC >= 0.20  -> mistake    (?)
 *   ΔWC >= 0.10  -> inaccuracy (?!)
 *   ΔWC <  0.10  -> clean play (best, no board tag)
 *
 * No subjective Brilliant, Great, or Miss labels.
 * Documented formula provenance: public Lichess specification (no AGPL lila code copied).
 */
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
  rules: RulesThresholdInput = DEFAULT_CLASSIFICATION_RULES
): {
  primary: MoveClassification;
  secondary: MoveClassification | null;
  reason: string;
} {
  const {
    bestMoveSan,
    san,
    epBeforeMover,
    epAfterMover,
    cpLoss,
    evalBeforeMover,
    evalAfterMover,
    mateBeforeMover,
    mateAfterMover,
  } = params;

  const inaccuracyThreshold =
    Number.isFinite(rules?.inaccuracyMaxLoss) && rules.inaccuracyMaxLoss > 0
      ? rules.inaccuracyMaxLoss
      : LICHESS_DEFAULT_THRESHOLDS.inaccuracy;
  const mistakeThreshold =
    Number.isFinite(rules?.mistakeMaxLoss) && rules.mistakeMaxLoss > inaccuracyThreshold
      ? rules.mistakeMaxLoss
      : Math.max(LICHESS_DEFAULT_THRESHOLDS.mistake, Number((inaccuracyThreshold + 0.05).toFixed(4)));
  const blunderThreshold =
    typeof rules?.blunderMinLoss === 'number' &&
    Number.isFinite(rules.blunderMinLoss) &&
    rules.blunderMinLoss > mistakeThreshold
      ? rules.blunderMinLoss
      : Math.round((mistakeThreshold + 0.1) * 10000) / 10000;

  const EPS = 1e-9;

  // ── Mate transition rules (mover-relative) ────────────────────────────────
  const hadMateFor = mateBeforeMover !== null && mateBeforeMover > 0;
  const hadMateAgainst = mateBeforeMover !== null && mateBeforeMover < 0;
  const hasMateFor = mateAfterMover !== null && mateAfterMover > 0;
  const hasMateAgainst = mateAfterMover !== null && mateAfterMover < 0;
  const deliveredCheckmate = mateAfterMover === 0;

  // Delivered immediate checkmate — always best.
  if (deliveredCheckmate) {
    return {
      primary: 'best',
      secondary: null,
      reason: `${san} delivers checkmate.`,
    };
  }

  // Mate created against mover (entered forced mate when previously not being mated).
  if (hasMateAgainst && !hadMateAgainst) {
    // From a winning mate, equal, or mildly worse position -> blunder.
    // From an already badly losing position (e.g. -800) -> mistake (still never "best").
    if (hadMateFor || evalBeforeMover >= -200) {
      return {
        primary: 'blunder',
        secondary: null,
        reason: `Blunder (??) — allows forced mate in ${Math.abs(mateAfterMover!)}. ${bestMoveSan} was best.`,
      };
    }
    return {
      primary: 'mistake',
      secondary: null,
      reason: `Mistake (?) — entered forced mate in ${Math.abs(mateAfterMover!)} from a lost position. ${bestMoveSan} resisted longer.`,
    };
  }

  // Mate lost (had forced mate FOR mover, no longer has forced mate FOR mover).
  if (hadMateFor && !hasMateFor) {
    if (hasMateAgainst) {
      return {
        primary: 'blunder',
        secondary: null,
        reason: `Blunder (??) — threw away forced mate in ${mateBeforeMover} and allowed mate in ${Math.abs(mateAfterMover!)}.`,
      };
    }
    if (evalAfterMover < 200) {
      return {
        primary: 'blunder',
        secondary: null,
        reason: `Blunder (??) — lost forced mate in ${mateBeforeMover}. ${bestMoveSan} was best.`,
      };
    }
    return {
      primary: 'mistake',
      secondary: null,
      reason: `Mistake (?) — lost forced mate in ${mateBeforeMover} (still better at +${(evalAfterMover / 100).toFixed(1)}). ${bestMoveSan} forced mate.`,
    };
  }

  // Already lost (still forced mate against) — no false blunder.
  if (hadMateAgainst && hasMateAgainst) {
    return {
      primary: 'best',
      secondary: null,
      reason: `${san} stays in a forced mate against.`,
    };
  }

  // Already winning (still forced mate for) — no false blunder.
  if (hadMateFor && hasMateFor) {
    return {
      primary: 'best',
      secondary: null,
      reason: `${san} maintains a forced mate in ${mateAfterMover}.`,
    };
  }

  // Escaped a forced mate against — always clean.
  if (hadMateAgainst && !hasMateAgainst) {
    return {
      primary: 'best',
      secondary: null,
      reason: `${san} escapes the forced mate.`,
    };
  }

  // ── Standard centipawn Winning Chances classification ─────────────────────
  const wcBefore = 2 * epBeforeMover - 1;
  const wcAfter = 2 * epAfterMover - 1;
  const deltaWc = Math.max(0, wcBefore - wcAfter);

  if (deltaWc + EPS >= blunderThreshold) {
    return {
      primary: 'blunder',
      secondary: null,
      reason: `Blunder (??) — winning chances dropped by ${(deltaWc * 100).toFixed(0)}%. ${bestMoveSan} was best.`,
    };
  }
  if (deltaWc + EPS >= mistakeThreshold) {
    return {
      primary: 'mistake',
      secondary: null,
      reason: `Mistake (?) — winning chances dropped by ${(deltaWc * 100).toFixed(0)}% (-${(cpLoss / 100).toFixed(1)}). ${bestMoveSan} was better.`,
    };
  }
  if (deltaWc + EPS >= inaccuracyThreshold) {
    return {
      primary: 'inaccuracy',
      secondary: null,
      reason: `Inaccuracy (?!) — winning chances dropped by ${(deltaWc * 100).toFixed(0)}%. ${bestMoveSan} was stronger.`,
    };
  }

  return {
    primary: 'best',
    secondary: null,
    reason: `${san} keeps winning chances steady (ΔWC ${(deltaWc * 100).toFixed(0)}%).`,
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
    signal?: AbortSignal;
  }
): Promise<GameAnalysisSummary | null> {
  if (moves.length === 0) return null;

  const isCancelled = () => shouldAbort() || Boolean(options?.signal?.aborted);
  if (isCancelled()) return null;

  // Ensure any continuous live analysis search is stopped cleanly before batch review begins.
  engine.stop();

  const onSignalAbort = () => {
    engine.stop();
  };
  options?.signal?.addEventListener('abort', onSignalAbort, { once: true });

  const gameId = options?.gameId || `game-${Date.now()}`;
  const requestedConfig = options?.engineConfig || DEFAULT_ENGINE_CONFIG;
  const hasExplicitNodes = Boolean(requestedConfig.nodes && requestedConfig.nodes > 0);
  // Honor explicit deterministic node budgets (`go nodes N`); otherwise cap batch review
  // at depth 11 so an entire 40-move game finishes quickly on single-threaded WASM.
  const reviewConfig: EngineConfig = hasExplicitNodes
    ? {
        ...requestedConfig,
        movetimeMs: 0,
      }
    : {
        ...requestedConfig,
        depth: Math.min(requestedConfig.depth, 11),
        movetimeMs: requestedConfig.movetimeMs > 0 ? Math.min(requestedConfig.movetimeMs, 600) : 0,
      };
  const rules = options?.rules || DEFAULT_CLASSIFICATION_RULES;

  const evals: PositionEvalResult[] = [];
  const totalPositions = moves.length + 1;
  const fens = [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)];

  const evalFailedIndices = new Set<number>();
  try {
    for (let i = 0; i < fens.length; i++) {
      if (isCancelled()) {
        engine.stop();
        return null;
      }
      let res: PositionEvalResult;
      try {
        res = await engine.evaluateOnce(fens[i], reviewConfig);
      } catch (err) {
        if (
          isCancelled() ||
          (err instanceof Error && err.message.toLowerCase().includes('cancel'))
        ) {
          engine.stop();
          return null;
        }
        // Mark failed position so we never fabricate a false blunder from a 0 cp fallback.
        evalFailedIndices.add(i);
        res = {
          scoreCp: 0,
          scoreMate: null,
          bestMoveUci: '',
          secondScoreCp: null,
          principalVariation: [],
          depth: 0,
          timeMs: 0,
        };
      }
      if (isCancelled()) {
        engine.stop();
        return null;
      }
      evals.push(res);
      onProgress(i + 1, totalPositions);
    }
  } finally {
    options?.signal?.removeEventListener('abort', onSignalAbort);
  }

  const opening = detectOpening(moves.map((m) => m.san));
  const openingLimitPly = Math.max(opening.bookPlies, 12);

  const analyzedMoves: AnalyzedMove[] = [];
  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const whiteWinPcts: number[] = [];
  const blackWinPcts: number[] = [];
  const whiteCpLosses: number[] = [];
  const blackCpLosses: number[] = [];
  const whiteWinPctsAll: number[] = [winPercent(INITIAL_WHITE_CP)];
  const moveAccRecords: Array<{ color: 'w' | 'b'; accuracy: number | null }> = [];

  const phaseAcc = {
    opening: { w: [] as number[], b: [] as number[], count: 0 },
    middlegame: { w: [] as number[], b: [] as number[], count: 0 },
    endgame: { w: [] as number[], b: [] as number[], count: 0 },
  };

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const before = evals[i];
    const after = evals[i + 1];
    const moveEvalUnavailable = evalFailedIndices.has(i) || evalFailedIndices.has(i + 1);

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

    const wpBeforeWhite =
      before.scoreMate !== null
        ? winPercentMate(before.scoreMate === 0 ? (m.color === 'w' ? -1 : 1) : before.scoreMate)
        : winPercent(before.scoreCp);
    const wpAfterWhite =
      after.scoreMate !== null
        ? winPercentMate(after.scoreMate === 0 ? (m.color === 'w' ? 1 : -1) : after.scoreMate)
        : winPercent(after.scoreCp);
    const wpBeforeMover = m.color === 'w' ? wpBeforeWhite : 100 - wpBeforeWhite;
    const wpAfterMover = m.color === 'w' ? wpAfterWhite : 100 - wpAfterWhite;
    const accuracy = moveAccuracy(wpBeforeMover, wpAfterMover);
    whiteWinPctsAll.push(wpAfterWhite);
    moveAccRecords.push({ color: m.color, accuracy: moveEvalUnavailable ? null : accuracy });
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

    if (!moveEvalUnavailable) {
      if (m.color === 'w') {
        whiteCounts[primary]++;
        whiteAccs.push(accuracy);
        whiteWinPcts.push(epBeforeMover * 100);
        whiteCpLosses.push(Math.min(1000, cpLoss));
      } else {
        blackCounts[primary]++;
        blackAccs.push(accuracy);
        blackWinPcts.push(epBeforeMover * 100);
        blackCpLosses.push(Math.min(1000, cpLoss));
      }

      // Phase bucketing
      const nonPawns = countNonPawnPieces(m.fenBefore);
      const phase =
        nonPawns <= 6 ? 'endgame' : m.ply <= openingLimitPly ? 'opening' : 'middlegame';
      phaseAcc[phase].count++;
      if (m.color === 'w') phaseAcc[phase].w.push(accuracy);
      else phaseAcc[phase].b.push(accuracy);
    }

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
      evalSource: before.source,
      openingStatus: isBook ? `${opening.eco}: ${opening.name}` : null,
      engineConfigVersion: reviewConfig.engineVersion,
    });
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const v2Accuracy = computeGameAccuracy(whiteWinPctsAll, moveAccRecords);
  const whiteAccuracy =
    v2Accuracy.white ?? aggregateLichessAccuracy(whiteAccs, whiteWinPcts) ?? 100;
  const blackAccuracy =
    v2Accuracy.black ?? aggregateLichessAccuracy(blackAccs, blackWinPcts) ?? 100;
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
    whiteEstimatedElo: 0,
    blackEstimatedElo: 0,
    whiteCounts,
    blackCounts,
    phasePerformance,
    analyzedAt: new Date().toISOString(),
  };
}
