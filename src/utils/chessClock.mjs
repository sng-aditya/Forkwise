/**
 * Monotonic chess clock helpers.
 *
 * Clock remaining values (`w`, `b`) are in seconds.
 * Timestamp anchors (`at`) are in milliseconds from the same monotonic source
 * (defaulting to `performance.now()` when available, falling back to `Date.now()`).
 */

/**
 * Returns a monotonic timestamp in milliseconds when supported by the runtime.
 * @returns {number}
 */
export function monotonicNow() {
  if (typeof globalThis !== 'undefined' && globalThis.performance && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

/**
 * @typedef {'w' | 'b'} ClockSide
 * @typedef {{ w: number, b: number, side: ClockSide | null, at: number | null, lastMoveKey?: string | number | null }} ChessClockState
 */

/**
 * Creates a fresh paused chess clock with equal starting seconds.
 * @param {number} seconds
 * @returns {ChessClockState}
 */
export function createChessClock(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return { w: safe, b: safe, side: null, at: null, lastMoveKey: null };
}

/**
 * Returns which side has reached zero, if any.
 * @param {ChessClockState} clock
 * @returns {ClockSide | null}
 */
export function getFlaggedSide(clock) {
  if (clock.w <= 0) return 'w';
  if (clock.b <= 0) return 'b';
  return null;
}

/**
 * Settles elapsed time against the monotonic anchor without losing time across
 * background tab throttling, sleep, or timer drift.
 * @param {ChessClockState} clock
 * @param {number} [now]
 * @returns {ChessClockState}
 */
export function settleChessClock(clock, now = monotonicNow()) {
  if (!clock.side || clock.at === null) return clock;
  const elapsed = Math.max(0, now - clock.at) / 1000;
  const remaining = Math.max(0, clock[clock.side] - elapsed);
  if (remaining <= 0) {
    return { ...clock, [clock.side]: 0, side: null, at: null };
  }
  return { ...clock, [clock.side]: remaining, at: now };
}

/**
 * Starts (or switches) the active running side anchored at `now`.
 * @param {ChessClockState} clock
 * @param {ClockSide} side
 * @param {number} [now]
 * @returns {ChessClockState}
 */
export function startChessClock(clock, side, now = monotonicNow()) {
  const settled = settleChessClock(clock, now);
  if (getFlaggedSide(settled)) return { ...settled, side: null, at: null };
  return { ...settled, side, at: now };
}

/**
 * Completes a legal move, applying `increment` strictly once per move and
 * switching the active clock to the opponent.
 *
 * Passing a unique `moveKey` (e.g. ply number or move id) guarantees
 * idempotency if completion is accidentally invoked twice for the same move.
 * @param {ChessClockState} clock
 * @param {ClockSide} mover
 * @param {number} [increment]
 * @param {number} [now]
 * @param {string | number | null} [moveKey]
 * @returns {ChessClockState}
 */
export function completeChessClockMove(clock, mover, increment = 0, now = monotonicNow(), moveKey = null) {
  const settled = settleChessClock(clock, now);
  if (moveKey !== null && settled.lastMoveKey === moveKey) {
    return settled;
  }
  if (settled[mover] <= 0) {
    return { ...settled, [mover]: 0, side: null, at: null };
  }
  const safeIncrement = Number.isFinite(increment) ? Math.max(0, increment) : 0;
  return {
    ...settled,
    [mover]: settled[mover] + safeIncrement,
    side: mover === 'w' ? 'b' : 'w',
    at: now,
    lastMoveKey: moveKey,
  };
}

/**
 * Pauses the clock after settling elapsed time up to `now`.
 * @param {ChessClockState} clock
 * @param {number} [now]
 * @returns {ChessClockState}
 */
export function pauseChessClock(clock, now = monotonicNow()) {
  return { ...settleChessClock(clock, now), side: null, at: null };
}

/**
 * Resumes counting for `side` anchored at `now` without deducting paused time.
 * @param {ChessClockState} clock
 * @param {ClockSide} side
 * @param {number} [now]
 * @returns {ChessClockState}
 */
export function resumeChessClock(clock, side, now = monotonicNow()) {
  if (getFlaggedSide(clock)) return { ...clock, side: null, at: null };
  return { ...clock, side, at: now };
}

/**
 * Reconciles the clock on visibility change, focus, or wake from sleep.
 * @param {ChessClockState} clock
 * @param {number} [now]
 * @returns {{ clock: ChessClockState, flaggedSide: ClockSide | null, elapsedSeconds: number }}
 */
export function reconcileChessClock(clock, now = monotonicNow()) {
  const elapsedSeconds = clock.side && clock.at !== null ? Math.max(0, now - clock.at) / 1000 : 0;
  const next = settleChessClock(clock, now);
  return { clock: next, flaggedSide: getFlaggedSide(next), elapsedSeconds };
}

/**
 * Computes remaining times without mutating the provided clock object.
 * @param {ChessClockState} clock
 * @param {number} [now]
 * @returns {{ w: number, b: number, side: ClockSide | null, flaggedSide: ClockSide | null }}
 */
export function getRemainingTimes(clock, now = monotonicNow()) {
  const settled = settleChessClock(clock, now);
  return {
    w: settled.w,
    b: settled.b,
    side: settled.side,
    flaggedSide: getFlaggedSide(settled),
  };
}
