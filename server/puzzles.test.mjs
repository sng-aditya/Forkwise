import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { MASTER_CLASSIC_PUZZLES } from '../src/data/masterPuzzles.ts';
import { PUZZLE_BANK } from '../src/data/puzzlesBank.ts';

test('all MASTER_CLASSIC_PUZZLES have legal best moves matching bestMoveSan', () => {
  assert.ok(MASTER_CLASSIC_PUZZLES.length > 0);
  for (const puzzle of MASTER_CLASSIC_PUZZLES) {
    const chess = new Chess(puzzle.fenBefore);
    assert.equal(chess.turn(), puzzle.playerColor, `${puzzle.id} turn mismatch`);
    const move = chess.move({
      from: puzzle.bestMoveUci.slice(0, 2),
      to: puzzle.bestMoveUci.slice(2, 4),
      promotion: puzzle.bestMoveUci[4],
    });
    assert.ok(move, `${puzzle.id} move ${puzzle.bestMoveUci} must be legal`);
    assert.equal(
      move.san,
      puzzle.bestMoveSan,
      `${puzzle.id} expected SAN ${puzzle.bestMoveSan}, got ${move.san}`
    );
  }
});

test('all PUZZLE_BANK entries have legal solution lines and valid mate categories', () => {
  assert.ok(PUZZLE_BANK.length > 0);
  for (const puzzle of PUZZLE_BANK) {
    const chess = new Chess(puzzle.fen);
    assert.ok(puzzle.solutionUci.length > 0, `${puzzle.id} must have a solution`);
    for (const uci of puzzle.solutionUci) {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      });
      assert.ok(move, `${puzzle.id} move ${uci} must be legal in ${chess.fen()}`);
    }
    if (puzzle.category === 'mate1') {
      assert.equal(puzzle.solutionUci.length, 1, `${puzzle.id} mate1 should be 1 ply`);
      assert.equal(chess.isCheckmate(), true, `${puzzle.id} mate1 must end in checkmate`);
    }
    if (puzzle.category === 'mate2') {
      assert.equal(puzzle.solutionUci.length, 3, `${puzzle.id} mate2 should be 3 plies`);
      assert.equal(chess.isCheckmate(), true, `${puzzle.id} mate2 must end in checkmate`);
    }
  }
});
