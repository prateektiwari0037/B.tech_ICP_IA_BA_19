import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { resolveCorsOrigin } from '../app.js';
import { defaultSocketRateLimiter } from '../middleware/socketRateLimiter.js';
import { markPlayerDisconnected } from '../services/game.service.js';
import { defaultMatchmakingService } from '../services/matchmaking.service.js';
import { startServerTicker } from '../services/timeoutTicker.service.js';
import { emitSocketError } from '../utils/socketErrors.js';
import { registerChatHandlers } from './chat.handlers.js';
import { registerGameHandlers } from './game.handlers.js';
import { registerQueueHandlers } from './queue.handlers.js';
import { createRoomManager, gameRoom, userRoom } from './roomManager.js';
import { createSocketAuthMiddleware } from './socketAuth.js';
import { registerSpectatorHandlers } from './spectator.handlers.js';

/**
 * Initialize and attach Socket.io to an existing Node HTTP server.
 * Cleanly separated from Express setup (`app.js`) so HTTP and realtime layers
 * remain modular and testable.
 */
export function initSocketServer(
  httpServer,
  {
    clientUrl = env.clientUrl,
    authOptions = {},
    rateLimiter = defaultSocketRateLimiter,
    matchmakingService = defaultMatchmakingService,
    startTicker = true,
    tickMs = env.clockTickMs,
    gameServiceOverrides = {},
    snapshotServiceOverrides = {},
    models = {},
  } = {}
) {
  const io = new Server(httpServer, {
    cors: {
      origin: resolveCorsOrigin(clientUrl),
      credentials: true,
    },
  });

  const roomManager = createRoomManager();
  io.use(createSocketAuthMiddleware(authOptions));

  const getOnlineCount = () => io.engine.clientsCount || 0;

  io.on('connection', (socket) => {
    const userId = socket.data?.userId;
    if (userId) {
      socket.join(userRoom(userId));
    }

    io.emit('lobby:online-count', { count: getOnlineCount() });

    socket.on('error', (err) => {
      emitSocketError(socket, err);
    });

    registerGameHandlers({
      io,
      socket,
      roomManager,
      rateLimiter,
      models,
      ...(Object.keys(gameServiceOverrides).length
        ? { gameService: gameServiceOverrides }
        : {}),
      ...(Object.keys(snapshotServiceOverrides).length
        ? { snapshotService: snapshotServiceOverrides }
        : {}),
    });

    registerSpectatorHandlers({
      io,
      socket,
      roomManager,
      rateLimiter,
      ...(models.Game ? { GameModel: models.Game } : {}),
      ...(models.User ? { UserModel: models.User } : {}),
      ...(models.Chat ? { ChatModel: models.Chat } : {}),
      ...(Object.keys(snapshotServiceOverrides).length
        ? { snapshotService: snapshotServiceOverrides }
        : {}),
    });

    registerChatHandlers({
      io,
      socket,
      rateLimiter,
      ...(models.Game ? { GameModel: models.Game } : {}),
      ...(models.Chat ? { ChatModel: models.Chat } : {}),
    });

    registerQueueHandlers({
      io,
      socket,
      rateLimiter,
      matchmakingService,
      ...(models.User ? { UserModel: models.User } : {}),
    });

    socket.on('disconnect', async () => {
      try {
        const { playerLeaves, spectatorLeaves } =
          roomManager.cleanupDisconnectedSocket(socket.id);

        for (const leave of playerLeaves) {
          // Only mark disconnected if the user has no other open tabs in this game.
          if (leave.remainingSockets === 0) {
            const markResult = gameServiceOverrides.markPlayerDisconnected
              ? await gameServiceOverrides.markPlayerDisconnected(
                  leave.gameId,
                  leave.userId
                )
              : await markPlayerDisconnected(leave.gameId, leave.userId, {
                  ...(models.Game ? { GameModel: models.Game } : {}),
                });

            if (markResult) {
              io.to(gameRoom(leave.gameId)).emit('opponent:status', {
                gameId: leave.gameId,
                connected: false,
                since: markResult.since.toISOString(),
                userId: leave.userId,
              });
            }
          }
        }

        for (const specLeave of spectatorLeaves) {
          io.to(gameRoom(specLeave.gameId)).emit('spectator:count', {
            gameId: specLeave.gameId,
            viewerCount: specLeave.viewerCount,
            count: specLeave.viewerCount,
          });
        }

        if (userId) {
          const remainingUserSockets =
            io.sockets.adapter.rooms.get(userRoom(userId))?.size || 0;
          if (remainingUserSockets === 0) {
            await matchmakingService.leaveQueue({ userId });
          }
        }

        io.emit('lobby:online-count', { count: getOnlineCount() });
      } catch (err) {
        console.error('[Socket disconnect cleanup error]', err);
      }
    });
  });

  const ticker = startTicker
    ? startServerTicker({
        io,
        tickMs,
        matchmakingService,
        ...(models.Game ? { GameModel: models.Game } : {}),
        ...(models.User ? { UserModel: models.User } : {}),
        ...(models.RatingHistory ? { RatingHistoryModel: models.RatingHistory } : {}),
      })
    : null;

  return {
    io,
    roomManager,
    ticker,
    getOnlineCount,
    async close() {
      if (ticker) ticker.stop();
      await new Promise((resolve) => io.close(resolve));
    },
  };
}
