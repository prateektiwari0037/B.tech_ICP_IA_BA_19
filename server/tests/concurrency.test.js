import { describe, expect, it } from 'vitest';
import {
  applyMove,
  processTimeoutForGame,
  resignGame,
} from '../src/services/game.service.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

describe('Per-Game Concurrency Protection', () => {
  it('accepts only the side to move when White and Black send simultaneous moves', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@c.com', passwordHash: 'x' });
    const black = await models.User.create({ username: 'b', email: 'b@c.com', passwordHash: 'x' });
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    });

    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    const [whiteRes, blackRes] = await Promise.allSettled([
      applyMove(game._id, white._id, 'e2e4', 1, undefined, deps),
      applyMove(game._id, black._id, 'e7e5', 1, undefined, deps),
    ]);

    expect(whiteRes.status).toBe('fulfilled');
    expect(whiteRes.value.accepted).toBe(true);
    expect(blackRes.status).toBe('rejected');
    expect(['NOT_YOUR_TURN', 'STALE_MOVE']).toContain(blackRes.reason.code);

    // When it is Black's turn (ply 2), White attempting to move is rejected with NOT_YOUR_TURN.
    await expect(
      applyMove(game._id, white._id, 'd2d4', 2, undefined, deps)
    ).rejects.toMatchObject({ code: 'NOT_YOUR_TURN' });
  });

  it('prevents duplicate moves and double clock increment from two tabs of the same player', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({ username: 'w', email: 'w@c.com', passwordHash: 'x' });
    const black = await models.User.create({ username: 'b', email: 'b@c.com', passwordHash: 'x' });
    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      timeControl: { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
      clocks: { wMs: 180_000, bMs: 180_000, lastMoveAt: t0 },
    });

    const deps = {
      now: new Date(t0.getTime() + 5_000),
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    const results = await Promise.allSettled([
      applyMove(game._id, white._id, 'e2e4', 1, undefined, deps),
      applyMove(game._id, white._id, 'e2e4', 1, undefined, deps),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe('NOT_YOUR_TURN');

    const saved = await models.Game.findById(game._id).lean();
    expect(saved.moves).toHaveLength(1);
    // 180_000 - 5_000 + 2_000 = 177_000 (increment applied exactly once)
    expect(saved.clocks.wMs).toBe(177_000);
  });

  it('serializes concurrent timeout + move + resign events and prevents duplicate game finalisation', async () => {
    const models = createInMemoryModels();
    const white = await models.User.create({
      username: 'w',
      email: 'w@c.com',
      passwordHash: 'x',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });
    const black = await models.User.create({
      username: 'b',
      email: 'b@c.com',
      passwordHash: 'x',
      ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
    });

    const t0 = new Date('2026-01-01T00:00:00.000Z');
    const game = await models.Game.create({
      white: white._id,
      black: black._id,
      status: 'ACTIVE',
      rated: true,
      timeControl: { baseMs: 60_000, incMs: 0, category: 'bullet' },
      clocks: { wMs: 1_000, bMs: 60_000, lastMoveAt: t0 },
    });

    const tExpired = new Date(t0.getTime() + 1_500);
    const deps = {
      now: tExpired,
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    const [timeoutRes, moveRes, resignRes] = await Promise.allSettled([
      processTimeoutForGame(game._id, deps),
      applyMove(game._id, white._id, 'e2e4', 1, undefined, deps),
      resignGame(game._id, black._id, deps),
    ]);

    expect(timeoutRes.status).toBe('fulfilled');
    expect(timeoutRes.value.endReason).toBe('TIMEOUT');
    expect(moveRes.status).toBe('rejected');
    expect(moveRes.reason.code).toBe('GAME_OVER');
    expect(resignRes.status).toBe('rejected');
    expect(resignRes.reason.code).toBe('GAME_OVER');

    const history = await models.RatingHistory.find({}).lean();
    // Ratings must be recorded exactly once (2 rows: White + Black)
    expect(history).toHaveLength(2);
  });
});
