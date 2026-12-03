import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { createRequireAuth, requireAdmin } from '../middleware/auth.middleware.js';
import { GAME_RESULTS, GAME_STATUSES, Game } from '../models/Game.js';
import { Report } from '../models/Report.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';
import { serializeUser } from '../utils/serializers.js';

const banSchema = z.object({
  banned: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

const voidSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const resolveReportSchema = z.object({
  status: z.enum(['pending', 'reviewed', 'dismissed', 'actioned']),
  resolutionNote: z.string().trim().max(1000).optional().default(''),
});

function getStatFieldForResult(result, color) {
  if (result === GAME_RESULTS.DRAW) return 'draws';
  if (
    (result === GAME_RESULTS.WHITE_WIN && color === 'w') ||
    (result === GAME_RESULTS.BLACK_WIN && color === 'b')
  ) {
    return 'wins';
  }
  return 'losses';
}

export function createAdminRouter({
  UserModel = User,
  GameModel = Game,
  ReportModel = Report,
  jwtSecret,
  getOnlineCount = () => 0,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  router.use(requireAuth, requireAdmin);

  // GET /api/v1/admin/stats
  router.get(
    '/stats',
    asyncHandler(async (_req, res) => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [totalUsers, liveGames, gamesToday, pendingReports] = await Promise.all([
        UserModel.countDocuments({}),
        GameModel.countDocuments({ status: GAME_STATUSES.ACTIVE }),
        GameModel.countDocuments({ createdAt: { $gte: startOfDay } }),
        ReportModel.countDocuments({ status: 'pending' }),
      ]);

      return sendSuccess(res, {
        stats: {
          onlineUsers: getOnlineCount(),
          liveGames,
          gamesToday,
          totalUsers,
          pendingReports,
        },
      });
    })
  );

  // GET /api/v1/admin/users
  router.get(
    '/users',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const skip = (page - 1) * limit;
      const search = String(req.query.search || '').trim();

      const filter = search
        ? {
            $or: [
              { username: { $regex: search, $options: 'i' } },
              { email: { $regex: search, $options: 'i' } },
            ],
          }
        : {};

      const [users, total] = await Promise.all([
        UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        UserModel.countDocuments(filter),
      ]);

      const items = users.map((u) => serializeUser(u, { includeEmail: true }));
      const totalPages = Math.max(1, Math.ceil(total / limit));

      return sendSuccess(res, {
        users: items,
        items,
        page,
        limit,
        total,
        totalPages,
      });
    })
  );

  const handleBan = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found.');
    }
    const { banned } = parseWithZod(banSchema, req.body);

    const updated = await UserModel.findByIdAndUpdate(
      id,
      { $set: { isBanned: banned } },
      { new: true }
    ).lean();

    if (!updated) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found.');
    }

    return sendSuccess(res, { user: serializeUser(updated, { includeEmail: true }) });
  });

  // PATCH /api/v1/admin/users/:id/ban and PATCH /api/v1/admin/users/:id
  router.patch('/users/:id/ban', handleBan);
  router.patch('/users/:id', handleBan);

  const handleVoidGame = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
    }
    parseWithZod(voidSchema, req.body || {});

    const game = await GameModel.findById(id).lean();
    if (!game) {
      throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
    }
    if (game.status !== GAME_STATUSES.FINISHED) {
      throw new HttpError(409, 'CONFLICT', 'Only finished games can be voided.');
    }

    const voided = await GameModel.findOneAndUpdate(
      { _id: id, status: GAME_STATUSES.FINISHED },
      { $set: { status: GAME_STATUSES.VOIDED } },
      { new: true }
    ).lean();

    if (!voided) {
      throw new HttpError(409, 'CONFLICT', 'Game was already modified.');
    }

    // Revert Elo deltas and W/L/D stats if human vs human
    const category = voided.timeControl?.category || 'blitz';
    const isHumanVsHuman = voided.white !== 'AI' && voided.black !== 'AI';
    if (isHumanVsHuman && voided.white && voided.black) {
      const wDelta = Number(voided.ratingDelta?.w || 0);
      const bDelta = Number(voided.ratingDelta?.b || 0);
      const wStat = voided.result ? getStatFieldForResult(voided.result, 'w') : null;
      const bStat = voided.result ? getStatFieldForResult(voided.result, 'b') : null;

      const wInc = {};
      const bInc = {};
      if (voided.rated && wDelta !== 0) wInc[`ratings.${category}`] = -wDelta;
      if (voided.rated && bDelta !== 0) bInc[`ratings.${category}`] = -bDelta;
      if (wStat) wInc[`stats.${category}.${wStat}`] = -1;
      if (bStat) bInc[`stats.${category}.${bStat}`] = -1;

      await Promise.all([
        Object.keys(wInc).length ? UserModel.updateOne({ _id: voided.white }, { $inc: wInc }) : null,
        Object.keys(bInc).length ? UserModel.updateOne({ _id: voided.black }, { $inc: bInc }) : null,
      ]);
    }

    return sendSuccess(res, {
      gameId: String(voided._id),
      status: voided.status,
      revertedDelta: voided.ratingDelta || null,
    });
  });

  // POST & PATCH /api/v1/admin/games/:id/void
  router.post('/games/:id/void', handleVoidGame);
  router.patch('/games/:id/void', handleVoidGame);

  // GET /api/v1/admin/reports
  router.get(
    '/reports',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const skip = (page - 1) * limit;
      const status = req.query.status ? String(req.query.status) : undefined;

      const filter = status ? { status } : {};
      const [reports, total] = await Promise.all([
        ReportModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        ReportModel.countDocuments(filter),
      ]);

      const userIds = new Set();
      for (const r of reports) {
        if (r.reporterId) userIds.add(String(r.reporterId));
        if (r.reportedId) userIds.add(String(r.reportedId));
      }
      const users = userIds.size
        ? await UserModel.find({ _id: { $in: Array.from(userIds) } })
            .select('_id username')
            .lean()
        : [];
      const namesById = new Map(users.map((u) => [String(u._id), u.username]));

      const items = reports.map((r) => ({
        id: String(r._id),
        _id: String(r._id),
        gameId: String(r.gameId),
        reporterId: String(r.reporterId),
        reporterUsername: namesById.get(String(r.reporterId)) || 'Unknown',
        reportedId: String(r.reportedId),
        reportedUsername: namesById.get(String(r.reportedId)) || 'Unknown',
        reason: r.reason,
        status: r.status,
        resolutionNote: r.resolutionNote || '',
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
      }));
      const totalPages = Math.max(1, Math.ceil(total / limit));

      return sendSuccess(res, {
        reports: items,
        items,
        page,
        limit,
        total,
        totalPages,
      });
    })
  );

  // PATCH /api/v1/admin/reports/:id
  router.patch(
    '/reports/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Report not found.');
      }

      const { status, resolutionNote } = parseWithZod(resolveReportSchema, req.body);
      const updated = await ReportModel.findByIdAndUpdate(
        id,
        {
          $set: {
            status,
            resolutionNote,
            reviewedBy: req.user._id,
          },
        },
        { new: true }
      ).lean();

      if (!updated) {
        throw new HttpError(404, 'NOT_FOUND', 'Report not found.');
      }

      return sendSuccess(res, { report: updated });
    })
  );

  return router;
}
