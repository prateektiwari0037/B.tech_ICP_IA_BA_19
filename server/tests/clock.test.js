import { describe, expect, it } from 'vitest';
import {
  applyClockIncrement,
  calculateRemainingTime,
  checkTimeout,
  getClockSnapshot,
  getInitialClockLastMoveAt,
} from '../src/services/clock.service.js';
import { applyMove, processTimeoutForGame } from '../src/services/game.service.js';
import { hasSufficientMatingMaterial } from '../src/utils/chessHelpers.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

describe('Server-Authoritative Chess Clocks', () => {
  it('supports configurable clock start modes (AFTER_WHITE_FIRST_MOVE vs ON_GAME_ACTIVE)', () => {
    const t0 = new Date('2026-01-01T00:00:00.000Z');
    expect(getInitialClockLastMoveAt(t0, 'AFTER_WHITE_FIRST_MOVE')).toBeNull();
    expect(getInitialClockLastMoveAt(t0, 'ON_GAME_ACTIVE')).toEqual(t0);
  });

  it('computes initial clock, normal elapsed deduction, and 3+2 increment accurately', () => {
    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = {
      status: 'ACTIVE',
      turn: 'w',
      moves: [{ san: 'e4' }, { san: 'e5' }],
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      clocks: { wMs: 180_000, bMs: 180_000, lastMoveAt: t0 },
    };

    // White takes 10 seconds -> 180s - 10s + 2s = 172s
    const t1 = new Date(t0.getTime() + 10_000);
    const snapshot = getClockSnapshot(game, t1);
    expect(snapshot).toEqual({ w: 170_000, b: 180_000 });

    const incResult = applyClockIncrement(game, 'w', t1);
    expect(incResult.timedOut).toBe(false);
    expect(incResult.wMs).toBe(172_000);
    expect(incResult.bMs).toBe(180_000);
    expect(incResult.moverTimeLeftMs).toBe(172_000);
    expect(incResult.lastMoveAt).toEqual(t1);
  });

  it('handles low-time clock calculation and detects timeout without applying increment', () => {
    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = {
      status: 'ACTIVE',
      turn: 'b',
      moves: [{ san: 'e4' }],
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      clocks: { wMs: 180_000, bMs: 4_500, lastMoveAt: t0 },
    };

    // At +4.0s, Black has 500ms left (low-time)
    const tLow = new Date(t0.getTime() + 4_000);
    const remaining = calculateRemainingTime(game, tLow);
    expect(remaining.bMs).toBe(500);
    expect(remaining.timedOutSide).toBeNull();

    // At +4.5s (exact 0ms remaining), Black timed out and receives NO +2s increment
    const tExpired = new Date(t0.getTime() + 4_500);
    const timeoutCheck = checkTimeout(game, tExpired);
    expect(timeoutCheck.timedOut).toBe(true);
    expect(timeoutCheck.timedOutSide).toBe('b');

    const incCheck = applyClockIncrement(game, 'b', tExpired);
    expect(incCheck.timedOut).toBe(true);
    expect(incCheck.bMs).toBe(0);
    expect(incCheck.moverTimeLeftMs).toBe(0);
  });

  it('triggers timeout on the server even when the player disconnects and sends no move', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@t.com', passwordHash: 'x' });
    const black = await models.User.create({ username: 'b', email: 'b@t.com', passwordHash: 'x' });

    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      rated: true,
      timeControl: { baseMs: 60_000, incMs: 0, category: 'bullet' },
      clocks: { wMs: 60_000, bMs: 2_000, lastMoveAt: t0 },
      turn: 'b',
      moves: [{ san: 'e4', uci: 'e2e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', by: 'w', timeLeftMs: 60_000, at: t0 }],
      disconnectedAt: { w: null, b: new Date(t0.getTime() + 500) },
    });

    const tExpired = new Date(t0.getTime() + 2_500);
    const gameOver = await processTimeoutForGame(game._id, {
      now: tExpired,
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    });

    expect(gameOver).not.toBeNull();
    expect(gameOver.result).toBe('1-0');
    expect(gameOver.endReason).toBe('TIMEOUT');
    expect(gameOver.status).toBe('FINISHED');
  });

  it('rejects a late move with TIMEOUT and never adds increment after expiration', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@t.com', passwordHash: 'x' });
    const black = await models.User.create({ username: 'b', email: 'b@t.com', passwordHash: 'x' });

    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      rated: false,
      timeControl: { baseMs: 60_000, incMs: 2_000, category: 'bullet' },
      clocks: { wMs: 1_000, bMs: 60_000, lastMoveAt: t0 },
      turn: 'w',
    });

    const outcome = await applyMove(game._id, white._id, 'e2e4', 1, undefined, {
      now: new Date(t0.getTime() + 1_200),
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    });

    expect(outcome.accepted).toBe(false);
    expect(outcome.timedOut).toBe(true);
    expect(outcome.error.code).toBe('TIMEOUT');
    expect(outcome.gameOver.result).toBe('0-1');
    expect(outcome.gameOver.endReason).toBe('TIMEOUT');
    expect(outcome.gameOver.clocks.w).toBe(0);
  });

  it('awards a DRAW instead of a win on timeout when opponent has insufficient mating material', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@t.com', passwordHash: 'x' });
    const black = await models.User.create({ username: 'b', email: 'b@t.com', passwordHash: 'x' });

    // White has a lone King; Black has a Queen & King, but Black times out.
    const fenLoneWhiteKing = '4k3/8/8/8/8/8/4q3/4K3 b - - 0 1';
    expect(hasSufficientMatingMaterial(fenLoneWhiteKing, 'w')).toBe(false);
    expect(hasSufficientMatingMaterial(fenLoneWhiteKing, 'b')).toBe(true);

    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      rated: false,
      fen: fenLoneWhiteKing,
      turn: 'b',
      timeControl: { baseMs: 60_000, incMs: 0, category: 'bullet' },
      clocks: { wMs: 10_000, bMs: 500, lastMoveAt: t0 },
    });

    const gameOver = await processTimeoutForGame(game._id, {
      now: new Date(t0.getTime() + 1_000),
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    });

    expect(gameOver.result).toBe('½-½');
    expect(gameOver.endReason).toBe('TIMEOUT');
  });
});
