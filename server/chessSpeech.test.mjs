import assert from 'node:assert/strict';
import test from 'node:test';

const { sanToSpoken, toSpokenChessText } = await import('../src/utils/chessSpeech.ts');

test('sanToSpoken converts kingside and queenside castling', () => {
  assert.equal(sanToSpoken('O-O'), 'castles kingside');
  assert.equal(sanToSpoken('0-0'), 'castles kingside');
  assert.equal(sanToSpoken('O-O+'), 'castles kingside, check');
  assert.equal(sanToSpoken('0-0#'), 'castles kingside, checkmate');
  assert.equal(sanToSpoken('O-O-O'), 'castles queenside');
  assert.equal(sanToSpoken('0-0-0'), 'castles queenside');
  assert.equal(sanToSpoken('O-O-O+'), 'castles queenside, check');
  assert.equal(sanToSpoken('O-O-O#'), 'castles queenside, checkmate');
});

test('sanToSpoken converts piece moves, captures, checks, and checkmates', () => {
  assert.equal(sanToSpoken('Qxa7'), 'queen takes a7');
  assert.equal(sanToSpoken('Nxf7+'), 'knight takes f7, check');
  assert.equal(sanToSpoken('Rxe8#'), 'rook takes e8, checkmate');
  assert.equal(sanToSpoken('Rxh8#'), 'rook takes h8, checkmate');
  assert.equal(sanToSpoken('Rd8'), 'rook to d8');
  assert.equal(sanToSpoken('Bb5+'), 'bishop to b5, check');
  assert.equal(sanToSpoken('Kf2'), 'king to f2');
});

test('sanToSpoken converts disambiguated piece moves', () => {
  assert.equal(sanToSpoken('Nbxd7'), 'knight on b takes d7');
  assert.equal(sanToSpoken('Nbd2'), 'knight on b to d2');
  assert.equal(sanToSpoken('R1e2'), 'rook on rank 1 to e2');
  assert.equal(sanToSpoken('R1xe2+'), 'rook on rank 1 takes e2, check');
  assert.equal(sanToSpoken('Qh4xe1'), 'queen on h4 takes e1');
});

test('sanToSpoken converts pawn moves, captures, and promotions', () => {
  assert.equal(sanToSpoken('d6'), 'd6');
  assert.equal(sanToSpoken('exd5'), 'e takes d5');
  assert.equal(sanToSpoken('e8=Q+'), 'e8, promoting to a queen, check');
  assert.equal(sanToSpoken('exd8=N#'), 'e takes d8, promoting to a knight, checkmate');
  assert.equal(sanToSpoken('exd8=N+'), 'e takes d8, promoting to a knight, check');
  assert.equal(sanToSpoken('a8=R'), 'a8, promoting to a rook');
  assert.equal(sanToSpoken('bxc1=B'), 'b takes c1, promoting to a bishop');
});

test('sanToSpoken strips annotation suffixes cleanly', () => {
  assert.equal(sanToSpoken('Qxa7!'), 'queen takes a7');
  assert.equal(sanToSpoken('Qxa7?'), 'queen takes a7');
  assert.equal(sanToSpoken('Nxf7+!!'), 'knight takes f7, check');
  assert.equal(sanToSpoken('Rd8?!'), 'rook to d8');
  assert.equal(sanToSpoken('exd5??'), 'e takes d5');
  assert.equal(sanToSpoken('O-O-O#!!'), 'castles queenside, checkmate');
});

test('sanToSpoken handles empty and non-SAN inputs safely', () => {
  assert.equal(sanToSpoken(''), '');
  assert.equal(sanToSpoken('   '), '');
  assert.equal(sanToSpoken('hello'), 'hello');
});

test('toSpokenChessText replaces standalone SAN tokens in prose without mangling English words', () => {
  assert.equal(
    toSpokenChessText('Nice game — after Black played O-O, White answered Qxa7 and Rxf7+.'),
    'Nice game — after Black played castles kingside, White answered queen takes a7 and rook takes f7, check.',
  );

  assert.equal(
    toSpokenChessText('I think a move like Be careful, Go! No check, pin, game, or Mate should change.'),
    'I think a move like Be careful, Go! No check, pin, game, or Mate should change.',
  );

  assert.equal(
    toSpokenChessText('Look at Rxa8, Re8+, exd8=N#, and O-O-O# right after Nbd2.'),
    'Look at rook takes a8, rook to e8, check, e takes d8, promoting to a knight, checkmate, and castles queenside, checkmate right after knight on b to d2.',
  );

  assert.equal(
    toSpokenChessText('After 1. e4 e5 2. Nf3 Nc6, White castled 0-0 and missed Qxe7?!.'),
    'After 1. e4 e5 2. knight to f3 knight to c6, White castled castles kingside and missed queen takes e7.',
  );
});

test('toSpokenChessText does not alter uppercase codes or hyphenated non-SAN tokens', () => {
  assert.equal(toSpokenChessText('B2B SaaS, A1 steak sauce, F1 racing, and e2-e4.'), 'B2B SaaS, A1 steak sauce, F1 racing, and e2-e4.');
});
