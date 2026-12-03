import mongoose from 'mongoose';
import { z } from 'zod';
import { GAME_STATUSES, Game } from '../models/Game.js';
import { fetchFullGameSnapshot } from '../services/gameState.service.js';
import { ERROR_CODES, GameError, emitSocketError } from '../utils/socketErrors.js';
import { gameRoom } from './roomManager.js';

const spectateSchema = z.object({
  gameId: z.string().trim().min(1, 'gameId is required'),
});

/**
 * Register read-only spectator Socket.io handlers (P1).
 * Spectators only receive sanitized board/clock/move state and viewer count,
 * and are never granted player permissions.
 */
export function registerSpectatorHandlers({
  io,
  socket,
  roomManager,
  rateLimiter,
  GameModel = Game,
  UserModel,
  ChatModel,
  snapshotService = { fetchFullGameSnapshot },
}) {
  const modelOpts = {
    GameModel,
    ...(UserModel ? { UserModel } : {}),
    ...(ChatModel ? { ChatModel } : {}),
  };
  const handleSpectateJoin = async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'spectate:join');
      const parsed = spectateSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'Valid gameId is required.');
      }

      const { gameId } = parsed.data;
      if (!mongoose.isValidObjectId(gameId)) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      const game = await GameModel.findById(gameId).select('_id status').lean();
      if (!game) {
        throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found.');
      }

      if (
        game.status !== GAME_STATUSES.WAITING &&
        game.status !== GAME_STATUSES.ACTIVE &&
        game.status !== GAME_STATUSES.FINISHED
      ) {
        throw new GameError(ERROR_CODES.FORBIDDEN, 'This game cannot be spectated.');
      }

      // If this socket is already registered as a player in this game, do not downgrade.
      if (!roomManager.isPlayerSocketInGame(gameId, socket.id)) {
        const { viewerCount } = roomManager.registerSpectatorSocket(gameId, socket.id);
        await socket.join(gameRoom(gameId));

        const snapshot = await snapshotService.fetchFullGameSnapshot(gameId, {
          viewerCount,
          isSpectator: true,
          ...modelOpts,
        });
        socket.emit('game:state', snapshot);
        io.to(gameRoom(gameId)).emit('spectator:count', {
          gameId: String(gameId),
          viewerCount,
          count: viewerCount,
        });
        return;
      }

      const snapshot = await snapshotService.fetchFullGameSnapshot(gameId, {
        viewerCount: roomManager.getViewerCount(gameId),
        isSpectator: false,
        ...modelOpts,
      });
      socket.emit('game:state', snapshot);
    } catch (error) {
      emitSocketError(socket, error);
    }
  };

  const handleSpectateLeave = async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'spectate:leave');
      const parsed = spectateSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'Valid gameId is required.');
      }

      const { gameId } = parsed.data;
      if (roomManager.isPlayerSocketInGame(gameId, socket.id)) {
        return;
      }

      const { viewerCount } = roomManager.unregisterSpectatorSocket(gameId, socket.id);
      await socket.leave(gameRoom(gameId));
      io.to(gameRoom(gameId)).emit('spectator:count', {
        gameId: String(gameId),
        viewerCount,
        count: viewerCount,
      });
    } catch (error) {
      emitSocketError(socket, error);
    }
  };

  socket.on('spectate:join', handleSpectateJoin);
  socket.on('game:spectate', handleSpectateJoin);
  socket.on('spectate:leave', handleSpectateLeave);
  socket.on('game:spectate-leave', handleSpectateLeave);
}
