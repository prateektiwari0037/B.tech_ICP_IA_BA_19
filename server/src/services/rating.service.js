import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { GAME_RESULTS, GAME_STATUSES, Game } from '../models/Game.js';
import { RatingHistory } from '../models/RatingHistory.js';
import { User } from '../models/User.js';

export function resolveRatingCategory(timeControl) {
  const raw = String(timeControl?.category || '').toLowerCase();
  if (raw === 'bullet' || raw === 'blitz' || raw === 'rapid') return raw;
  const baseMs = Number(timeControl?.baseMs);
  if (Number.isFinite(baseMs) && baseMs > 0) {
    if (baseMs < 180_000) return 'bullet';
    if (baseMs >= 600_000) return 'rapid';
  }
  return 'blitz';
}

/**
 * Compute symmetric Elo changes matching PS-02 Section 12 formulas.
 *   expected(A) = 1 / (1 + 10 ^ ((Rb - Ra) / 400))
 *   newRating(A) = round(Ra + K * (score - expected(A)))
 */
export function computeEloUpdate({ ratingW, ratingB, result, k = env.eloK }) {
  const safeRatingW = Number.isFinite(Number(ratingW)) ? Number(ratingW) : 1200;
  const safeRatingB = Number.isFinite(Number(ratingB)) ? Number(ratingB) : 1200;
  const scoreW =
    result === GAME_RESULTS.WHITE_WIN ? 1 : result === GAME_RESULTS.BLACK_WIN ? 0 : 0.5;
  const scoreB = 1 - scoreW;

  const expectedW = 1 / (1 + 10 ** ((safeRatingB - safeRatingW) / 400));
  const expectedB = 1 - expectedW;

  const newRatingW = Math.max(100, Math.round(safeRatingW + k * (scoreW - expectedW)));
  const newRatingB = Math.max(100, Math.round(safeRatingB + k * (scoreB - expectedB)));

  return {
    ratingBefore: { w: safeRatingW, b: safeRatingB },
    ratingAfter: { w: newRatingW, b: newRatingB },
    ratingDelta: {
      w: newRatingW - safeRatingW,
      b: newRatingB - safeRatingB,
    },
  };
}

function getStatIncrement(result, color) {
  if (result === GAME_RESULTS.DRAW) return 'draws';
  if (
    (result === GAME_RESULTS.WHITE_WIN && color === 'w') ||
    (result === GAME_RESULTS.BLACK_WIN && color === 'b')
  ) {
    return 'wins';
  }
  return 'losses';
}

function isReplicaSetUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    msg.includes('Transaction numbers are only allowed on a replica set member') ||
    msg.includes('Transactions are not supported')
  );
}

/**
 * Shared contract for Member 2's game-finalisation & rating transaction service.
 * Atomically transitions an ACTIVE game to FINISHED and updates both players'
 * ratings, stats, and RatingHistory inside a MongoDB transaction when supported.
 */
export async function finalizeGameWithRatings({
  gameId,
  updateFields = {},
  pushMove = null,
  expectedPrevPlyCount = null,
  result,
  endReason,
  endedAt = new Date(),
  GameModel = Game,
  UserModel = User,
  RatingHistoryModel = RatingHistory,
}) {
  async function applyFinalisation(session = null) {
    const sessionOpts = session ? { session } : {};
    const existing = await GameModel.findOne({ _id: gameId }, null, sessionOpts);
    if (!existing || existing.status !== GAME_STATUSES.ACTIVE) {
      return { finalized: false, game: existing, ratingDelta: null };
    }

    if (
      expectedPrevPlyCount !== null &&
      existing.moves.length !== expectedPrevPlyCount
    ) {
      return { finalized: false, game: existing, ratingDelta: null, stale: true };
    }

    const isHumanVsHuman = existing.white !== 'AI' && existing.black !== 'AI';
    const category = resolveRatingCategory(existing.timeControl);
    let ratingBefore = { w: null, b: null };
    let ratingDelta = { w: null, b: null };
    let whiteUser = null;
    let blackUser = null;

    if (isHumanVsHuman) {
      [whiteUser, blackUser] = await Promise.all([
        UserModel.findById(existing.white, null, sessionOpts),
        UserModel.findById(existing.black, null, sessionOpts),
      ]);
    } else if (existing.mode === 'AI') {
      const humanId = existing.white !== 'AI' ? existing.white : existing.black;
      const humanUser = await UserModel.findById(humanId, null, sessionOpts);
      if (existing.white !== 'AI') whiteUser = humanUser;
      else blackUser = humanUser;
    }

    let elo = null;
    if (existing.rated && isHumanVsHuman && whiteUser && blackUser) {
      const ratingW = whiteUser.ratings?.[category] ?? 1200;
      const ratingB = blackUser.ratings?.[category] ?? 1200;
      elo = computeEloUpdate({ ratingW, ratingB, result });
      ratingBefore = elo.ratingBefore;
      ratingDelta = elo.ratingDelta;
    }

    const filter = { _id: gameId, status: GAME_STATUSES.ACTIVE };
    if (expectedPrevPlyCount !== null) {
      filter[`moves.${expectedPrevPlyCount}`] = { $exists: false };
      if (expectedPrevPlyCount > 0) {
        filter[`moves.${expectedPrevPlyCount - 1}`] = { $exists: true };
      }
    }

    const updateDoc = {
      $set: {
        ...updateFields,
        status: GAME_STATUSES.FINISHED,
        result,
        endReason,
        endedAt,
        ratingBefore,
        ratingDelta,
      },
    };
    if (pushMove) {
      updateDoc.$push = { moves: pushMove };
    }

    const finalGame = await GameModel.findOneAndUpdate(
      filter,
      updateDoc,
      { new: true, ...sessionOpts }
    );

    if (!finalGame) {
      return { finalized: false, game: null, ratingDelta: null };
    }

    if (elo && whiteUser && blackUser) {
      const wStat = getStatIncrement(result, 'w');
      const bStat = getStatIncrement(result, 'b');

      await Promise.all([
        UserModel.updateOne(
          { _id: whiteUser._id },
          {
            $set: { [`ratings.${category}`]: elo.ratingAfter.w },
            $inc: { [`stats.${category}.${wStat}`]: 1 },
          },
          sessionOpts
        ),
        UserModel.updateOne(
          { _id: blackUser._id },
          {
            $set: { [`ratings.${category}`]: elo.ratingAfter.b },
            $inc: { [`stats.${category}.${bStat}`]: 1 },
          },
          sessionOpts
        ),
        RatingHistoryModel.create(
          [
            {
              userId: whiteUser._id,
              category,
              rating: elo.ratingAfter.w,
              gameId: finalGame._id,
              at: endedAt,
            },
            {
              userId: blackUser._id,
              category,
              rating: elo.ratingAfter.b,
              gameId: finalGame._id,
              at: endedAt,
            },
          ],
          sessionOpts
        ),
      ]);
    } else if (isHumanVsHuman && whiteUser && blackUser) {
      // Casual human game: update W/L/D stats without changing ratings.
      const wStat = getStatIncrement(result, 'w');
      const bStat = getStatIncrement(result, 'b');
      await Promise.all([
        UserModel.updateOne(
          { _id: whiteUser._id },
          { $inc: { [`stats.${category}.${wStat}`]: 1 } },
          sessionOpts
        ),
        UserModel.updateOne(
          { _id: blackUser._id },
          { $inc: { [`stats.${category}.${bStat}`]: 1 } },
          sessionOpts
        ),
      ]);
    } else if (existing.mode === 'AI') {
      const humanColor = existing.white !== 'AI' ? 'w' : 'b';
      const humanUser = humanColor === 'w' ? whiteUser : blackUser;
      if (humanUser) {
        const aiStat = getStatIncrement(result, humanColor);
        await UserModel.updateOne(
          { _id: humanUser._id },
          { $inc: { [`stats.vsAI.${aiStat}`]: 1 } },
          sessionOpts
        );
      }
    }

    return {
      finalized: true,
      game: finalGame,
      ratingDelta: elo ? elo.ratingDelta : null,
    };
  }

  if (mongoose.connection.readyState !== 1) {
    return applyFinalisation(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let outcome;
    await session.withTransaction(async () => {
      outcome = await applyFinalisation(session);
    });
    return outcome;
  } catch (err) {
    if (isReplicaSetUnsupportedError(err)) {
      return applyFinalisation(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}
