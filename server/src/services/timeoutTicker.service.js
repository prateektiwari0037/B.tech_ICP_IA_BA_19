import { env } from '../config/env.js';
import { GAME_STATUSES, Game } from '../models/Game.js';
import { checkTimeout } from './clock.service.js';
import { processAutoAbortForGame, processTimeoutForGame } from './game.service.js';

export function emitMatchFoundToPlayers(io, match) {
  if (!io || !match?.game) return;
  const gameId = String(match.game._id);

  io.to(`user:${match.white.userId}`).emit('match:found', {
    gameId,
    colour: 'w',
    timeControl: match.game.timeControl,
    rated: match.game.rated,
    opponent: {
      username: match.black.username,
      rating: match.black.rating,
    },
  });

  io.to(`user:${match.black.userId}`).emit('match:found', {
    gameId,
    colour: 'b',
    timeControl: match.game.timeControl,
    rated: match.game.rated,
    opponent: {
      username: match.white.username,
      rating: match.white.rating,
    },
  });
}

/**
 * Central server ticker scanning ACTIVE games (default every 250ms) for
 * clock expirations, unstarted abort deadlines, and widening matchmaking bands.
 * Ensures a player loses on time even if they close their browser completely.
 */
export function startServerTicker({
  io,
  tickMs = env.clockTickMs,
  GameModel = Game,
  UserModel,
  RatingHistoryModel,
  matchmakingService = null,
  onError = (err) => console.error('[ServerTicker] Error:', err),
} = {}) {
  let timer = null;
  let scanning = false;
  let tickCount = 0;

  async function runTickNow(now = new Date()) {
    if (scanning) return;
    scanning = true;

    try {
      const serverNow = now instanceof Date ? now : new Date(now);
      tickCount += 1;

      // 1. Scan ACTIVE games with a running clock for timeouts.
      const activeGames = await GameModel.find({
        status: GAME_STATUSES.ACTIVE,
        'clocks.lastMoveAt': { $ne: null },
      })
        .select('_id status turn moves clocks timeControl fen')
        .lean();

      for (const game of activeGames) {
        const status = checkTimeout(game, serverNow);
        if (status.timedOut) {
          const gameOver = await processTimeoutForGame(game._id, {
            now: serverNow,
            GameModel,
            ...(UserModel ? { UserModel } : {}),
            ...(RatingHistoryModel ? { RatingHistoryModel } : {}),
          });
          if (gameOver && io) {
            io.to(`game:${game._id}`).emit('game:over', gameOver);
          }
        }
      }

      // 2. Scan WAITING / ACTIVE games with 0 moves past abortDeadlineAt.
      const unstartedExpired = await GameModel.find({
        status: { $in: [GAME_STATUSES.WAITING, GAME_STATUSES.ACTIVE] },
        'moves.0': { $exists: false },
        abortDeadlineAt: { $ne: null, $lte: serverNow },
      })
        .select('_id')
        .lean();

      for (const game of unstartedExpired) {
        const abortedPayload = await processAutoAbortForGame(game._id, {
          now: serverNow,
          GameModel,
        });
        if (abortedPayload && io) {
          io.to(`game:${game._id}`).emit('game:over', abortedPayload);
        }
      }

      // 3. Periodically sweep widening matchmaking queue (~1s cadence).
      const sweepModulo = Math.max(1, Math.round(1000 / Math.max(50, tickMs)));
      if (matchmakingService && tickCount % sweepModulo === 0) {
        const matches = await matchmakingService.sweepMatches(serverNow.getTime());
        for (const match of matches) {
          emitMatchFoundToPlayers(io, match);
        }
      }
    } catch (err) {
      onError(err);
    } finally {
      scanning = false;
    }
  }

  timer = setInterval(() => {
    void runTickNow();
  }, tickMs);

  // Do not prevent clean process exit in test runners.
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    runTickNow,
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
