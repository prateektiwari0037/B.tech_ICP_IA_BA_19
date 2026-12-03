import { z } from 'zod';
import { User } from '../models/User.js';
import { defaultMatchmakingService } from '../services/matchmaking.service.js';
import { emitMatchFoundToPlayers } from '../services/timeoutTicker.service.js';
import { ERROR_CODES, GameError, emitSocketError } from '../utils/socketErrors.js';

const queueJoinSchema = z.object({
  timeControl: z.enum(['1+0', '3+2', '5+0', '10+0']),
  rated: z.boolean().optional().default(true),
});

/**
 * Register matchmaking queue Socket.io integration handlers.
 * Delegates all queue & rating-band matching logic to Member 2's matchmakingService.
 */
export function registerQueueHandlers({
  io,
  socket,
  rateLimiter,
  matchmakingService = defaultMatchmakingService,
  UserModel = User,
}) {
  socket.on('queue:join', async (rawPayload) => {
    try {
      rateLimiter.enforceRateLimit(socket, 'queue:join');

      const userId = socket.data?.userId;
      if (!userId) {
        throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
      }

      if (socket.data?.isBanned) {
        emitSocketError(
          socket,
          new GameError(ERROR_CODES.FORBIDDEN, 'Your account has been banned.')
        );
        socket.disconnect(true);
        return;
      }

      // Fresh DB ban check in case user was banned after opening the socket.
      const user = await UserModel.findById(userId).select('isBanned').lean();
      if (!user || user.isBanned) {
        emitSocketError(
          socket,
          new GameError(ERROR_CODES.FORBIDDEN, 'Your account has been banned.')
        );
        socket.disconnect(true);
        return;
      }

      const parsed = queueJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        throw new GameError(
          ERROR_CODES.INVALID_PAYLOAD,
          'timeControl must be one of 1+0, 3+2, 5+0, 10+0.'
        );
      }

      const result = await matchmakingService.joinQueue({
        userId,
        timeControl: parsed.data.timeControl,
        rated: parsed.data.rated,
      });

      if (result.matched) {
        emitMatchFoundToPlayers(io, result);
      } else {
        socket.emit('queue:joined', {
          timeControl: parsed.data.timeControl,
          rated: parsed.data.rated,
          alreadyQueued: Boolean(result.alreadyQueued),
        });
      }
    } catch (error) {
      if (error?.code === 'FORBIDDEN') {
        emitSocketError(
          socket,
          new GameError(ERROR_CODES.FORBIDDEN, error.message || 'Forbidden.')
        );
        socket.disconnect(true);
        return;
      }
      emitSocketError(socket, error);
    }
  });

  socket.on('queue:leave', async () => {
    try {
      rateLimiter.enforceRateLimit(socket, 'queue:leave');
      const userId = socket.data?.userId;
      if (!userId) {
        throw new GameError(ERROR_CODES.UNAUTHORIZED, 'Socket is not authenticated.');
      }

      const result = await matchmakingService.leaveQueue({ userId });
      socket.emit('queue:left', result);
    } catch (error) {
      emitSocketError(socket, error);
    }
  });
}
