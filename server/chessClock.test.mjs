import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createChessClock,
  startChessClock,
  settleChessClock,
  completeChessClockMove,
  pauseChessClock,
  resumeChessClock,
  reconcileChessClock,
  getFlaggedSide,
  getRemainingTimes,
  monotonicNow,
} from '../src/utils/chessClock.mjs';
import {
  estimateServerOffsetMs,
  reconcileOnlineClocks,
  isStaleGameSnapshot,
  mergeGameSnapshot,
} from '../src/services/onlineGames.ts';

function makeOnlineGame(overrides = {}) {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    number: 1,
    status: 'active',
    seat: 'w',
    players: { w: 'Alice', b: 'Bob' },
    moves: ['e4'],
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    turn: 'b',
    initialSeconds: 180,
    incrementSeconds: 2,
    clocks: { w: 179_000, b: 180_000 },
    runningSince: 100_000,
    serverNow: 100_000,
    result: '*',
    reason: null,
    drawOffer: null,
    rematchRequests: [],
    ...overrides,
  };
}

test('monotonicNow returns a finite non-negative number', () => {
  const t = monotonicNow();
  assert.equal(typeof t, 'number');
  assert.equal(Number.isFinite(t), true);
  assert.ok(t >= 0);
});

test('elapsed time across simulated sleep/throttle does not lose seconds', () => {
  let clock = createChessClock(300);
  clock = startChessClock(clock, 'w', 1000);
  // Simulate a 42.5s background tab throttle or device sleep
  clock = settleChessClock(clock, 43_500);
  assert.equal(clock.w, 257.5);
  assert.equal(clock.b, 300);
  assert.equal(clock.side, 'w');
  assert.equal(clock.at, 43_500);
});

test('backward timestamp delta is clamped safely and never adds time', () => {
  let clock = createChessClock(60);
  clock = startChessClock(clock, 'w', 5000);
  clock = settleChessClock(clock, 4000);
  assert.equal(clock.w, 60);
  assert.equal(clock.b, 60);
});

test('increment is applied strictly once per legal move', () => {
  let clock = createChessClock(60);
  clock = startChessClock(clock, 'w', 0);
  clock = completeChessClockMove(clock, 'w', 2, 5000, 'ply-1');
  assert.equal(clock.w, 57); // 60 - 5 + 2
  assert.equal(clock.b, 60);
  assert.equal(clock.side, 'b');

  // Re-invoking with same moveKey must NOT grant a second increment
  const duplicate = completeChessClockMove(clock, 'w', 2, 5000, 'ply-1');
  assert.equal(duplicate.w, 57);
  assert.equal(duplicate.side, 'b');

  // Black plays after 3.5s
  clock = completeChessClockMove(clock, 'b', 2, 8500, 'ply-2');
  assert.equal(clock.b, 58.5); // 60 - 3.5 + 2
  assert.equal(clock.side, 'w');
});

test('timeout detection stops the clock and does not grant increment after flag', () => {
  let clock = createChessClock(10);
  clock = startChessClock(clock, 'w', 0);
  clock = settleChessClock(clock, 12_500);
  assert.equal(clock.w, 0);
  assert.equal(clock.side, null);
  assert.equal(clock.at, null);
  assert.equal(getFlaggedSide(clock), 'w');

  // Attempting to complete move after flagging does not add increment
  const afterFlag = completeChessClockMove(clock, 'w', 5, 13_000, 'late');
  assert.equal(afterFlag.w, 0);
  assert.equal(afterFlag.side, null);

  // Settling again is idempotent
  const settledAgain = settleChessClock(afterFlag, 20_000);
  assert.equal(settledAgain.w, 0);
  assert.equal(settledAgain.side, null);
});

test('pause and resume preserve exact remaining time without counting paused duration', () => {
  let clock = createChessClock(120);
  clock = startChessClock(clock, 'w', 1000);
  clock = pauseChessClock(clock, 6000); // 5s elapsed
  assert.equal(clock.w, 115);
  assert.equal(clock.side, null);
  assert.equal(clock.at, null);

  // 30s passes while paused
  clock = resumeChessClock(clock, 'w', 36_000);
  assert.equal(clock.w, 115);
  clock = settleChessClock(clock, 41_000); // 5s elapsed after resume
  assert.equal(clock.w, 110);
});

test('reconcileChessClock reports elapsed seconds and flagged side cleanly on resume', () => {
  let clock = createChessClock(20);
  clock = startChessClock(clock, 'b', 1000);
  const res = reconcileChessClock(clock, 26_000);
  assert.equal(res.elapsedSeconds, 25);
  assert.equal(res.flaggedSide, 'b');
  assert.equal(res.clock.b, 0);
  assert.equal(res.clock.side, null);
});

test('getRemainingTimes returns a pure snapshot without mutating input clock', () => {
  const clock = startChessClock(createChessClock(30), 'w', 1000);
  const snap = getRemainingTimes(clock, 11_000);
  assert.equal(snap.w, 20);
  assert.equal(snap.b, 30);
  assert.equal(snap.flaggedSide, null);
  assert.equal(clock.w, 30); // original object untouched
});

test('estimateServerOffsetMs and reconcileOnlineClocks adjust for RTT/2 latency', () => {
  // Server is 500ms ahead of client wall clock; request took 120ms round trip (RTT/2 = 60ms)
  const sentAt = 100_000;
  const receivedAt = 100_120;
  const serverNow = 100_560; // midpoint (100_060) + 500ms skew
  const offset = estimateServerOffsetMs({ serverNow, sentAt, receivedAt });
  assert.equal(offset, 500);

  const game = makeOnlineGame({
    turn: 'b',
    clocks: { w: 179_000, b: 180_000 },
    runningSince: 100_000,
    serverNow,
  });

  // At clientNow = 101_000, estimated server time is 101_500 -> 1500ms elapsed for Black
  const reconciled = reconcileOnlineClocks(game, 101_000, offset);
  assert.equal(reconciled.estimatedServerNow, 101_500);
  assert.equal(reconciled.elapsedMs, 1500);
  assert.equal(reconciled.w, 179_000);
  assert.equal(reconciled.b, 178_500);
  assert.equal(reconciled.runningSide, 'b');
});

test('isStaleGameSnapshot and mergeGameSnapshot reject older payloads', () => {
  const current = makeOnlineGame({ number: 2, moves: ['e4', 'e5', 'Nf3'], status: 'active', serverNow: 200_000, updatedAt: 200_000, version: 5 });

  // Lower rematch number
  assert.equal(isStaleGameSnapshot(current, makeOnlineGame({ number: 1, moves: ['e4', 'e5', 'Nf3', 'Nc6'], serverNow: 210_000 })), true);

  // Lower version/seq on same game
  assert.equal(isStaleGameSnapshot(current, makeOnlineGame({ number: 2, version: 4, moves: ['e4', 'e5', 'Nf3', 'Nc6'] })), true);

  // Fewer moves
  assert.equal(isStaleGameSnapshot(current, makeOnlineGame({ number: 2, version: undefined, moves: ['e4', 'e5'], serverNow: 205_000 })), true);

  // Status regression (finished -> active)
  const finished = makeOnlineGame({ number: 2, moves: ['e4', 'e5', 'Nf3'], status: 'finished', result: '1-0', serverNow: 210_000 });
  assert.equal(isStaleGameSnapshot(finished, makeOnlineGame({ number: 2, moves: ['e4', 'e5', 'Nf3'], status: 'active', serverNow: 215_000 })), true);

  // Older updatedAt
  assert.equal(isStaleGameSnapshot(current, makeOnlineGame({ number: 2, version: undefined, moves: ['e4', 'e5', 'Nf3'], updatedAt: 199_000, serverNow: 201_000 })), true);

  // Older serverNow
  assert.equal(isStaleGameSnapshot(current, makeOnlineGame({ number: 2, version: undefined, updatedAt: undefined, moves: ['e4', 'e5', 'Nf3'], serverNow: 199_500 })), true);

  // Reject returns current snapshot
  const older = makeOnlineGame({ number: 2, moves: ['e4'], serverNow: 150_000 });
  const rejected = mergeGameSnapshot(current, older);
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.stale, true);
  assert.equal(rejected.game, current);

  // Newer payload accepted
  const newer = makeOnlineGame({ number: 2, version: 6, moves: ['e4', 'e5', 'Nf3', 'Nc6'], serverNow: 202_000 });
  const accepted = mergeGameSnapshot(current, newer);
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.stale, false);
  assert.equal(accepted.game, newer);
});
