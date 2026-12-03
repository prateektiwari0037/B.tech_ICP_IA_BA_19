import { env } from '../config/env.js';

/**
 * Clock start behavior isolated in a dedicated configurable helper:
 * - 'AFTER_WHITE_FIRST_MOVE' (PS-02 default): White's clock does not tick prior to
 *   ply 1 (instead the 20s abort window applies). After White plays ply 1, `lastMoveAt`
 *   is initialized so Black's clock begins ticking, and normal deductions/increments
 *   apply to all subsequent moves.
 * - 'ON_GAME_ACTIVE': Both clocks start immediately when the game becomes ACTIVE.
 */
export function isClockRunningForCurrentTurn(game) {
  if (!game || game.status !== 'ACTIVE') return false;
  if (!game.timeControl || Number(game.timeControl.baseMs) <= 0) return false;
  return Boolean(game.clocks?.lastMoveAt);
}

/**
 * Determine initial `lastMoveAt` when a game transitions to ACTIVE.
 */
export function getInitialClockLastMoveAt(now = new Date(), clockStartMode = env.clockStartMode) {
  if (clockStartMode === 'ON_GAME_ACTIVE') {
    return now;
  }
  return null;
}

/**
 * Pure calculation of remaining time for both sides at `now`.
 * Does NOT mutate the game document.
 */
export function calculateRemainingTime(
  game,
  now = new Date(),
  clockStartMode = env.clockStartMode
) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const wMs = Number(game?.clocks?.wMs ?? game?.timeControl?.baseMs ?? 0);
  const bMs = Number(game?.clocks?.bMs ?? game?.timeControl?.baseMs ?? 0);

  if (!isClockRunningForCurrentTurn(game, clockStartMode)) {
    return {
      wMs: Math.max(0, wMs),
      bMs: Math.max(0, bMs),
      elapsedMs: 0,
      timedOutSide: null,
    };
  }

  const lastMoveAtMs = new Date(game.clocks.lastMoveAt).getTime();
  const elapsedMs = Math.max(0, nowMs - lastMoveAtMs);

  if (game.turn === 'w') {
    const remainingW = wMs - elapsedMs;
    return {
      wMs: Math.max(0, remainingW),
      bMs: Math.max(0, bMs),
      elapsedMs,
      timedOutSide: remainingW <= 0 ? 'w' : null,
    };
  }

  const remainingB = bMs - elapsedMs;
  return {
    wMs: Math.max(0, wMs),
    bMs: Math.max(0, remainingB),
    elapsedMs,
    timedOutSide: remainingB <= 0 ? 'b' : null,
  };
}

/**
 * Check if the side to move has expired at `now`.
 */
export function checkTimeout(game, now = new Date(), clockStartMode = env.clockStartMode) {
  const snapshot = calculateRemainingTime(game, now, clockStartMode);
  return {
    timedOut: snapshot.timedOutSide !== null,
    timedOutSide: snapshot.timedOutSide,
    wMs: snapshot.wMs,
    bMs: snapshot.bMs,
    elapsedMs: snapshot.elapsedMs,
  };
}

/**
 * Compute updated clocks when `moverColor` plays a move at `now`.
 * Checks timeout BEFORE applying increment so an expired player never gets saved
 * by increment.
 */
export function applyClockIncrement(
  game,
  moverColor,
  now = new Date(),
  clockStartMode = env.clockStartMode
) {
  const incMs = Number(game?.timeControl?.incMs ?? 0);
  const running = isClockRunningForCurrentTurn(game, clockStartMode);
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();

  const currentW = Number(game?.clocks?.wMs ?? game?.timeControl?.baseMs ?? 0);
  const currentB = Number(game?.clocks?.bMs ?? game?.timeControl?.baseMs ?? 0);

  if (!running) {
    // First move under AFTER_WHITE_FIRST_MOVE: clock was not ticking yet,
    // so deduct 0 elapsed and start `lastMoveAt` for the opponent's turn.
    return {
      timedOut: false,
      wMs: currentW,
      bMs: currentB,
      moverTimeLeftMs: moverColor === 'w' ? currentW : currentB,
      lastMoveAt: nowDate,
    };
  }

  const lastMoveAtMs = new Date(game.clocks.lastMoveAt).getTime();
  const elapsedMs = Math.max(0, nowMs - lastMoveAtMs);
  const rawRemaining = (moverColor === 'w' ? currentW : currentB) - elapsedMs;

  if (rawRemaining <= 0) {
    return {
      timedOut: true,
      wMs: moverColor === 'w' ? 0 : currentW,
      bMs: moverColor === 'b' ? 0 : currentB,
      moverTimeLeftMs: 0,
      lastMoveAt: nowDate,
    };
  }

  const updatedMoverMs = rawRemaining + incMs;
  return {
    timedOut: false,
    wMs: moverColor === 'w' ? updatedMoverMs : currentW,
    bMs: moverColor === 'b' ? updatedMoverMs : currentB,
    moverTimeLeftMs: updatedMoverMs,
    lastMoveAt: nowDate,
  };
}

/**
 * Produce the authoritative `{ w, b }` clock snapshot for socket payloads.
 */
export function getClockSnapshot(game, now = new Date(), clockStartMode = env.clockStartMode) {
  const { wMs, bMs } = calculateRemainingTime(game, now, clockStartMode);
  return {
    w: wMs,
    b: bMs,
  };
}
