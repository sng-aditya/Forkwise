import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Allow Node 24 to resolve extensionless TypeScript relative imports in src/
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

const { extractCoachFacts } = await import('../src/utils/coachFacts.ts');
const { buildCoachCommentary, buildCoachSummary } = await import('../src/utils/coachCommentary.ts');
const { clampVoiceSpeed, createCoachVoice } = await import('../src/utils/coachVoice.ts');

function factTypes(facts) {
  return facts.map((f) => f.type);
}

test('detects checkmate (Fool’s Mate)', () => {
  const facts = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    moveUci: 'd8h4',
    moveSan: 'Qh4#',
  });
  assert.ok(factTypes(facts).includes('checkmate'));
  assert.ok(!factTypes(facts).includes('check'));
});

test('detects check without checkmate', () => {
  const facts = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    moveUci: 'd1h5',
    moveSan: 'Qh5',
  });
  assert.ok(!factTypes(facts).includes('check'));

  const checkFacts = extractCoachFacts({
    fenBefore: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    moveUci: 'f1b5',
    moveSan: 'Bb5+',
  });
  assert.ok(factTypes(checkFacts).includes('check'));
  assert.ok(!factTypes(checkFacts).includes('checkmate'));
});

test('detects capture and material_change', () => {
  const facts = extractCoachFacts({
    fenBefore: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2',
    moveUci: 'e4d5',
    moveSan: 'exd5',
  });
  assert.ok(factTypes(facts).includes('capture'));
  assert.ok(factTypes(facts).includes('material_change'));
});

test('detects castling', () => {
  const facts = extractCoachFacts({
    fenBefore: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    moveUci: 'e1g1',
    moveSan: 'O-O',
  });
  assert.ok(factTypes(facts).includes('castling'));
});

test('detects promotion', () => {
  const facts = extractCoachFacts({
    fenBefore: '6k1/P7/8/8/8/8/8/6K1 w - - 0 1',
    moveUci: 'a7a8q',
    moveSan: 'a8=Q+',
  });
  assert.ok(factTypes(facts).includes('promotion'));
  assert.ok(factTypes(facts).includes('check'));
  assert.ok(factTypes(facts).includes('material_change'));
});

test('detects fork (knight attacking king and rook)', () => {
  const facts = extractCoachFacts({
    fenBefore: 'r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1',
    moveUci: 'd5c7',
    moveSan: 'Nc7+',
  });
  const fork = facts.find((f) => f.type === 'fork');
  assert.ok(fork, `Expected fork fact, got: ${factTypes(facts).join(', ')}`);
  assert.ok(fork.squares.includes('c7'));
  assert.ok(fork.squares.includes('e8'));
  assert.ok(fork.squares.includes('a8'));
});

test('detects passed pawn', () => {
  const facts = extractCoachFacts({
    fenBefore: '6k1/8/8/4P3/8/8/8/6K1 w - - 0 1',
    moveUci: 'e5e6',
    moveSan: 'e6',
  });
  assert.ok(factTypes(facts).includes('passed_pawn'));
});

test('detects open file for rook', () => {
  const facts = extractCoachFacts({
    fenBefore: '6k1/8/8/8/8/8/8/R5K1 w - - 0 1',
    moveUci: 'a1e1',
    moveSan: 'Re1',
  });
  assert.ok(factTypes(facts).includes('open_file'));
});

test('detects pin and skewer along rays', () => {
  const pinFacts = extractCoachFacts({
    fenBefore: '4k3/4r3/8/8/8/8/8/R5K1 w - - 0 1',
    moveUci: 'a1e1',
    moveSan: 'Re1',
  });
  assert.ok(factTypes(pinFacts).includes('pin'));

  const skewerFacts = extractCoachFacts({
    fenBefore: '4k3/8/8/4r3/8/8/8/R5K1 w - - 0 1',
    moveUci: 'a1e1',
    moveSan: 'Re1',
  });
  // From e1: e5 is rook (5), e8 is king (0) -> rook pinned to king
  assert.ok(factTypes(skewerFacts).includes('pin'));

  const realSkewerFacts = extractCoachFacts({
    fenBefore: '4r3/8/8/4k3/8/8/8/R5K1 w - - 0 1',
    moveUci: 'a1e1',
    moveSan: 'Re1+',
  });
  // From e1: e5 is king, e8 is rook behind it -> skewer
  assert.ok(factTypes(realSkewerFacts).includes('skewer'));
});

test('detects hanging_piece when moved piece is undefended and attacked', () => {
  const facts = extractCoachFacts({
    fenBefore: '6k1/8/8/4r3/8/8/8/1Q4K1 w - - 0 1',
    moveUci: 'b1e4',
    moveSan: 'Qe4',
  });
  assert.ok(factTypes(facts).includes('hanging_piece'));
});

test('detects development', () => {
  const facts = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
    moveUci: 'g1f3',
    moveSan: 'Nf3',
  });
  assert.ok(factTypes(facts).includes('development'));
});

test('detects missed_mate and allowed_mate from mate scores', () => {
  const missed = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moveUci: 'e2e4',
    mateBefore: 3,
    mateAfter: null,
  });
  assert.ok(factTypes(missed).includes('missed_mate'));

  const allowed = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moveUci: 'e2e4',
    mateBefore: null,
    mateAfter: -2,
  });
  assert.ok(factTypes(allowed).includes('allowed_mate'));
});

test('detects only_good_move only when secondLineGapWc >= 0.20', () => {
  const below = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moveUci: 'e2e4',
    secondLineGapWc: 0.19,
  });
  assert.ok(!factTypes(below).includes('only_good_move'));

  const at = extractCoachFacts({
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moveUci: 'e2e4',
    secondLineGapWc: 0.20,
  });
  assert.ok(factTypes(at).includes('only_good_move'));
});

test('every commentary statement maps strictly to stored facts and avoids immediate template repeats', () => {
  const facts = extractCoachFacts({
    fenBefore: 'r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1',
    moveUci: 'd5c7',
    moveSan: 'Nc7+',
  });
  const storedTypes = new Set(factTypes(facts));

  const first = buildCoachCommentary({
    ply: 10,
    moveSan: 'Nc7+',
    moveUci: 'd5c7',
    classification: 'best',
    facts,
  });
  assert.ok(first.item.factsUsed.length > 0);
  for (const used of first.item.factsUsed) {
    assert.ok(storedTypes.has(used), `Used fact "${used}" missing from stored facts`);
  }

  // Feed same fact & ply + 2 (same parity) with previous lastTemplateKey -> must not repeat key
  const second = buildCoachCommentary({
    ply: 12,
    moveSan: 'Nc7+',
    moveUci: 'd5c7',
    classification: 'best',
    facts,
    lastTemplateKey: first.lastTemplateKey,
  });
  assert.notEqual(second.lastTemplateKey, first.lastTemplateKey);
  assert.notEqual(second.item.text, first.item.text);

  // Blunder with better engine line produces high priority with populated line
  const blunderRes = buildCoachCommentary({
    ply: 15,
    moveSan: 'Qe4',
    moveUci: 'b1e4',
    classification: 'blunder',
    facts: [
      {
        type: 'hanging_piece',
        squares: ['e4', 'e5'],
        pieces: ['queen'],
        evidence: ['own queen on e4 is undefended and attacked from e5'],
      },
    ],
    bestMoveSan: 'Qd1',
    bestMoveUci: 'b1d1',
    engineLine: ['Qd1', 'Re2', 'Kf1'],
  });
  assert.equal(blunderRes.item.priority, 'high');
  assert.deepEqual(blunderRes.item.factsUsed, ['hanging_piece']);
  assert.ok(blunderRes.item.line.length > 0);
  assert.ok(blunderRes.item.text.includes('Qd1'));
});

test('buildCoachSummary handles incomplete accuracy cleanly and caps themes at 2', () => {
  const summary = buildCoachSummary({
    result: '1-0',
    opening: { eco: 'B20', name: 'Sicilian Defense' },
    counts: { blunders: 2, mistakes: 1, inaccuracies: 3 },
    accuracy: 'incomplete',
    biggestTurningPoint: {
      ply: 24,
      moveSan: 'Re8',
      side: 'black',
      swingWc: 0.42,
      bestMoveSan: 'Rd8',
    },
    improvementThemes: ['Theme A', 'Theme B', 'Theme C'],
  });

  assert.equal(summary.coachName, 'Sage');
  assert.equal(summary.accuracyLabel, 'incomplete');
  assert.ok(summary.body.includes('Accuracy: incomplete.'));
  assert.equal(summary.themes.length, 2);
  assert.deepEqual(summary.themes, ['Theme A', 'Theme B']);
  assert.ok(summary.turningPointText?.includes('Rd8'));

  const nullAccSummary = buildCoachSummary({
    counts: { blunders: 0, mistakes: 0, inaccuracies: 0 },
    accuracy: null,
  });
  assert.equal(nullAccSummary.accuracyLabel, 'incomplete');
});

test('coachVoice gracefully no-ops in Node/SSR and clamps speed to 0.75-1.5', () => {
  assert.equal(clampVoiceSpeed(0.2), 0.75);
  assert.equal(clampVoiceSpeed(1.2), 1.2);
  assert.equal(clampVoiceSpeed(3.0), 1.5);
  assert.equal(clampVoiceSpeed(NaN), 1.0);

  const voice = createCoachVoice({ muted: false, speed: 2.0 });
  assert.equal(voice.isSupported(), false);
  assert.equal(voice.getState().speed, 1.5);
  assert.equal(voice.getState().activated, false);
  // Must not speak before explicit user activation
  assert.equal(voice.speak('Hello'), false);
  voice.activate();
  assert.equal(voice.getState().activated, true);
  // Still gracefully returns false in Node (no Web Speech API)
  assert.equal(voice.speak('Hello'), false);
  voice.setMuted(true);
  assert.equal(voice.getState().muted, true);
});
