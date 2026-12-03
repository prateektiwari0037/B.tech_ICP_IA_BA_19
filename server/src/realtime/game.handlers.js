import { z } from 'zod';
import {
  abortGame,
  acceptDraw,
  applyMove,
  claimDisconnectWin,
  joinPlayerGame,
  markPlayerDisconnected,
  offerDraw,
  resignGame,
} from '../services/game.service.js';
import { fetchFullGameSnapshot } from '../services/gameState.service.js';
import { ERROR_CODES, GameError, emitSocketError } from '../utils/socketErrors.js';
import { gameRoom } from './roomManager.js';

const gameIdSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
});

const gameMoveSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
  uci: z.string().trim().min(4).max(5),
  moveNo: z.number().int().positive(),
  promotion: z.enum(['q', 'r', 'b', 'n', 'Q', 'R', 'B', 'N']).optional(),
});

function parsePayload(schema, rawPayload) {
  const parsed = schema.safeParse(rawPayload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new GameError(
      ERROR_CODES.INVALID_PAYLOAD,
      issue ? `${issue.path.join('.') || 'payload'}: ${issue.message}` : 'Invalid payload.'
    );
  }
  return parsed.data;
}

/**
 * Register core real-time chess gameplay Socket.io handlers on `socket`.
 */
export function registerGameHandlers({
  io,
  socket,
  roomManager,
  rateLimiter,
  models = {},
  gameService = {
    applyMove,
    joinPlayerGame,
    markPlayerDisconnected,
    resignGame,
    offerDraw,
    acceptDraw,
    abortGame,
    claimDisconnectWin,
  },
  snapshotService = { fetchFullGameSnapshot },
}) {
  const modelOpts = {
    ...(models.Game ? { GameModel: models.Game } : {}),
    ...(models.User ? { UserModel: models.User } : {}),
    ...(models.RatingHistory ? { RatingHistoryModel: models.RatingHistory } : {}),
    ...(models.Chat ? { ChatModel: models.Chat } : {}),
  };
  const getAuthUserId = () => {
    const userId = socket.data?.userId;
    if (!userId) {
      throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
    }
    return userId;
  };

  socket.on('game:join', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:join');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const joinOutcome = await gameService.joinPlayerGame(gameId, userId, modelOpts);
      const room = gameRoom(gameId);
      await socket.join(room);

      const presence = roomManager.registerPlayerSocket(gameId, userId, socket.id);
      const snapshot = await snapshotService.fetchFullGameSnapshot(gameId, {
        viewerCount: roomManager.getViewerCount(gameId),
        isSpectator: false,
        ...modelOpts,
      });

      if (joinOutcome.transitionedToActive) {
        io.to(room).emit('game:state', snapshot);
      } else {
        socket.emit('game:state', snapshot);
      }

      if (joinOutcome.reconnected || presence.isFirstSocketForUserInGame) {
        socket.to(room).emit('opponent:status', {
          gameId: String(gameId),
          connected: true,
          since: null,
          userId: String(userId),
        });
      }
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:move', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:move');
      const userId = getAuthUserId();
      const { gameId, uci, moveNo, promotion } = parsePayload(gameMoveSchema, rawPayload);

      const outcome = await gameService.applyMove(
        gameId,
        userId,
        uci,
        moveNo,
        promotion,
        modelOpts
      );

      const room = gameRoom(gameId);
      if (outcome.timedOut) {
        emitSocketError(socket, outcome.error);
        if (outcome.gameOver) {
          io.to(room).emit('game:over', outcome.gameOver);
        }
        return;
      }

      io.to(room).emit('game:moved', outcome.moveEvent);
      if (outcome.gameOver) {
        io.to(room).emit('game:over', outcome.gameOver);
      }
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:resign', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:resign');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const gameOver = await gameService.resignGame(gameId, userId, modelOpts);
      io.to(gameRoom(gameId)).emit('game:over', gameOver);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:draw-offer', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:draw-offer');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const offer = await gameService.offerDraw(gameId, userId, modelOpts);
      socket.to(gameRoom(gameId)).emit('game:draw-offer', offer);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:draw-accept', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:draw-accept');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const gameOver = await gameService.acceptDraw(gameId, userId, modelOpts);
      io.to(gameRoom(gameId)).emit('game:over', gameOver);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:abort', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:abort');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const gameOver = await gameService.abortGame(gameId, userId, modelOpts);
      io.to(gameRoom(gameId)).emit('game:over', gameOver);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });

  socket.on('game:claim-disconnect-win', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'game:resign');
      const userId = getAuthUserId();
      const { gameId } = parsePayload(gameIdSchema, rawPayload);

      const gameOver = await gameService.claimDisconnectWin(gameId, userId, modelOpts);
      io.to(gameRoom(gameId)).emit('game:over', gameOver);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });
}
