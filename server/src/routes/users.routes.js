import express from 'express';
import { GAME_STATUSES, Game } from '../models/Game.js';
import { RatingHistory } from '../models/RatingHistory.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler, sendSuccess } from '../utils/httpErrors.js';
import { serializeGameSummary, serializeUser } from '../utils/serializers.js';

export function createUsersRouter({
  UserModel = User,
  GameModel = Game,
  RatingHistoryModel = RatingHistory,
} = {}) {
  const router = express.Router();

  // GET /api/v1/users/:username
  router.get(
    '/:username',
    asyncHandler(async (req, res) => {
      const { username } = req.params;
      const user = await UserModel.findOne({ username }).lean();
      if (!user) {
        throw new HttpError(404, 'NOT_FOUND', 'Player not found.');
      }

      const historyDocs = await RatingHistoryModel.find({ userId: user._id })
        .sort({ at: 1 })
        .limit(200)
        .lean();

      const ratingHistory = historyDocs.map((entry) => ({
        category: entry.category,
        rating: entry.rating,
        gameId: String(entry.gameId),
        date: entry.at ? new Date(entry.at).toISOString() : null,
      }));

      const serialized = serializeUser(user, { includeEmail: false });
      return sendSuccess(res, {
        user: {
          ...serialized,
          ratingHistory,
        },
      });
    })
  );

  // GET /api/v1/users/:username/games
  router.get(
    '/:username/games',
    asyncHandler(async (req, res) => {
      const { username } = req.params;
      const user = await UserModel.findOne({ username }).select('_id').lean();
      if (!user) {
        throw new HttpError(404, 'NOT_FOUND', 'Player not found.');
      }

      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const skip = (page - 1) * limit;

      const filter = {
        $or: [{ white: user._id }, { black: user._id }],
        status: { $in: [GAME_STATUSES.FINISHED, GAME_STATUSES.ABORTED, GAME_STATUSES.VOIDED] },
      };

      const [games, total] = await Promise.all([
        GameModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        GameModel.countDocuments(filter),
      ]);

      const userIds = new Set();
      for (const g of games) {
        if (g.white && g.white !== 'AI') userIds.add(String(g.white));
        if (g.black && g.black !== 'AI') userIds.add(String(g.black));
      }

      const users = userIds.size
        ? await UserModel.find({ _id: { $in: Array.from(userIds) } })
            .select('_id username ratings')
            .lean()
        : [];
      const usersById = new Map(users.map((u) => [String(u._id), u]));

      const items = games.map((g) =>
        serializeGameSummary(g, usersById, { forUserId: user._id })
      );
      const totalPages = Math.max(1, Math.ceil(total / limit));

      return sendSuccess(res, {
        games: items,
        items,
        page,
        limit,
        total,
        totalPages,
      });
    })
  );

  return router;
}

export function createLeaderboardRouter({ UserModel = User } = {}) {
  const router = express.Router();

  // GET /api/v1/leaderboard?category=blitz&page=1&limit=25
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const rawCat = String(req.query.category || 'blitz').toLowerCase();
      const category = ['bullet', 'blitz', 'rapid'].includes(rawCat) ? rawCat : 'blitz';
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
      const skip = (page - 1) * limit;

      const filter = { isBanned: { $ne: true } };
      const sortKey = `ratings.${category}`;
      const winsSortKey = `stats.${category}.wins`;

      const [users, total] = await Promise.all([
        UserModel.find(filter)
          .sort({ [sortKey]: -1, [winsSortKey]: -1, createdAt: 1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        UserModel.countDocuments(filter),
      ]);

      const players = users.map((u, idx) => {
        const serialized = serializeUser(u);
        const catStats = u.stats?.[category] || { wins: 0, losses: 0, draws: 0 };
        const wins = Number(catStats.wins || 0);
        const losses = Number(catStats.losses || 0);
        const draws = Number(catStats.draws || 0);
        const categoryGames = wins + losses + draws;
        const winRate =
          categoryGames > 0 ? Math.round((wins / categoryGames) * 1000) / 10 : 0;

        return {
          ...serialized,
          rank: skip + idx + 1,
          rating: u.ratings?.[category] ?? 1200,
          gamesPlayed: categoryGames,
          categoryStats: { wins, losses, draws, total: categoryGames, winRate },
        };
      });
      const totalPages = Math.max(1, Math.ceil(total / limit));

      return sendSuccess(res, {
        category,
        players,
        leaderboard: players,
        items: players,
        pagination: { page, limit, total, totalPages },
        page,
        limit,
        total,
        totalPages,
      });
    })
  );

  return router;
}
