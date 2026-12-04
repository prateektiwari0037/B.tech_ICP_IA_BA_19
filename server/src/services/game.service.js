import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  END_REASONS,
  GAME_RESULTS,
  GAME_STATUSES,
  Game,
} from '../models/Game.js';
import {
  detectBoardEndCondition,
  getOpponentColor,
  getPlayerColor,
  hasSufficientMatingMaterial,
  reconstructChessGame,
  validateAndApplyMove,
} from '../utils/chessHelpers.js';
import { ERROR_CODES, GameError } from '../utils/socketErrors.js';
import {
  applyClockIncrement,
  checkTimeout,
  getInitialClockLastMoveAt,
} from './clock.service.js';
import { withGameLock } from './gameLock.service.js';
import { finalizeGameWithRatings } from './rating.service.js';

function assertValidGameId(gameId) {
  if (!gameId || !mongoose.isValidObjectId(String(gameId))) {
    throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
  }
}

export function resolveTimeoutResult(fen, timedOutColor) {
  const opponentColor = getOpponentColor(timedOutColor);
  if (!hasSufficientMatingMaterial(fen, opponentColor)) {
    return GAME_RESULTS.DRAW;
  }
  return opponentColor === 'w' ? GAME_RESULTS.WHITE_WIN : GAME_RESULTS.BLACK_WIN;
}

function formatGameOverPayload(game, serverTs = new Date()) {
  const winner =
    game.result === GAME_RESULTS.WHITE_WIN
      ? 'white'
      : game.result === GAME_RESULTS.BLACK_WIN
        ? 'black'
        : game.result === GAME_RESULTS.DRAW
          ? 'draw'
          : null;

  const hasRatings =
    Boolean(game.rated) &&
    game.ratingBefore?.w !== null &&
    game.ratingBefore?.w !== undefined &&
    game.ratingDelta?.w !== null &&
    game.ratingDelta?.w !== undefined;

  const newRatings = hasRatings
    ? {
        white: Number(game.ratingBefore.w) + Number(game.ratingDelta.w),
        black: Number(game.ratingBefore.b) + Number(game.ratingDelta.b),
      }
    : null;

  return {
    gameId: String(game._id),
    result: game.result ?? null,
    endReason: game.endReason ?? null,
    reason: game.endReason ?? null,
    winner,
    score: game.result ?? null,
    status: game.status,
    category: game.timeControl?.category || 'blitz',
    ratingBefore: hasRatings
      ? { white: game.ratingBefore.w, black: game.ratingBefore.b }
      : null,
    ratingAfter: newRatings,
    newRatings,
    ratingDelta: game.ratingDelta ?? null,
    ratingChanges:
      game.ratingDelta && game.ratingDelta.w !== null && game.ratingDelta.w !== undefined
        ? { white: game.ratingDelta.w, black: game.ratingDelta.b }
        : null,
    clocks: {
      w: game.clocks?.wMs ?? 0,
      b: game.clocks?.bMs ?? 0,
      whiteMs: game.clocks?.wMs ?? 0,
      blackMs: game.clocks?.bMs ?? 0,
    },
    serverTs: serverTs.toISOString(),
  };
}

/**
 * Central game mutation function (PS-02 Hint 1: "One function owns the truth").
 *
 * Move number convention:
 * - `moveNo` is a 1-based ply counter (`expectedMoveNo = game.moves.length + 1`).
 *   Ply 1 = White's 1st move, Ply 2 = Black's 1st move, etc.
 *
 * Every human move (and AI move via backend integration) passes through this function
 * under a per-game mutex (`withGameLock`) and an atomic MongoDB update conditioned
 * on `status: 'ACTIVE'` and the expected previous ply count.
 */
export async function applyMove(
  gameId,
  userId,
  uci,
  moveNo,
  promotion = undefined,
  {
    now = new Date(),
    isAiMove = false,
    GameModel = Game,
    UserModel,
    RatingHistoryModel,
    finalizeFn = finalizeGameWithRatings,
  } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);

    // STEP 1 & 2: Load game from MongoDB and verify existence.
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }

    // STEP 3: Verify game is ACTIVE.
    if (game.status !== GAME_STATUSES.ACTIVE) {
      if (game.status === GAME_STATUSES.WAITING) {
        throw new GameError(
          ERROR_CODES.FORBIDDEN,
          'Game is waiting for both players to join.'
        );
      }
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    // STEP 4: Verify authenticated player (or authorized AI seat) belongs to the game.
    let playerColor = null;
    if (isAiMove) {
      const activeSeat = game.turn === 'w' ? game.white : game.black;
      if (activeSeat === 'AI') {
        playerColor = game.turn;
      }
    } else {
      playerColor = getPlayerColor(game, userId);
    }

    if (!playerColor) {
      throw new GameError(
        ERROR_CODES.NOT_A_PLAYER,
        'You are not a player in this game.'
      );
    }

    // STEP 5: Verify it is the player's turn.
    if (game.turn !== playerColor) {
      throw new GameError(ERROR_CODES.NOT_YOUR_TURN, 'It is not your turn to move.');
    }

    // STEP 6: Verify 1-based ply moveNo matches server's expected moveNo.
    const prevPlyCount = game.moves.length;
    const expectedMoveNo = prevPlyCount + 1;
    if (!Number.isInteger(moveNo) || moveNo !== expectedMoveNo) {
      throw new GameError(
        ERROR_CODES.STALE_MOVE,
        `Stale or invalid moveNo: expected ${expectedMoveNo}, got ${moveNo}.`
      );
    }

    // STEP 7: Reconstruct move history and validate move with chess.js.
    const chess = reconstructChessGame(game);
    const moveData = validateAndApplyMove(chess, uci, promotion);

    // STEP 8: Calculate server-authoritative clock (check timeout BEFORE increment).
    const clockUpdate = applyClockIncrement(game, playerColor, serverNow);
    if (clockUpdate.timedOut) {
      const timeoutResult = resolveTimeoutResult(game.fen, playerColor);
      const outcome = await finalizeFn({
        gameId: game._id,
        expectedPrevPlyCount: prevPlyCount,
        updateFields: {
          clocks: {
            wMs: clockUpdate.wMs,
            bMs: clockUpdate.bMs,
            lastMoveAt: clockUpdate.lastMoveAt,
          },
        },
        result: timeoutResult,
        endReason: END_REASONS.TIMEOUT,
        endedAt: serverNow,
        GameModel,
        ...(UserModel ? { UserModel } : {}),
        ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
      });

      if (!outcome.finalized) {
        throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
      }

      return {
        accepted: false,
        timedOut: true,
        error: new GameError(ERROR_CODES.TIMEOUT, 'Your clock has expired.'),
        gameOver: formatGameOverPayload(outcome.game, serverNow),
      };
    }

    // STEP 9-11: Prepare new move entry & updated position/clocks.
    const moveEntry = {
      san: moveData.san,
      uci: moveData.uci,
      fen: moveData.fen,
      by: playerColor,
      timeLeftMs: clockUpdate.moverTimeLeftMs,
      at: serverNow,
    };

    // STEP 12: Detect all chess.js game-ending conditions.
    const boardEnd = detectBoardEndCondition(chess);

    const commonUpdateFields = {
      fen: moveData.fen,
      turn: moveData.nextTurn,
      clocks: {
        wMs: clockUpdate.wMs,
        bMs: clockUpdate.bMs,
        lastMoveAt: clockUpdate.lastMoveAt,
      },
      drawOffer: { by: null, at: null },
      abortDeadlineAt: null,
    };

    let updatedGame;
    let gameOverPayload = null;

    // STEP 13: Atomically persist state (with rating transaction if game ended).
    if (boardEnd.ended) {
      const outcome = await finalizeFn({
        gameId: game._id,
        expectedPrevPlyCount: prevPlyCount,
        pushMove: moveEntry,
        updateFields: commonUpdateFields,
        result: boardEnd.result,
        endReason: boardEnd.endReason,
        endedAt: serverNow,
        GameModel,
        ...(UserModel ? { UserModel } : {}),
        ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
      });

      if (!outcome.finalized) {
        throw new GameError(
          ERROR_CODES.STALE_MOVE,
          'Game state changed concurrently; move rejected.'
        );
      }
      updatedGame = outcome.game;
      gameOverPayload = formatGameOverPayload(updatedGame, serverNow);
    } else {
      const atomicFilter = {
        _id: game._id,
        status: GAME_STATUSES.ACTIVE,
        [`moves.${prevPlyCount}`]: { $exists: false },
      };
      if (prevPlyCount > 0) {
        atomicFilter[`moves.${prevPlyCount - 1}`] = { $exists: true };
      }

      updatedGame = await GameModel.findOneAndUpdate(
        atomicFilter,
        {
          $push: { moves: moveEntry },
          $set: commonUpdateFields,
        },
        { new: true }
      );

      if (!updatedGame) {
        throw new GameError(
          ERROR_CODES.STALE_MOVE,
          'Game state changed concurrently; move rejected.'
        );
      }
    }

    // STEP 14: Return authoritative event payload.
    return {
      accepted: true,
      timedOut: false,
      game: updatedGame,
      moveEvent: {
        gameId: String(updatedGame._id),
        san: moveData.san,
        uci: moveData.uci,
        fen: moveData.fen,
        clocks: {
          w: clockUpdate.wMs,
          b: clockUpdate.bMs,
          whiteMs: clockUpdate.wMs,
          blackMs: clockUpdate.bMs,
        },
        move: {
          ply: expectedMoveNo,
          san: moveData.san,
          uci: moveData.uci,
          from: moveData.uci.slice(0, 2),
          to: moveData.uci.slice(2, 4),
        },
        turn: moveData.nextTurn,
        moveNo: expectedMoveNo,
        by: playerColor,
        serverTs: serverNow.toISOString(),
        serverTime: serverNow.getTime(),
      },
      gameOver: gameOverPayload,
    };
  });
}

/**
 * Mark an authenticated player as joined/reconnected in a game room.
 * Transitions WAITING -> ACTIVE once both seats have joined (or immediately in AI mode).
 */
export async function joinPlayerGame(
  gameId,
  userId,
  { now = new Date(), GameModel = Game } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }

    let playerColor = getPlayerColor(game, userId);
    const setFields = {};

    // Allow a second player opening a CHALLENGE invite link (/game/:id) to claim the open seat.
    if (
      !playerColor &&
      game.mode === 'CHALLENGE' &&
      game.status === GAME_STATUSES.WAITING
    ) {
      if (!game.white) {
        playerColor = 'w';
        setFields.white = userId;
      } else if (!game.black) {
        playerColor = 'b';
        setFields.black = userId;
      }
    }

    if (!playerColor) {
      throw new GameError(
        ERROR_CODES.NOT_A_PLAYER,
        'You are not a player in this game.'
      );
    }

    const wasDisconnected = Boolean(game.disconnectedAt?.[playerColor]);
    setFields[`joinedPlayers.${playerColor}`] = true;
    setFields[`disconnectedAt.${playerColor}`] = null;

    const otherColor = getOpponentColor(playerColor);
    const otherSeatIsAi =
      (otherColor === 'w' && game.white === 'AI') ||
      (otherColor === 'b' && game.black === 'AI');
    const otherJoined = otherSeatIsAi || Boolean(game.joinedPlayers?.[otherColor]);

    let transitionedToActive = false;
    if (game.status === GAME_STATUSES.WAITING && otherJoined) {
      transitionedToActive = true;
      setFields.status = GAME_STATUSES.ACTIVE;
      setFields.startedAt = serverNow;
      setFields.abortDeadlineAt = new Date(serverNow.getTime() + env.abortWindowMs);
      setFields['clocks.lastMoveAt'] = getInitialClockLastMoveAt(serverNow);
    }

    const updated = await GameModel.findByIdAndUpdate(
      game._id,
      { $set: setFields },
      { new: true }
    );

    return {
      game: updated,
      color: playerColor,
      transitionedToActive,
      reconnected: wasDisconnected,
    };
  });
}

/**
 * Record player disconnection timestamp without stopping the server clock.
 */
export async function markPlayerDisconnected(
  gameId,
  userId,
  { now = new Date(), GameModel = Game } = {}
) {
  if (!gameId || !mongoose.isValidObjectId(String(gameId))) return null;

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (
      !game ||
      (game.status !== GAME_STATUSES.ACTIVE && game.status !== GAME_STATUSES.WAITING)
    ) {
      return null;
    }

    const color = getPlayerColor(game, userId);
    if (!color) return null;

    const updated = await GameModel.findOneAndUpdate(
      {
        _id: game._id,
        status: { $in: [GAME_STATUSES.WAITING, GAME_STATUSES.ACTIVE] },
      },
      { $set: { [`disconnectedAt.${color}`]: serverNow } },
      { new: true }
    );

    return updated ? { game: updated, color, since: serverNow } : null;
  });
}

export async function resignGame(
  gameId,
  userId,
  {
    now = new Date(),
    GameModel = Game,
    UserModel,
    RatingHistoryModel,
    finalizeFn = finalizeGameWithRatings,
  } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.ACTIVE) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'Game is not active.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    const result =
      color === 'w' ? GAME_RESULTS.BLACK_WIN : GAME_RESULTS.WHITE_WIN;

    const outcome = await finalizeFn({
      gameId: game._id,
      result,
      endReason: END_REASONS.RESIGN,
      endedAt: serverNow,
      GameModel,
      ...(UserModel ? { UserModel } : {}),
      ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
    });

    if (!outcome.finalized) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    return formatGameOverPayload(outcome.game, serverNow);
  });
}

export async function offerDraw(
  gameId,
  userId,
  { now = new Date(), GameModel = Game } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.ACTIVE) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'Game is not active.');
    }
    if (game.white === 'AI' || game.black === 'AI') {
      throw new GameError(ERROR_CODES.FORBIDDEN, 'Cannot offer draw in an AI game.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    if (game.drawOffer?.by === color) {
      throw new GameError(ERROR_CODES.FORBIDDEN, 'Draw offer is already pending.');
    }

    const updated = await GameModel.findOneAndUpdate(
      { _id: game._id, status: GAME_STATUSES.ACTIVE },
      { $set: { drawOffer: { by: color, at: serverNow } } },
      { new: true }
    );

    if (!updated) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    return {
      gameId: String(updated._id),
      by: color,
      at: serverNow.toISOString(),
    };
  });
}

export async function declineDraw(
  gameId,
  userId,
  { GameModel = Game } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.ACTIVE) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'Game is not active.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    await GameModel.findOneAndUpdate(
      { _id: game._id, status: GAME_STATUSES.ACTIVE },
      { $set: { drawOffer: { by: null, at: null } } }
    );

    return { gameId: String(game._id), by: color };
  });
}

export async function acceptDraw(
  gameId,
  userId,
  {
    now = new Date(),
    GameModel = Game,
    UserModel,
    RatingHistoryModel,
    finalizeFn = finalizeGameWithRatings,
  } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.ACTIVE) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'Game is not active.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    const opponentColor = getOpponentColor(color);
    if (game.drawOffer?.by !== opponentColor) {
      throw new GameError(
        ERROR_CODES.FORBIDDEN,
        'There is no active draw offer from your opponent to accept.'
      );
    }

    const outcome = await finalizeFn({
      gameId: game._id,
      updateFields: { drawOffer: { by: null, at: null } },
      result: GAME_RESULTS.DRAW,
      endReason: END_REASONS.AGREEMENT,
      endedAt: serverNow,
      GameModel,
      ...(UserModel ? { UserModel } : {}),
      ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
    });

    if (!outcome.finalized) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    return formatGameOverPayload(outcome.game, serverNow);
  });
}

/**
 * Abort a game before move 2 (moves.length < 2). Always unrated.
 */
export async function abortGame(
  gameId,
  userId,
  { now = new Date(), GameModel = Game } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }

    if (
      game.status !== GAME_STATUSES.WAITING &&
      game.status !== GAME_STATUSES.ACTIVE
    ) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    if (game.moves.length >= 2) {
      throw new GameError(
        ERROR_CODES.FORBIDDEN,
        'Cannot abort after move 1 is completed. Resign or offer a draw instead.'
      );
    }

    const aborted = await GameModel.findOneAndUpdate(
      {
        _id: game._id,
        status: { $in: [GAME_STATUSES.WAITING, GAME_STATUSES.ACTIVE] },
        'moves.1': { $exists: false },
      },
      {
        $set: {
          status: GAME_STATUSES.ABORTED,
          result: null,
          endReason: END_REASONS.ABORT,
          endedAt: serverNow,
        },
      },
      { new: true }
    );

    if (!aborted) {
      throw new GameError(
        ERROR_CODES.FORBIDDEN,
        'Game could not be aborted because its state changed.'
      );
    }

    return formatGameOverPayload(aborted, serverNow);
  });
}

/**
 * Claim win if opponent has been disconnected > disconnectClaimMs (P1 feature).
 */
export async function claimDisconnectWin(
  gameId,
  userId,
  {
    now = new Date(),
    disconnectClaimMs = env.disconnectClaimMs,
    GameModel = Game,
    UserModel,
    RatingHistoryModel,
    finalizeFn = finalizeGameWithRatings,
  } = {}
) {
  assertValidGameId(gameId);

  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game) {
      throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.ACTIVE) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'Game is not active.');
    }

    const color = getPlayerColor(game, userId);
    if (!color) {
      throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game.');
    }

    const opponentColor = getOpponentColor(color);
    const disconnectedSince = game.disconnectedAt?.[opponentColor];
    if (!disconnectedSince) {
      throw new GameError(ERROR_CODES.FORBIDDEN, 'Opponent is currently connected.');
    }

    const elapsedDisconnect = serverNow.getTime() - new Date(disconnectedSince).getTime();
    if (elapsedDisconnect < disconnectClaimMs) {
      throw new GameError(
        ERROR_CODES.FORBIDDEN,
        'Disconnect claim countdown has not expired yet.'
      );
    }

    const result = color === 'w' ? GAME_RESULTS.WHITE_WIN : GAME_RESULTS.BLACK_WIN;
    const outcome = await finalizeFn({
      gameId: game._id,
      result,
      endReason: END_REASONS.RESIGN,
      endedAt: serverNow,
      GameModel,
      ...(UserModel ? { UserModel } : {}),
      ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
    });

    if (!outcome.finalized) {
      throw new GameError(ERROR_CODES.GAME_OVER, 'This game has already ended.');
    }

    return formatGameOverPayload(outcome.game, serverNow);
  });
}

/**
 * Server-initiated automatic timeout processing (called by central ticker).
 * Uses the same per-game lock as applyMove() to eliminate race conditions.
 */
export async function processTimeoutForGame(
  gameId,
  {
    now = new Date(),
    GameModel = Game,
    UserModel,
    RatingHistoryModel,
    finalizeFn = finalizeGameWithRatings,
  } = {}
) {
  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (!game || game.status !== GAME_STATUSES.ACTIVE) {
      return null;
    }

    const timeoutStatus = checkTimeout(game, serverNow);
    if (!timeoutStatus.timedOut) {
      return null;
    }

    const result = resolveTimeoutResult(game.fen, timeoutStatus.timedOutSide);
    const outcome = await finalizeFn({
      gameId: game._id,
      expectedPrevPlyCount: game.moves.length,
      updateFields: {
        clocks: {
          wMs: timeoutStatus.wMs,
          bMs: timeoutStatus.bMs,
          lastMoveAt: serverNow,
        },
      },
      result,
      endReason: END_REASONS.TIMEOUT,
      endedAt: serverNow,
      GameModel,
      ...(UserModel ? { UserModel } : {}),
      ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
    });

    if (!outcome.finalized) {
      return null;
    }

    return formatGameOverPayload(outcome.game, serverNow);
  });
}

/**
 * Server-initiated automatic abort when no first move is played within abortWindowMs.
 */
export async function processAutoAbortForGame(
  gameId,
  { now = new Date(), GameModel = Game } = {}
) {
  return withGameLock(gameId, async () => {
    const serverNow = now instanceof Date ? now : new Date(now);
    const game = await GameModel.findById(gameId);
    if (
      !game ||
      (game.status !== GAME_STATUSES.WAITING && game.status !== GAME_STATUSES.ACTIVE)
    ) {
      return null;
    }

    if (game.moves.length > 0 || !game.abortDeadlineAt) {
      return null;
    }

    if (serverNow.getTime() < new Date(game.abortDeadlineAt).getTime()) {
      return null;
    }

    const aborted = await GameModel.findOneAndUpdate(
      {
        _id: game._id,
        status: { $in: [GAME_STATUSES.WAITING, GAME_STATUSES.ACTIVE] },
        'moves.0': { $exists: false },
      },
      {
        $set: {
          status: GAME_STATUSES.ABORTED,
          result: null,
          endReason: END_REASONS.ABORT,
          endedAt: serverNow,
        },
      },
      { new: true }
    );

    if (!aborted) return null;
    return formatGameOverPayload(aborted, serverNow);
  });
}
