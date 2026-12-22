import { Chess } from 'chess.js';
export function computeCapturedAndMaterial(fen: string) {
  const board = new Chess(fen).board();
  const counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of board) for (const piece of row) if (piece && piece.type !== 'k') counts[piece.color][piece.type]++;
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const capturedByWhite: (keyof typeof start)[] = [], capturedByBlack: (keyof typeof start)[] = [];
  let whiteAdvantage = 0;
  for (const type of ['q', 'r', 'b', 'n', 'p'] as const) {
    whiteAdvantage += (counts.w[type] - counts.b[type]) * values[type];
    for (let i = counts.b[type]; i < start[type]; i++) capturedByWhite.push(type);
    for (let i = counts.w[type]; i < start[type]; i++) capturedByBlack.push(type);
  }
  return { capturedByWhite, capturedByBlack, whiteAdvantage };
}
