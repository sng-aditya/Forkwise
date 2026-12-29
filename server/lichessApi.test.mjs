import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Allow Node 24 to resolve extensionless TypeScript relative imports in src/
// so tests execute directly against the real src/services/lichessApi.ts module.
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
  countPiecesInFen,
  normalizeFen,
  normalizeGameResult,
} = await import('../src/services/lichessApi.ts');

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('normalizeFen passes through valid 6-field FEN strings', () => {
  assert.equal(normalizeFen(STARTING_FEN), STARTING_FEN);

  const midgame = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  assert.equal(normalizeFen(midgame), midgame);
  assert.equal(normalizeFen(`  ${midgame}  `), midgame);
});

test('normalizeFen completes 1-field piece placement strings with default fields', () => {
  const afterE4Placement = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
  assert.equal(
    normalizeFen(afterE4Placement),
    `${afterE4Placement} w - - 0 1`
  );

  assert.equal(
    normalizeFen(`${afterE4Placement} b`),
    `${afterE4Placement} b - - 0 1`
  );
});

test('normalizeFen falls back to starting position for malformed inputs', () => {
  assert.equal(normalizeFen(''), STARTING_FEN);
  assert.equal(normalizeFen('   '), STARTING_FEN);
  assert.equal(normalizeFen('not-a-valid-fen'), STARTING_FEN);
  assert.equal(normalizeFen('8/8/8/8/8/8/8 w - - 0 1'), STARTING_FEN);
  assert.equal(normalizeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/9 w KQkq - 0 1'), STARTING_FEN);
  assert.equal(normalizeFen(null), STARTING_FEN);
  assert.equal(normalizeFen(undefined), STARTING_FEN);
  assert.equal(normalizeFen(42), STARTING_FEN);
});

test('normalizeGameResult maps canonical and alias result strings', () => {
  assert.equal(normalizeGameResult('1-0'), '1-0');
  assert.equal(normalizeGameResult('white'), '1-0');
  assert.equal(normalizeGameResult('  White  '), '1-0');

  assert.equal(normalizeGameResult('0-1'), '0-1');
  assert.equal(normalizeGameResult('black'), '0-1');
  assert.equal(normalizeGameResult('  BLACK  '), '0-1');

  assert.equal(normalizeGameResult('1/2-1/2'), '1/2-1/2');
  assert.equal(normalizeGameResult('½-½'), '1/2-1/2');
  assert.equal(normalizeGameResult('0.5-0.5'), '1/2-1/2');
  assert.equal(normalizeGameResult('draw'), '1/2-1/2');
  assert.equal(normalizeGameResult('  Draw  '), '1/2-1/2');

  assert.equal(normalizeGameResult('*'), '*');
  assert.equal(normalizeGameResult('ongoing'), '*');
  assert.equal(normalizeGameResult('started'), '*');
  assert.equal(normalizeGameResult('created'), '*');
  assert.equal(normalizeGameResult(''), '*');
});

test('normalizeGameResult returns * for unexpected strings and non-strings', () => {
  assert.equal(normalizeGameResult('unknown'), '*');
  assert.equal(normalizeGameResult('2-0'), '*');
  assert.equal(normalizeGameResult('drawish'), '*');
  assert.equal(normalizeGameResult(null), '*');
  assert.equal(normalizeGameResult(undefined), '*');
  assert.equal(normalizeGameResult(123), '*');
  assert.equal(normalizeGameResult({}), '*');
});

test('countPiecesInFen counts pieces accurately for standard and endgame positions', () => {
  assert.equal(countPiecesInFen(STARTING_FEN), 32);
  assert.equal(countPiecesInFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'), 32);

  // K+P vs K = 3
  assert.equal(countPiecesInFen('8/8/8/4k3/8/4P3/4K3/8 w - - 0 1'), 3);

  // K+Q vs K+R = 4
  assert.equal(countPiecesInFen('4k2r/8/8/8/8/8/8/4K2Q w - - 0 1'), 4);

  // K+Q+R vs K+R = 5
  assert.equal(countPiecesInFen('4k2r/8/8/8/8/8/8/4K1QR w - - 0 1'), 5);
});

test('countPiecesInFen returns fallback value for invalid or empty inputs', () => {
  assert.equal(countPiecesInFen(''), 0);
  assert.equal(countPiecesInFen('   '), 0);
  assert.equal(countPiecesInFen('---'), 0);
  assert.equal(countPiecesInFen(null), 0);
  assert.equal(countPiecesInFen(undefined), 0);
});
