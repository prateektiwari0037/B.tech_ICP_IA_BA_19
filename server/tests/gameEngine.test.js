import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  abortGame,
  acceptDraw,
  applyMove,
  joinPlayerGame,
  offerDraw,
  processAutoAbortForGame,
  resignGame,
} from '../src/services/game.service.js';
import { computeEloUpdate } from '../src/services/rating.service.js';
import { createInMemoryModels } from './helpers/inMemoryStore.js';

async function setupActiveGame(models, opts = {}) {
  const white = await models.User.create({
    username: 'riya',
    email: 'riya@test.com',
    passwordHash: 'h',
    ratings: { bullet: 1200, blitz: 1200, rapid: 1200 },
  });
  const black = await models.User.create({
    username: 'kabir',
    email: 'kabir@test.com',
    passwordHash: 'h',
    ratings: { bullet: 1260, blitz: 1260, rapid: 1260 },
  });
  const outsider = await models.User.create({
    username: 'outsider',
    email: 'outsider@test.com',
    passwordHash: 'h',
  });

  const game = await models.Game.create({
    white: white._id,
    black: black._id,
    status: opts.status ?? 'ACTIVE',
    rated: opts.rated ?? true,
    timeControl: opts.timeControl ?? { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
    clocks: opts.clocks ?? { wMs: 180_000, bMs: 180_000, lastMoveAt: null },
    initialFen: opts.initialFen,
    fen: opts.fen,
    turn: opts.turn ?? 'w',
    abortDeadlineAt: opts.abortDeadlineAt ?? null,
  });

  return { white, black, outsider, game };
}

describe('Central Game Engine, Move Validation, Game-End & Elo', () => {
  it('validates legal moves, rejects illegal, out-of-turn, stale, duplicate, invalid game/player, and ended games', async () => {
    const models = createInMemoryModels();
    const { white, black, outsider, game } = await setupActiveGame(models);
    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    // Invalid game ID
    await expect(
      applyMove('not-an-id', white._id, 'e2e4', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' });

    // Non-player
    await expect(
      applyMove(game._id, outsider._id, 'e2e4', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'NOT_A_PLAYER' });

    // Out-of-turn (Black tries ply 1)
    await expect(
      applyMove(game._id, black._id, 'e7e5', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'NOT_YOUR_TURN' });

    // Illegal move (rook jump)
    await expect(
      applyMove(game._id, white._id, 'a1a5', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'ILLEGAL_MOVE' });

    // Legal move 1: e2e4
    const t1 = new Date('2026-01-01T00:00:01.000Z');
    const res1 = await applyMove(game._id, white._id, 'e2e4', 1, undefined, {
      ...deps,
      now: t1,
    });
    expect(res1.accepted).toBe(true);
    expect(res1.moveEvent.san).toBe('e4');
    expect(res1.moveEvent.moveNo).toBe(1);
    expect(res1.moveEvent.turn).toBe('b');

    // Duplicate / stale moveNo (sending moveNo: 1 again)
    await expect(
      applyMove(game._id, black._id, 'e7e5', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'STALE_MOVE' });

    // Resign, then attempt move after termination -> GAME_OVER
    await resignGame(game._id, black._id, deps);
    await expect(
      applyMove(game._id, white._id, 'd2d4', 2, undefined, deps)
    ).rejects.toMatchObject({ code: 'GAME_OVER' });
  });

  it('handles pawn promotion (and PROMOTION_REQUIRED), castling, and en passant', async () => {
    const models = createInMemoryModels();
    // Position allowing White promotion on a7->a8, castling O-O, and Black en passant after e2->e4
    const customFen = '4k3/P7/8/8/3p4/8/4P3/R3K2R w KQ - 0 1';
    const { white, black, game } = await setupActiveGame(models, {
      initialFen: customFen,
      fen: customFen,
    });
    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    // Missing promotion piece -> PROMOTION_REQUIRED
    await expect(
      applyMove(game._id, white._id, 'a7a8', 1, undefined, deps)
    ).rejects.toMatchObject({ code: 'PROMOTION_REQUIRED' });

    // Promotion with queen
    const promo = await applyMove(game._id, white._id, 'a7a8', 1, 'q', deps);
    expect(promo.moveEvent.san).toBe('a8=Q+');

    // Black moves King out of check: e8f7
    await applyMove(game._id, black._id, 'e8f7', 2, undefined, deps);

    // White castles kingside: e1g1 (gives check on f-file -> O-O+)
    const castle = await applyMove(game._id, white._id, 'e1g1', 3, undefined, deps);
    expect(castle.moveEvent.san).toBe('O-O+');

    // Black plays random move f7g6, White plays e2e4, Black captures en passant d4e3
    await applyMove(game._id, black._id, 'f7g6', 4, undefined, deps);
    await applyMove(game._id, white._id, 'e2e4', 5, undefined, deps);
    const ep = await applyMove(game._id, black._id, 'd4e3', 6, undefined, deps);
    expect(ep.moveEvent.san).toBe('dxe3');
  });

  it('detects Checkmate, Stalemate, Threefold Repetition, Fifty-Move Rule, and Insufficient Material', async () => {
    const models = createInMemoryModels();
    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    // 1. Checkmate (Fool's Mate)
    const { white: w1, black: b1, game: gMate } = await setupActiveGame(models);
    await applyMove(gMate._id, w1._id, 'f2f3', 1, undefined, deps);
    await applyMove(gMate._id, b1._id, 'e7e5', 2, undefined, deps);
    await applyMove(gMate._id, w1._id, 'g2g4', 3, undefined, deps);
    const mateOut = await applyMove(gMate._id, b1._id, 'd8h4', 4, undefined, deps);
    expect(mateOut.gameOver.result).toBe('0-1');
    expect(mateOut.gameOver.endReason).toBe('CHECKMATE');

    // 2. Stalemate (White Qa6->c7 leaves Black King on a8 stalemated)
    const staleFen = 'k7/8/Q7/8/8/8/8/4K3 w - - 0 1';
    const { white: w2, game: gStale } = await setupActiveGame(models, {
      initialFen: staleFen,
      fen: staleFen,
    });
    const staleOut = await applyMove(gStale._id, w2._id, 'a6b6', 1, undefined, deps);
    expect(staleOut.gameOver.result).toBe('½-½');
    expect(staleOut.gameOver.endReason).toBe('STALEMATE');

    // 3. Threefold Repetition (requires replaying full move history!)
    const { white: w3, black: b3, game: gRep } = await setupActiveGame(models);
    const repSeq = [
      [w3._id, 'g1f3'],
      [b3._id, 'g8f6'],
      [w3._id, 'f3g1'],
      [b3._id, 'f6g8'],
      [w3._id, 'g1f3'],
      [b3._id, 'g8f6'],
      [w3._id, 'f3g1'],
      [b3._id, 'f6g8'],
    ];
    let repOut;
    for (let i = 0; i < repSeq.length; i++) {
      repOut = await applyMove(gRep._id, repSeq[i][0], repSeq[i][1], i + 1, undefined, deps);
    }
    expect(repOut.gameOver.result).toBe('½-½');
    expect(repOut.gameOver.endReason).toBe('REPETITION');

    // 4. Fifty-Move Rule (halfmove clock at 99 -> 100 on next non-pawn non-capture move)
    const fiftyFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 99 70';
    const { white: w4, game: gFifty } = await setupActiveGame(models, {
      initialFen: fiftyFen,
      fen: fiftyFen,
    });
    const fiftyOut = await applyMove(gFifty._id, w4._id, 'e2d2', 1, undefined, deps);
    expect(fiftyOut.gameOver.result).toBe('½-½');
    expect(fiftyOut.gameOver.endReason).toBe('FIFTY_MOVE');

    // 5. Insufficient Material (White captures last pawn -> K vs K)
    const insuffFen = '4k3/8/8/4p3/4K3/8/8/8 w - - 0 1';
    const { white: w5, game: gInsuff } = await setupActiveGame(models, {
      initialFen: insuffFen,
      fen: insuffFen,
    });
    const insuffOut = await applyMove(gInsuff._id, w5._id, 'e4e5', 1, undefined, deps);
    expect(insuffOut.gameOver.result).toBe('½-½');
    expect(insuffOut.gameOver.endReason).toBe('INSUFFICIENT');
  });

  it('handles Resign, Draw Agreement, Manual Abort (< 2 plies), and 20s Auto-Abort', async () => {
    const models = createInMemoryModels();
    const deps = {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    };

    // Draw agreement
    const { white: w1, black: b1, game: gDraw } = await setupActiveGame(models);
    await expect(acceptDraw(gDraw._id, b1._id, deps)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await offerDraw(gDraw._id, w1._id, deps);
    const drawOver = await acceptDraw(gDraw._id, b1._id, deps);
    expect(drawOver.result).toBe('½-½');
    expect(drawOver.endReason).toBe('AGREEMENT');

    // Manual abort allowed at ply 1, forbidden at ply >= 2
    const { white: w2, black: b2, game: gAbort } = await setupActiveGame(models);
    await applyMove(gAbort._id, w2._id, 'e2e4', 1, undefined, deps);
    const abortOk = await abortGame(gAbort._id, b2._id, deps);
    expect(abortOk.status).toBe('ABORTED');
    expect(abortOk.result).toBeNull();
    expect(abortOk.endReason).toBe('ABORT');

    const { white: w3, black: b3, game: gNoAbort } = await setupActiveGame(models);
    await applyMove(gNoAbort._id, w3._id, 'e2e4', 1, undefined, deps);
    await applyMove(gNoAbort._id, b3._id, 'e7e5', 2, undefined, deps);
    await expect(abortGame(gNoAbort._id, w3._id, deps)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    // 20-second automatic abort
    const tStart = new Date('2026-01-01T00:00:00.000Z');
    const { white: w4, black: b4, game: gWaiting } = await setupActiveGame(models, {
      status: 'WAITING',
    });
    await joinPlayerGame(gWaiting._id, w4._id, { now: tStart, GameModel: models.Game });
    await joinPlayerGame(gWaiting._id, b4._id, { now: tStart, GameModel: models.Game });
    const tooEarly = await processAutoAbortForGame(gWaiting._id, {
      now: new Date(tStart.getTime() + 10_000),
      GameModel: models.Game,
    });
    expect(tooEarly).toBeNull();

    const expiredAbort = await processAutoAbortForGame(gWaiting._id, {
      now: new Date(tStart.getTime() + 20_001),
      GameModel: models.Game,
    });
    expect(expiredAbort.status).toBe('ABORTED');
    expect(expiredAbort.endReason).toBe('ABORT');
  });

  it('computes Elo updates matching PS-02 Section 6 walkthrough (1200 vs 1260 -> +19 / -19)', async () => {
    const elo = computeEloUpdate({
      ratingW: 1200,
      ratingB: 1260,
      result: '1-0',
      k: 32,
    });
    expect(elo.ratingAfter.w).toBe(1219);
    expect(elo.ratingAfter.b).toBe(1241);
    expect(elo.ratingDelta).toEqual({ w: 19, b: -19 });

    const models = createInMemoryModels();
    const { white, black, game } = await setupActiveGame(models, { rated: true });
    const over = await resignGame(game._id, black._id, {
      GameModel: models.Game,
      UserModel: models.User,
      RatingHistoryModel: models.RatingHistory,
    });
    expect(over.ratingDelta).toEqual({ w: 19, b: -19 });
    expect(over.ratingChanges).toEqual({ white: 19, black: -19 });
    expect(over.newRatings).toEqual({ white: 1219, black: 1241 });
    expect(over.category).toBe('blitz');

    const floorElo = computeEloUpdate({ ratingW: 105, ratingB: 1800, result: '0-1', k: 32 });
    expect(floorElo.ratingAfter.w).toBeGreaterThanOrEqual(100);

    const updatedW = await models.User.findById(white._id).lean();
    const updatedB = await models.User.findById(black._id).lean();
    expect(updatedW.ratings.blitz).toBe(1219);
    expect(updatedB.ratings.blitz).toBe(1241);
    expect(updatedW.stats.blitz.wins).toBe(1);
    expect(updatedB.stats.blitz.losses).toBe(1);
  });
});
