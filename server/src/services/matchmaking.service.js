import { env } from '../config/env.js';
import { GAME_MODES, GAME_STATUSES, Game, STARTING_FEN } from '../models/Game.js';
import { User } from '../models/User.js';

export const TIME_CONTROLS = Object.freeze({
  '1+0': { baseMs: 60_000, incMs: 0, category: 'bullet' },
  '3+2': { baseMs: 180_000, incMs: 2_000, category: 'blitz' },
  '5+0': { baseMs: 300_000, incMs: 0, category: 'blitz' },
  '10+0': { baseMs: 600_000, incMs: 0, category: 'rapid' },
});

/**
 * Calculate rating band for matchmaking queue wait time:
 * Initial ±100, widening by +50 every 10 seconds, capped at ±400 at 60 seconds.
 */
export function getAllowedRatingBand(joinedAtMs, nowMs = Date.now()) {
  const waitedSeconds = Math.max(0, (nowMs - joinedAtMs) / 1000);
  const steps = Math.floor(waitedSeconds / 10);
  return Math.min(400, 100 + steps * 50);
}

/**
 * Shared matchmaking service contract (owned by Member 2; consumed by queue.handlers.js).
 * Provides an in-memory queue conforming to PS-02 rules so realtime matchmaking
 * works immediately and can be swapped with Member 2's implementation if extended.
 */
export function createMatchmakingService({
  GameModel = Game,
  UserModel = User,
  abortWindowMs = env.abortWindowMs,
} = {}) {
  const queue = new Map(); // userId -> { userId, username, rating, timeControlKey, timeControl, rated, joinedAt }

  function parseTimeControl(tcKey) {
    const tc = TIME_CONTROLS[tcKey];
    if (!tc) return null;
    return tc;
  }

  async function tryMatchEntry(entry, nowMs = Date.now()) {
    const entryBand = getAllowedRatingBand(entry.joinedAt, nowMs);

    for (const [candidateId, candidate] of queue.entries()) {
      if (candidateId === entry.userId) continue;
      if (candidate.timeControlKey !== entry.timeControlKey) continue;
      if (Boolean(candidate.rated) !== Boolean(entry.rated)) continue;

      const candidateBand = getAllowedRatingBand(candidate.joinedAt, nowMs);
      const diff = Math.abs(entry.rating - candidate.rating);
      if (diff <= entryBand && diff <= candidateBand) {
        queue.delete(entry.userId);
        queue.delete(candidate.userId);

        const entryIsWhite = Math.random() < 0.5;
        const whitePlayer = entryIsWhite ? entry : candidate;
        const blackPlayer = entryIsWhite ? candidate : entry;

        const game = await GameModel.create({
          white: whitePlayer.userId,
          black: blackPlayer.userId,
          timeControl: entry.timeControl,
          rated: Boolean(entry.rated),
          mode: GAME_MODES.MATCHMAKING,
          status: GAME_STATUSES.WAITING,
          fen: STARTING_FEN,
          initialFen: STARTING_FEN,
          turn: 'w',
          clocks: {
            wMs: entry.timeControl.baseMs,
            bMs: entry.timeControl.baseMs,
            lastMoveAt: null,
          },
          abortDeadlineAt: new Date(nowMs + abortWindowMs),
        });

        return {
          matched: true,
          game,
          white: {
            userId: whitePlayer.userId,
            username: whitePlayer.username,
            rating: whitePlayer.rating,
          },
          black: {
            userId: blackPlayer.userId,
            username: blackPlayer.username,
            rating: blackPlayer.rating,
          },
        };
      }
    }

    return { matched: false };
  }

  async function joinQueue({ userId, timeControl: tcKey, rated = true, nowMs = Date.now() }) {
    const timeControl = parseTimeControl(tcKey);
    if (!timeControl) {
      throw new Error(`Unsupported time control: ${tcKey}`);
    }

    const uid = String(userId);
    if (queue.has(uid)) {
      return { queued: true, alreadyQueued: true, matched: false };
    }

    const user = await UserModel.findById(uid)
      .select('_id username ratings isBanned')
      .lean();
    if (!user) {
      throw new Error('User not found.');
    }
    if (user.isBanned) {
      const err = new Error('Account is banned.');
      err.code = 'FORBIDDEN';
      throw err;
    }

    const rating = user.ratings?.[timeControl.category] ?? 1200;
    const entry = {
      userId: uid,
      username: user.username,
      rating,
      timeControlKey: tcKey,
      timeControl,
      rated: Boolean(rated),
      joinedAt: nowMs,
    };

    const immediateMatch = await tryMatchEntry(entry, nowMs);
    if (immediateMatch.matched) {
      return immediateMatch;
    }

    queue.set(uid, entry);
    return { queued: true, alreadyQueued: false, matched: false };
  }

  async function leaveQueue({ userId }) {
    const removed = queue.delete(String(userId));
    return { removed };
  }

  async function sweepMatches(nowMs = Date.now()) {
    const matches = [];
    const entries = Array.from(queue.values());
    for (const entry of entries) {
      if (!queue.has(entry.userId)) continue;
      const result = await tryMatchEntry(entry, nowMs);
      if (result.matched) {
        matches.push(result);
      }
    }
    return matches;
  }

  function getQueueSnapshot() {
    return Array.from(queue.values());
  }

  function clearQueue() {
    queue.clear();
  }

  return {
    joinQueue,
    leaveQueue,
    sweepMatches,
    getQueueSnapshot,
    clearQueue,
  };
}

export const defaultMatchmakingService = createMatchmakingService();
