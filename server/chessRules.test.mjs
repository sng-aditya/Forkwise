import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';

test('castling moves the king and rook', () => {
  const game = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(game.move('O-O').san, 'O-O');
  assert.equal(game.get('g1')?.type, 'k');
  assert.equal(game.get('f1')?.type, 'r');
});

test('en passant removes the captured pawn', () => {
  const game = new Chess();
  for (const move of ['e4', 'a6', 'e5', 'd5']) game.move(move);
  assert.equal(game.move({ from: 'e5', to: 'd6' }).isEnPassant(), true);
  assert.equal(game.get('d5'), undefined);
});

test('promotion supports underpromotion', () => {
  const game = new Chess('8/P6k/8/8/8/8/8/7K w - - 0 1');
  game.move({ from: 'a7', to: 'a8', promotion: 'n' });
  assert.equal(game.get('a8')?.type, 'n');
});

test('check, checkmate, stalemate and repetition are detected', () => {
  const mate = new Chess();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) mate.move(move);
  assert.equal(mate.inCheck(), true);
  assert.equal(mate.isCheckmate(), true);
  const stalemate = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stalemate.isStalemate(), true);
  assert.equal(stalemate.isDraw(), true);
  const repeat = new Chess();
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) repeat.move(move);
  assert.equal(repeat.isThreefoldRepetition(), true);
});
