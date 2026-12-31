import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Allow Node 24 to resolve extensionless TypeScript relative imports in src/.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.join(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsCandidate)) {
        return {
          url: pathToFileURL(tsCandidate).href,
          shortCircuit: true,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  INITIAL_WHITE_CP,
  classifyMove,
  classifyPositiveLabel,
  computeGameAccuracy,
  isUnanalysedEval,
  judgeCpMove,
  judgeMateMove,
  moveAccuracy,
  toWhitePerspective,
  winPercent,
  winPercentMate,
  winningChances,
} = await import('../src/utils/analysisV2.ts');

const TOLERANCE = 0.001;

function assertApprox(actual, expected, tol = TOLERANCE, message) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    message ?? `Expected ${actual} to be within ${tol} of ${expected}`
  );
}

test('Section 4.1 & 10: winPercent exact values and clamping', () => {
  assertApprox(winningChances(0), 0);
  assertApprox(winPercent(0), 50.000);
  assertApprox(winPercent(100), 59.103);
  assertApprox(winPercent(300), 75.113);
  assertApprox(winPercent(1000), 97.545);
  assertApprox(winPercent(1500), 97.545);
  assertApprox(winPercent(-1000), 100 - 97.545);
  assertApprox(winPercent(-1500), winPercent(-1000));

  assertApprox(winPercentMate(3), 97.545);
  assertApprox(winPercentMate(-3), 100 - 97.545);
  assertApprox(winPercentMate(0), 100 - 97.545);
});

test('Section 4.1: toWhitePerspective converts cp and mate scores immutably', () => {
  const rawBlackCp = { cp: -120 };
  const whiteCp = toWhitePerspective(rawBlackCp, 'b');
  assert.deepEqual(whiteCp, { cp: 120 });
  assert.deepEqual(rawBlackCp, { cp: -120 });

  assert.deepEqual(toWhitePerspective({ cp: 120 }, 'w'), { cp: 120 });
  assert.deepEqual(toWhitePerspective({ cp: 0 }, 'b'), { cp: 0 });
  assert.deepEqual(toWhitePerspective({ mate: 4 }, 'w'), { mate: 4 });
  assert.deepEqual(toWhitePerspective({ mate: 4 }, 'b'), { mate: -4 });
  assert.deepEqual(toWhitePerspective({ mate: -2 }, 'b'), { mate: 2 });
  assert.deepEqual(toWhitePerspective({ mate: 0 }, 'b'), { mate: 0 });
  assert.ok(Object.is(toWhitePerspective({ cp: 0 }, 'b').cp, 0));
  assert.ok(Object.is(toWhitePerspective({ mate: 0 }, 'b').mate, 0));
});

test('Section 4.1: isUnanalysedEval rejects null/undefined/failed/cancelled/timed-out evals', () => {
  assert.equal(isUnanalysedEval(null), true);
  assert.equal(isUnanalysedEval(undefined), true);
  assert.equal(isUnanalysedEval({}), true);
  assert.equal(isUnanalysedEval({ cp: NaN }), true);
  assert.equal(isUnanalysedEval({ cp: Infinity }), true);
  assert.equal(isUnanalysedEval({ cp: 0, failed: true }), true);
  assert.equal(isUnanalysedEval({ cp: 0, cancelled: true }), true);
  assert.equal(isUnanalysedEval({ cp: 0, timedOut: true }), true);
  assert.equal(isUnanalysedEval({ cp: 0, error: new Error('timeout') }), true);
  assert.equal(isUnanalysedEval({ cp: 0, status: 'failed' }), true);
  assert.equal(isUnanalysedEval({ cp: 0, status: 'cancelled' }), true);
  assert.equal(isUnanalysedEval({ cp: 0, status: 'timed_out' }), true);

  assert.equal(isUnanalysedEval({ cp: 0 }), false);
  assert.equal(isUnanalysedEval({ mate: 3 }), false);
  assert.equal(isUnanalysedEval({ mate: 0 }), false);
  assert.equal(isUnanalysedEval({ cp: -250, failed: false }), false);
});

test('Section 4.2 & 10: centipawn judgements for White and mirrored Black', () => {
  assert.equal(judgeCpMove(20, -150), 'blunder');
  assert.equal(judgeCpMove(0, -150), 'mistake');
  assert.equal(judgeCpMove(0, -100), 'inaccuracy');
  assert.equal(judgeCpMove(900, 600), 'inaccuracy');
  assert.equal(judgeCpMove(50, 20), null);

  // Full classifyMove check: White
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: { cp: 20 }, afterEval: { cp: -150 } }), 'blunder');
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: { cp: 0 }, afterEval: { cp: -150 } }), 'mistake');
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: { cp: 0 }, afterEval: { cp: -100 } }), 'inaccuracy');
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: { cp: 900 }, afterEval: { cp: 600 } }), 'inaccuracy');

  // Exact mirrored cases for Black (White-perspective evals negated)
  assert.equal(classifyMove({ sideToMove: 'b', beforeEval: { cp: -20 }, afterEval: { cp: 150 } }), 'blunder');
  assert.equal(classifyMove({ sideToMove: 'b', beforeEval: { cp: 0 }, afterEval: { cp: 150 } }), 'mistake');
  assert.equal(classifyMove({ sideToMove: 'b', beforeEval: { cp: 0 }, afterEval: { cp: 100 } }), 'inaccuracy');
  assert.equal(classifyMove({ sideToMove: 'b', beforeEval: { cp: -900 }, afterEval: { cp: -600 } }), 'inaccuracy');
});

test('Section 4.3: mate judgement boundary table', () => {
  // Non-mate -> getting mated
  assert.equal(judgeMateMove({ beforeCpMover: -1000, afterCpMover: 0, afterMateMover: -3 }), 'inaccuracy');
  assert.equal(judgeMateMove({ beforeCpMover: -999, afterCpMover: 0, afterMateMover: -3 }), 'mistake');
  assert.equal(judgeMateMove({ beforeCpMover: -701, afterCpMover: 0, afterMateMover: -3 }), 'mistake');
  assert.equal(judgeMateMove({ beforeCpMover: -700, afterCpMover: 0, afterMateMover: -3 }), 'blunder');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, afterMateMover: -3 }), 'blunder');
  assert.equal(judgeMateMove({ beforeCpMover: 500, afterCpMover: 0, afterMateMover: -1 }), 'blunder');

  // Forced mate -> lost mate (non-mate)
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 1000, beforeMateMover: 4 }), 'inaccuracy');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 999, beforeMateMover: 4 }), 'mistake');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 701, beforeMateMover: 4 }), 'mistake');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 700, beforeMateMover: 4 }), 'blunder');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: 4 }), 'blunder');
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: -300, beforeMateMover: 4 }), 'blunder');

  // Mate -> getting mated
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: 3, afterMateMover: -2 }), 'blunder');

  // Slower mate, still getting mated, escaping mate -> null
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: 2, afterMateMover: 6 }), null);
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: -5, afterMateMover: -2 }), null);
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: -3 }), null);

  // Delivered checkmate: NEVER penalized
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, beforeMateMover: 1, afterMateMover: 0 }), null);
  assert.equal(judgeMateMove({ beforeCpMover: 0, afterCpMover: 0, isCheckmate: true }), null);

  // Mirrored mate checks via classifyMove for Black
  assert.equal(
    classifyMove({ sideToMove: 'b', beforeEval: { cp: 999 }, afterEval: { mate: 3 } }),
    'mistake'
  );
  assert.equal(
    classifyMove({ sideToMove: 'b', beforeEval: { cp: 1000 }, afterEval: { mate: 3 } }),
    'inaccuracy'
  );
  assert.equal(
    classifyMove({ sideToMove: 'b', beforeEval: { cp: 700 }, afterEval: { mate: 3 } }),
    'blunder'
  );
  assert.equal(
    classifyMove({ sideToMove: 'b', beforeEval: { mate: -2 }, afterEval: { mate: 0 }, isCheckmate: true }),
    'excellent'
  );
  assert.notEqual(
    classifyMove({ sideToMove: 'w', beforeEval: { mate: 1 }, afterEval: { mate: 0 } }),
    'blunder'
  );
});

test('Section 4.4: positive label precedence, no brilliant, best move never penalized', () => {
  // Precedence: book > forced > great > best > excellent > good
  assert.equal(
    classifyPositiveLabel({
      isBook: true,
      legalMoveCount: 1,
      isBestMove: true,
      secondBestWcDrop: 0.5,
      wcLoss: 0,
    }),
    'book'
  );
  assert.equal(
    classifyPositiveLabel({
      legalMoveCount: 1,
      isBestMove: true,
      secondBestWcDrop: 0.5,
      wcLoss: 0,
    }),
    'forced'
  );
  assert.equal(
    classifyPositiveLabel({
      isBestMove: true,
      secondBestWcDrop: 0.20,
      isSimpleRecapture: false,
      wcLoss: 0,
    }),
    'great'
  );
  // Simple recapture downgrades great -> best
  assert.equal(
    classifyPositiveLabel({
      isBestMove: true,
      secondBestWcDrop: 0.40,
      isSimpleRecapture: true,
      wcLoss: 0,
    }),
    'best'
  );
  // Second best gap < 0.20 -> best
  assert.equal(
    classifyPositiveLabel({
      isBestMove: true,
      secondBestWcDrop: 0.19,
      wcLoss: 0,
    }),
    'best'
  );
  assert.equal(classifyPositiveLabel({ wcLoss: 0.019 }), 'excellent');
  assert.equal(classifyPositiveLabel({ wcLoss: 0.02 }), 'good');
  assert.equal(classifyPositiveLabel({ wcLoss: 0.08 }), 'good');

  // Engine top move is NEVER given a negative judgement even if eval dropped between depths
  assert.equal(
    classifyMove({
      sideToMove: 'w',
      beforeEval: { cp: 300 },
      afterEval: { cp: -100 },
      isBestMove: true,
    }),
    'best'
  );

  // Never emits 'brilliant'
  const candidate = classifyMove({
    sideToMove: 'w',
    beforeEval: { cp: 50 },
    afterEval: { cp: 400 },
    isBestMove: true,
    secondBestWcDrop: 0.6,
    isSimpleRecapture: false,
  });
  assert.equal(candidate, 'great');
  assert.notEqual(candidate, 'brilliant');
});

test('Unanalysed evals produce null judgement and incomplete game accuracy', () => {
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: null, afterEval: { cp: -200 } }), null);
  assert.equal(classifyMove({ sideToMove: 'w', beforeEval: { cp: 0 }, afterEval: { timedOut: true } }), null);
  assert.equal(classifyMove({ sideToMove: 'b', beforeEval: { cancelled: true }, afterEval: { cp: 0 } }), null);

  const incomplete = computeGameAccuracy(
    [winPercent(INITIAL_WHITE_CP), 50, 50],
    [
      { color: 'w', accuracy: 95 },
      { color: 'b', accuracy: null },
    ]
  );
  assert.deepEqual(incomplete, { white: null, black: null, incomplete: true });
});

test('Section 5 & 10: moveAccuracy exact value and deterministic computeGameAccuracy', () => {
  assert.equal(INITIAL_WHITE_CP, 15);
  assert.equal(moveAccuracy(50, 50), 100);
  assert.equal(moveAccuracy(50, 62), 100);
  assertApprox(moveAccuracy(60, 50), 64.580);
  assertApprox(moveAccuracy(80, 70), 64.580);

  // Empty game
  assert.deepEqual(computeGameAccuracy([winPercent(INITIAL_WHITE_CP)], []), {
    white: null,
    black: null,
    incomplete: false,
  });

  // Perfect game -> 100 for both sides
  const perfect = computeGameAccuracy(
    [51.4, 51.4, 51.4, 51.4, 51.4],
    [
      { color: 'w', accuracy: 100 },
      { color: 'b', accuracy: 100 },
      { color: 'w', accuracy: 100 },
      { color: 'b', accuracy: 100 },
    ]
  );
  assert.equal(perfect.incomplete, false);
  assertApprox(perfect.white, 100);
  assertApprox(perfect.black, 100);

  // Fixed eval list with known volatility weighting and harmonic mean guard (0 accuracy)
  const whiteWinPcts = [50, 50, 52, 80, 40];
  const moveAccs = [
    { color: 'w', accuracy: 90 },
    { color: 'b', accuracy: 80 },
    { color: 'w', accuracy: 50 },
    { color: 'b', accuracy: 0 },
  ];
  const result = computeGameAccuracy(whiteWinPcts, moveAccs);
  assert.equal(result.incomplete, false);

  // Manual check: moveCount = 4 -> window = clamp(floor(0.4), 2, 8) = 2
  // White ply 0 (idx 0): window [50, 50] -> std 0 -> weight 0.5, acc 90
  // White ply 2 (idx 2): window [52, 80] -> std 14 -> weight 12, acc 50
  const expectedWhiteWeighted = (0.5 * 90 + 12 * 50) / (0.5 + 12);
  const expectedWhiteHarmonic = 2 / (1 / 90 + 1 / 50);
  const expectedWhite = (expectedWhiteWeighted + expectedWhiteHarmonic) / 2;
  assertApprox(result.white, expectedWhite, 1e-9);

  // Black ply 1 (idx 1): window [50, 52] -> std 1 -> weight 1, acc 80
  // Black ply 3 (idx 3): window [80, 40] -> std 20 -> weight 12, acc 0 (guarded to 0.001)
  const expectedBlackWeighted = (1 * 80 + 12 * 0) / (1 + 12);
  const expectedBlackHarmonic = 2 / (1 / 80 + 1 / 0.001);
  const expectedBlack = (expectedBlackWeighted + expectedBlackHarmonic) / 2;
  assertApprox(result.black, expectedBlack, 1e-9);
});
