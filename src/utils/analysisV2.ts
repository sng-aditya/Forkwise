export type Side = 'w' | 'b';

export type NegativeJudgement = 'inaccuracy' | 'mistake' | 'blunder';

export type PositiveLabel = 'book' | 'forced' | 'great' | 'best' | 'excellent' | 'good';

export type MoveLabel = NegativeJudgement | PositiveLabel;

export interface RawScore {
  cp?: number | null;
  mate?: number | null;
}

export interface EvalInput extends RawScore {
  failed?: boolean;
  cancelled?: boolean;
  timedOut?: boolean;
  error?: unknown;
  status?: string;
}

export interface WhiteScore {
  cp?: number;
  mate?: number;
}

export interface MateJudgementInput {
  /** Centipawn score from mover's perspective before the move (use 0 when mate). */
  beforeCpMover: number;
  /** Centipawn score from mover's perspective after the move (use 0 when mate). */
  afterCpMover: number;
  /** Mate-in-N from mover's perspective before the move, or null/undefined if not a mate score. */
  beforeMateMover?: number | null;
  /** Mate-in-N from mover's perspective after the move, or null/undefined if not a mate score. */
  afterMateMover?: number | null;
  /** True when the move delivered checkmate on the board. */
  isCheckmate?: boolean;
}

export interface PositiveLabelInput {
  isBook?: boolean;
  legalMoveCount?: number;
  isForced?: boolean;
  isBestMove?: boolean;
  /** Winning-chances gap between best move and second-best move (0..2 scale). */
  secondBestWcDrop?: number | null;
  isSimpleRecapture?: boolean;
  /** Mover's winning-chances loss for this move (0..2 scale). */
  wcLoss: number;
}

export interface ClassifyMoveInput {
  sideToMove: Side;
  beforeEval: EvalInput | null | undefined;
  afterEval: EvalInput | null | undefined;
  isCheckmate?: boolean;
  isBook?: boolean;
  legalMoveCount?: number;
  isForced?: boolean;
  isBestMove?: boolean;
  secondBestWcDrop?: number | null;
  isSimpleRecapture?: boolean;
}

export interface MoveAccuracyEntry {
  color: Side;
  accuracy: number | null;
}

export interface GameAccuracyResult {
  white: number | null;
  black: number | null;
  incomplete: boolean;
}

const WINNING_CHANCES_MULTIPLIER = 0.00368208;
const WIN_PERCENT_CP_LIMIT = 1000;

export const INITIAL_WHITE_CP = 15;

export const JUDGEMENT_THRESHOLDS = {
  inaccuracy: 0.10,
  mistake: 0.20,
  blunder: 0.30,
  excellentMaxLoss: 0.02,
  greatSecondBestDrop: 0.20,
} as const;

const ACCURACY_A = 103.1668100711649;
const ACCURACY_B = 0.04354415386753951;
const ACCURACY_C = -3.166924740191411;

const MIN_WINDOW_SIZE = 2;
const MAX_WINDOW_SIZE = 8;
const MIN_PLY_WEIGHT = 0.5;
const MAX_PLY_WEIGHT = 12;
const HARMONIC_MIN_ACCURACY = 0.001;

const UNANALYSED_STATUSES = new Set([
  'failed',
  'error',
  'cancelled',
  'canceled',
  'timeout',
  'timed_out',
  'timed-out',
  'unanalysed',
  'unanalyzed',
  'pending',
]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function stdDev(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
  }
  const mean = sum / values.length;
  let sqDiffSum = 0;
  for (let i = 0; i < values.length; i += 1) {
    const diff = values[i] - mean;
    sqDiffSum += diff * diff;
  }
  return Math.sqrt(sqDiffSum / values.length);
}

/**
 * Converts a centipawn evaluation to winning chances in [-1, +1].
 */
export function winningChances(cp: number): number {
  return 2 / (1 + Math.exp(-WINNING_CHANCES_MULTIPLIER * cp)) - 1;
}

/**
 * Converts a centipawn evaluation (clamped to [-1000, +1000]) to win percent in [0, 100].
 */
export function winPercent(cp: number): number {
  const clampedCp = clamp(cp, -WIN_PERCENT_CP_LIMIT, WIN_PERCENT_CP_LIMIT);
  return 50 + 50 * winningChances(clampedCp);
}

/**
 * Converts a mate-in-N score to win percent. For mate === 0, caller must pass side perspective.
 */
export function winPercentMate(mate: number): number {
  return winPercent(mate > 0 ? WIN_PERCENT_CP_LIMIT : -WIN_PERCENT_CP_LIMIT);
}

/**
 * Converts a UCI side-to-move score to White's perspective without mutating input.
 */
export function toWhitePerspective(score: RawScore, sideToMove: Side): WhiteScore {
  const sign = sideToMove === 'w' ? 1 : -1;
  const result: WhiteScore = {};
  if (isFiniteNumber(score.cp)) {
    result.cp = score.cp === 0 ? 0 : score.cp * sign;
  }
  if (isFiniteNumber(score.mate)) {
    result.mate = score.mate === 0 ? 0 : score.mate * sign;
  }
  return result;
}

/**
 * Returns true for null, undefined, failed, cancelled, timed-out, or scoreless evaluations.
 */
export function isUnanalysedEval(ev: unknown): boolean {
  if (ev === null || ev === undefined || typeof ev !== 'object') {
    return true;
  }
  const candidate = ev as EvalInput;
  if (candidate.failed === true || candidate.cancelled === true || candidate.timedOut === true) {
    return true;
  }
  if (candidate.error !== undefined && candidate.error !== null && candidate.error !== false) {
    return true;
  }
  if (typeof candidate.status === 'string' && UNANALYSED_STATUSES.has(candidate.status.toLowerCase())) {
    return true;
  }
  const hasCp = isFiniteNumber(candidate.cp);
  const hasMate = isFiniteNumber(candidate.mate);
  return !hasCp && !hasMate;
}

/**
 * Section 4.2: Centipawn judgement from mover's perspective based on winningChances drop.
 */
export function judgeCpMove(beforeCpMover: number, afterCpMover: number): NegativeJudgement | null {
  const drop = winningChances(beforeCpMover) - winningChances(afterCpMover);
  if (drop >= JUDGEMENT_THRESHOLDS.blunder) return 'blunder';
  if (drop >= JUDGEMENT_THRESHOLDS.mistake) return 'mistake';
  if (drop >= JUDGEMENT_THRESHOLDS.inaccuracy) return 'inaccuracy';
  return null;
}

/**
 * Section 4.3: Mate judgement using mover-perspective cp (0 when mate) and mate scores.
 */
export function judgeMateMove(input: MateJudgementInput): NegativeJudgement | null {
  const {
    beforeCpMover,
    afterCpMover,
    beforeMateMover = null,
    afterMateMover = null,
    isCheckmate = false,
  } = input;

  if (isCheckmate || afterMateMover === 0) {
    return null;
  }

  const beforeIsMate = isFiniteNumber(beforeMateMover);
  const afterIsMate = isFiniteNumber(afterMateMover);

  if (!beforeIsMate && afterIsMate && afterMateMover < 0) {
    if (beforeCpMover < -999) return 'inaccuracy';
    if (beforeCpMover < -700) return 'mistake';
    return 'blunder';
  }

  if (beforeIsMate && beforeMateMover > 0 && !afterIsMate) {
    if (afterCpMover > 999) return 'inaccuracy';
    if (afterCpMover > 700) return 'mistake';
    return 'blunder';
  }

  if (beforeIsMate && beforeMateMover > 0 && afterIsMate && afterMateMover < 0) {
    return 'blunder';
  }

  return null;
}

/**
 * Section 4.4: Positive labels (first match wins when no negative judgement applies).
 */
export function classifyPositiveLabel(input: PositiveLabelInput): PositiveLabel {
  const {
    isBook = false,
    legalMoveCount,
    isForced = false,
    isBestMove = false,
    secondBestWcDrop = null,
    isSimpleRecapture = false,
    wcLoss,
  } = input;

  if (isBook) return 'book';
  if (isForced || legalMoveCount === 1) return 'forced';
  if (
    isBestMove &&
    secondBestWcDrop !== null &&
    secondBestWcDrop >= JUDGEMENT_THRESHOLDS.greatSecondBestDrop &&
    !isSimpleRecapture
  ) {
    return 'great';
  }
  if (isBestMove) return 'best';
  if (wcLoss < JUDGEMENT_THRESHOLDS.excellentMaxLoss) return 'excellent';
  return 'good';
}

function scoreToMoverCp(score: EvalInput, sideToMove: Side): number {
  const sign = sideToMove === 'w' ? 1 : -1;
  if (isFiniteNumber(score.mate)) {
    return 0;
  }
  return isFiniteNumber(score.cp) ? score.cp * sign : 0;
}

function scoreToMoverMate(score: EvalInput, sideToMove: Side): number | null {
  if (!isFiniteNumber(score.mate)) {
    return null;
  }
  if (score.mate === 0) {
    return 0;
  }
  const sign = sideToMove === 'w' ? 1 : -1;
  return score.mate * sign;
}

/**
 * Classifies a move from White-perspective before/after evaluations.
 * Returns null if either evaluation is unanalysed/failed.
 */
export function classifyMove(input: ClassifyMoveInput): MoveLabel | null {
  const {
    sideToMove,
    beforeEval,
    afterEval,
    isCheckmate = false,
    isBook = false,
    legalMoveCount,
    isForced = false,
    isBestMove = false,
    secondBestWcDrop = null,
    isSimpleRecapture = false,
  } = input;

  if (isUnanalysedEval(beforeEval) || isUnanalysedEval(afterEval)) {
    return null;
  }

  const validBefore = beforeEval as EvalInput;
  const validAfter = afterEval as EvalInput;

  const beforeMateMover = scoreToMoverMate(validBefore, sideToMove);
  const afterMateMover = scoreToMoverMate(validAfter, sideToMove);
  const beforeCpMover = scoreToMoverCp(validBefore, sideToMove);
  const afterCpMover = scoreToMoverCp(validAfter, sideToMove);

  const hasMate = beforeMateMover !== null || afterMateMover !== null;

  let negativeJudgement: NegativeJudgement | null = null;
  if (!isBestMove && !isCheckmate && afterMateMover !== 0) {
    if (hasMate) {
      negativeJudgement = judgeMateMove({
        beforeCpMover,
        afterCpMover,
        beforeMateMover,
        afterMateMover,
        isCheckmate,
      });
    } else {
      negativeJudgement = judgeCpMove(beforeCpMover, afterCpMover);
    }
  }

  if (negativeJudgement !== null) {
    return negativeJudgement;
  }

  const beforeWc =
    beforeMateMover !== null ? (beforeMateMover > 0 ? 1 : -1) : winningChances(beforeCpMover);
  const afterWc =
    afterMateMover !== null
      ? afterMateMover === 0
        ? 1
        : afterMateMover > 0
          ? 1
          : -1
      : winningChances(afterCpMover);
  const wcLoss = Math.max(0, beforeWc - afterWc);

  return classifyPositiveLabel({
    isBook,
    legalMoveCount,
    isForced,
    isBestMove,
    secondBestWcDrop,
    isSimpleRecapture,
    wcLoss,
  });
}

/**
 * Section 5: Per-move accuracy from mover's win-percent before and after the move.
 */
export function moveAccuracy(winPctBeforeMover: number, winPctAfterMover: number): number {
  if (winPctAfterMover >= winPctBeforeMover) {
    return 100;
  }
  const raw =
    ACCURACY_A * Math.exp(-ACCURACY_B * (winPctBeforeMover - winPctAfterMover)) +
    ACCURACY_C +
    1;
  return clamp(raw, 0, 100);
}

function playerGameAccuracy(weightedAccs: ReadonlyArray<{ accuracy: number; weight: number }>): number | null {
  if (weightedAccs.length === 0) {
    return null;
  }
  let weightedSum = 0;
  let weightTotal = 0;
  let inverseSum = 0;

  for (let i = 0; i < weightedAccs.length; i += 1) {
    const { accuracy, weight } = weightedAccs[i];
    weightedSum += accuracy * weight;
    weightTotal += weight;
    inverseSum += 1 / Math.max(accuracy, HARMONIC_MIN_ACCURACY);
  }

  const weightedMean = weightTotal > 0 ? weightedSum / weightTotal : 0;
  const harmonicMean = weightedAccs.length / inverseSum;
  return (weightedMean + harmonicMean) / 2;
}

/**
 * Section 5: Volatility-weighted + harmonic-mean game accuracy for White and Black.
 * Returns incomplete: true with null accuracies if any position is unanalysed.
 */
export function computeGameAccuracy(
  whiteWinPctsIncludingInitial: readonly number[],
  moveAccuracies: readonly MoveAccuracyEntry[]
): GameAccuracyResult {
  const hasInvalidAccuracy = moveAccuracies.some(
    (entry) => entry.accuracy === null || !isFiniteNumber(entry.accuracy)
  );
  const hasInvalidWinPct = whiteWinPctsIncludingInitial.some((pct) => !isFiniteNumber(pct));

  if (hasInvalidAccuracy || hasInvalidWinPct) {
    return { white: null, black: null, incomplete: true };
  }

  const moveCount = moveAccuracies.length;
  if (moveCount === 0) {
    return { white: null, black: null, incomplete: false };
  }

  const windowSize = clamp(Math.floor(moveCount / 10), MIN_WINDOW_SIZE, MAX_WINDOW_SIZE);
  const whiteEntries: Array<{ accuracy: number; weight: number }> = [];
  const blackEntries: Array<{ accuracy: number; weight: number }> = [];

  for (let i = 0; i < moveCount; i += 1) {
    const endIdx = Math.min(
      whiteWinPctsIncludingInitial.length,
      Math.max(windowSize, i + 2)
    );
    const startIdx = Math.max(0, endIdx - windowSize);
    const windowValues = whiteWinPctsIncludingInitial.slice(startIdx, endIdx);
    const weight = clamp(stdDev(windowValues), MIN_PLY_WEIGHT, MAX_PLY_WEIGHT);

    const entry = {
      accuracy: moveAccuracies[i].accuracy as number,
      weight,
    };
    if (moveAccuracies[i].color === 'w') {
      whiteEntries.push(entry);
    } else {
      blackEntries.push(entry);
    }
  }

  return {
    white: playerGameAccuracy(whiteEntries),
    black: playerGameAccuracy(blackEntries),
    incomplete: false,
  };
}
