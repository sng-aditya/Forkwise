import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Allow Node 24 to resolve extensionless TypeScript relative imports in src/
// so tests execute directly against the real src/utils/analysis.ts module.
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
  LICHESS_DEFAULT_THRESHOLDS,
  aggregateLichessAccuracy,
  classifyWithRules,
  cpToExpectedPoints,
  cpToWinningChances,
  expectedPointsLossToAccuracy,
} = await import('../src/utils/analysis.ts');

const DEFAULT_RULES = {
  bestMaxLoss: 0.005,
  excellentMaxLoss: 0.02,
  goodMaxLoss: 0.05,
  inaccuracyMaxLoss: 0.10,
  mistakeMaxLoss: 0.20,
  brilliantMinEvalCp: -30,
  greatMinDiffCp: 135,
  missMinGainCp: 160,
};

function makeMoveParams(overrides = {}) {
  return {
    isBook: false,
    playedUci: 'e2e4',
    bestMoveUci: 'd2d4',
    bestMoveSan: 'd4',
    san: 'e4',
    epBeforeMover: 0.5,
    epAfterMover: 0.5,
    cpLoss: 0,
    evalBeforeMover: 0,
    evalAfterMover: 0,
    secondBestDiffCp: null,
    materialSacrificed: false,
    mateBeforeMover: null,
    mateAfterMover: null,
    ...overrides,
  };
}

/**
 * Helper to construct epBeforeMover / epAfterMover giving an exact ΔWC loss.
 * Since WC = 2 * EP - 1, ΔWC = deltaWc corresponds to ΔEP = deltaWc / 2.
 */
function paramsForDeltaWc(deltaWc, extra = {}) {
  const wcBefore = 0.4;
  const wcAfter = wcBefore - deltaWc;
  return makeMoveParams({
    epBeforeMover: (wcBefore + 1) / 2,
    epAfterMover: (wcAfter + 1) / 2,
    ...extra,
  });
}

test('Lichess default threshold constants match documented values', () => {
  assert.equal(LICHESS_DEFAULT_THRESHOLDS.inaccuracy, 0.10);
  assert.equal(LICHESS_DEFAULT_THRESHOLDS.mistake, 0.20);
  assert.equal(LICHESS_DEFAULT_THRESHOLDS.blunder, 0.30);
});

test('cpToWinningChances follows exact logistic formula and is symmetric', () => {
  assert.equal(cpToWinningChances(0), 0);
  const pos800 = cpToWinningChances(800);
  const neg800 = cpToWinningChances(-800);
  const expected800 = 2 / (1 + Math.exp(-0.00368208 * 800)) - 1;

  assert.ok(Math.abs(pos800 - expected800) < 1e-12);
  assert.ok(Math.abs(pos800 + neg800) < 1e-12);
  assert.ok(cpToWinningChances(10000) <= 1 && cpToWinningChances(10000) > 0.99);
  assert.ok(cpToWinningChances(-10000) >= -1 && cpToWinningChances(-10000) < -0.99);

  assert.equal(cpToExpectedPoints(0), 0.5);
  assert.ok(Math.abs(cpToExpectedPoints(800) - (0.5 + 0.5 * expected800)) < 1e-12);
});

test('CP boundary values under Lichess default thresholds (0.099, 0.10, 0.20, 0.30)', () => {
  assert.equal(classifyWithRules(paramsForDeltaWc(0.0), DEFAULT_RULES).primary, 'best');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.099), DEFAULT_RULES).primary, 'best');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.10), DEFAULT_RULES).primary, 'inaccuracy');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.199), DEFAULT_RULES).primary, 'inaccuracy');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.20), DEFAULT_RULES).primary, 'mistake');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.299), DEFAULT_RULES).primary, 'mistake');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.30), DEFAULT_RULES).primary, 'blunder');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.65), DEFAULT_RULES).primary, 'blunder');
});

test('Never emits subjective brilliant/great/miss classifications', () => {
  const res = classifyWithRules(
    makeMoveParams({
      playedUci: 'd2d4',
      bestMoveUci: 'd2d4',
      secondBestDiffCp: 500,
      materialSacrificed: true,
      epBeforeMover: 0.55,
      epAfterMover: 0.85,
      evalBeforeMover: 50,
      evalAfterMover: 400,
    }),
    DEFAULT_RULES
  );
  assert.equal(res.primary, 'best');
  assert.equal(res.secondary, null);
});

test('Mover perspective invariant: symmetric White and Black blunders classify identically', () => {
  // White goes from +300 to -100 (White-positive)
  const whiteBefore = 300;
  const whiteAfter = -100;
  const whiteResult = classifyWithRules(
    makeMoveParams({
      epBeforeMover: cpToExpectedPoints(whiteBefore),
      epAfterMover: cpToExpectedPoints(whiteAfter),
      evalBeforeMover: whiteBefore,
      evalAfterMover: whiteAfter,
      cpLoss: whiteBefore - whiteAfter,
    }),
    DEFAULT_RULES
  );

  // Black goes from -300 to +100 (White-positive) -> Black-perspective +300 to -100
  const blackBeforeWhitePos = -300;
  const blackAfterWhitePos = 100;
  const blackResult = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1 - cpToExpectedPoints(blackBeforeWhitePos),
      epAfterMover: 1 - cpToExpectedPoints(blackAfterWhitePos),
      evalBeforeMover: -blackBeforeWhitePos,
      evalAfterMover: -blackAfterWhitePos,
      cpLoss: -blackBeforeWhitePos - -blackAfterWhitePos,
    }),
    DEFAULT_RULES
  );

  assert.equal(whiteResult.primary, 'blunder');
  assert.equal(blackResult.primary, whiteResult.primary);
});

test('Mate created from -800 is NOT best (classified as mistake)', () => {
  const res = classifyWithRules(
    makeMoveParams({
      epBeforeMover: cpToExpectedPoints(-800),
      epAfterMover: 0,
      evalBeforeMover: -800,
      evalAfterMover: -9980,
      mateBeforeMover: null,
      mateAfterMover: -2,
    }),
    DEFAULT_RULES
  );
  assert.notEqual(res.primary, 'best');
  assert.equal(res.primary, 'mistake');
});

test('Mate created from equal, winning, or winning-mate position is blunder', () => {
  const fromEqual = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 0.5,
      epAfterMover: 0,
      evalBeforeMover: 0,
      evalAfterMover: -9980,
      mateBeforeMover: null,
      mateAfterMover: -3,
    }),
    DEFAULT_RULES
  );
  assert.equal(fromEqual.primary, 'blunder');

  const fromMateFor = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1,
      epAfterMover: 0,
      evalBeforeMover: 9970,
      evalAfterMover: -9980,
      mateBeforeMover: 3,
      mateAfterMover: -2,
    }),
    DEFAULT_RULES
  );
  assert.equal(fromMateFor.primary, 'blunder');
});

test('Mate lost to +800 is NOT best (classified as mistake)', () => {
  const res = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1,
      epAfterMover: cpToExpectedPoints(800),
      evalBeforeMover: 9970,
      evalAfterMover: 800,
      mateBeforeMover: 3,
      mateAfterMover: null,
    }),
    DEFAULT_RULES
  );
  assert.notEqual(res.primary, 'best');
  assert.equal(res.primary, 'mistake');
});

test('Mate lost to equal or losing position is blunder', () => {
  const toEqual = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1,
      epAfterMover: 0.5,
      evalBeforeMover: 9960,
      evalAfterMover: 0,
      mateBeforeMover: 4,
      mateAfterMover: null,
    }),
    DEFAULT_RULES
  );
  assert.equal(toEqual.primary, 'blunder');

  const toLosing = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1,
      epAfterMover: cpToExpectedPoints(-250),
      evalBeforeMover: 9960,
      evalAfterMover: -250,
      mateBeforeMover: 4,
      mateAfterMover: null,
    }),
    DEFAULT_RULES
  );
  assert.equal(toLosing.primary, 'blunder');
});

test('Already-lost and already-winning mate transitions produce no false blunders', () => {
  const stillLosing = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 0,
      epAfterMover: 0,
      evalBeforeMover: -9950,
      evalAfterMover: -9980,
      mateBeforeMover: -5,
      mateAfterMover: -2,
    }),
    DEFAULT_RULES
  );
  assert.equal(stillLosing.primary, 'best');

  const stillWinning = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 1,
      epAfterMover: 1,
      evalBeforeMover: 9950,
      evalAfterMover: 9980,
      mateBeforeMover: 5,
      mateAfterMover: 2,
    }),
    DEFAULT_RULES
  );
  assert.equal(stillWinning.primary, 'best');
});

test('Escaping mate against and delivering checkmate (mate-0) are best', () => {
  const escaped = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 0,
      epAfterMover: 0.5,
      evalBeforeMover: -9970,
      evalAfterMover: 0,
      mateBeforeMover: -3,
      mateAfterMover: null,
    }),
    DEFAULT_RULES
  );
  assert.equal(escaped.primary, 'best');

  const checkmate0 = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 0.99,
      epAfterMover: 1,
      evalBeforeMover: 9990,
      evalAfterMover: 10000,
      mateBeforeMover: 1,
      mateAfterMover: 0,
    }),
    DEFAULT_RULES
  );
  assert.equal(checkmate0.primary, 'best');
});

test('Draw position stays best', () => {
  const res = classifyWithRules(
    makeMoveParams({
      epBeforeMover: 0.5,
      epAfterMover: 0.5,
      evalBeforeMover: 0,
      evalAfterMover: 0,
      cpLoss: 0,
    }),
    DEFAULT_RULES
  );
  assert.equal(res.primary, 'best');
});

test('Custom rules thresholds override Lichess defaults', () => {
  const strictRules = {
    ...DEFAULT_RULES,
    inaccuracyMaxLoss: 0.05,
    mistakeMaxLoss: 0.12,
  };
  assert.equal(classifyWithRules(paramsForDeltaWc(0.05), strictRules).primary, 'inaccuracy');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.12), strictRules).primary, 'mistake');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.22), strictRules).primary, 'blunder');

  const explicitBlunderRules = {
    ...DEFAULT_RULES,
    inaccuracyMaxLoss: 0.10,
    mistakeMaxLoss: 0.20,
    blunderMinLoss: 0.40,
  };
  assert.equal(classifyWithRules(paramsForDeltaWc(0.35), explicitBlunderRules).primary, 'mistake');
  assert.equal(classifyWithRules(paramsForDeltaWc(0.40), explicitBlunderRules).primary, 'blunder');
});

test('Accuracy calculation and volatility-weighted aggregation penalize blunders', () => {
  assert.equal(expectedPointsLossToAccuracy(0), 100);
  assert.equal(expectedPointsLossToAccuracy(-0.02), 100);
  assert.ok(expectedPointsLossToAccuracy(0.05) > expectedPointsLossToAccuracy(0.15));
  assert.ok(expectedPointsLossToAccuracy(0.15) > expectedPointsLossToAccuracy(0.40));

  assert.equal(aggregateLichessAccuracy([]), null);
  assert.equal(aggregateLichessAccuracy([100, 100, 100]), 100);

  // Harmonic blend must score strictly lower than naive arithmetic mean when a blunder occurs
  const accs = [100, 100, 100, 100, 20];
  const naiveMean = accs.reduce((a, b) => a + b, 0) / accs.length; // 84.0
  const aggUniform = aggregateLichessAccuracy(accs);
  assert.ok(aggUniform < naiveMean, `Expected ${aggUniform} < ${naiveMean}`);

  // Volatility weighting: blunder during sharp swings should weigh more than flat phase
  const flatWinPcts = [50, 50, 50, 50, 50];
  const volatileAccs = [100, 100, 100, 100, 20];
  const volatileWinPcts = [50, 50, 50, 85, 20];
  const flatScore = aggregateLichessAccuracy(volatileAccs, flatWinPcts);
  const volatileScore = aggregateLichessAccuracy(volatileAccs, volatileWinPcts);
  assert.ok(
    volatileScore < flatScore,
    `Expected volatile game (${volatileScore}) < flat game (${flatScore})`
  );
});
