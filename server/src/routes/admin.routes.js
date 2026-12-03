import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { createRequireAuth, requireAdmin } from '../middleware/auth.middleware.js';
import { Analysis } from '../models/Analysis.js';
import { AuditLog } from '../models/AuditLog.js';
import { GAME_RESULTS, GAME_STATUSES, Game } from '../models/Game.js';
import { RatingHistory } from '../models/RatingHistory.js';
import { Report } from '../models/Report.js';
import { User } from '../models/User.js';
import { serializeAnalysis } from '../services/analysis.service.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';
import { serializeGameSummary, serializeUser } from '../utils/serializers.js';

const banSchema = z.object({
  banned: z.boolean(),
  reason: z.string().trim().max(500).optional().default(''),
});

const flagSchema = z.object({
  flagged: z.boolean(),
  reason: z.string().trim().max(500).optional().default(''),
});

const voidSchema = z.object({
  reason: z.string().trim().max(500).optional().default('Voided by administrator'),
});

const resolveReportSchema = z.object({
  status: z.enum(['pending', 'reviewed', 'resolved', 'dismissed', 'actioned']),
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

function isReplicaSetUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    msg.includes('Transaction numbers are only allowed on a replica set member') ||
    msg.includes('Transactions are not supported')
  );
}

export function createAdminRouter({
  UserModel = User,
  GameModel = Game,
  ReportModel = Report,
  RatingHistoryModel = RatingHistory,
  AnalysisModel = Analysis,
  AuditLogModel = AuditLog,
  jwtSecret,
  getOnlineCount = () => 0,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  router.use(requireAuth, requireAdmin);

  async function writeAudit({
    action,
    adminId,
    targetUserId = null,
    targetGameId = null,
    targetReportId = null,
    reason = '',
    metadata = {},
    session = null,
  }) {
    if (!AuditLogModel || typeof AuditLogModel.create !== 'function') return;
    const doc = {
      action,
      adminId,
      targetUserId,
      targetGameId,
      targetReportId,
      reason,
      metadata,
    };
    if (session) {
      await AuditLogModel.create([doc], { session });
    } else {
      await AuditLogModel.create(doc);
    }
  }

  // GET /api/v1/admin/stats
  router.get(
    '/stats',
    asyncHandler(async (_req, res) => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [
        totalUsers,
        bannedUsers,
        flaggedUsers,
        liveGames,
        completedGames,
        gamesToday,
        pendingReports,
      ] = await Promise.all([
        UserModel.countDocuments({}),
        UserModel.countDocuments({ isBanned: true }),
        UserModel.countDocuments({ flagged: true }),
        GameModel.countDocuments({ status: GAME_STATUSES.ACTIVE }),
        GameModel.countDocuments({ status: GAME_STATUSES.FINISHED }),
        GameModel.countDocuments({ createdAt: { $gte: startOfDay } }),
        ReportModel.countDocuments({ status: 'pending' }),
      ]);

      return sendSuccess(res, {
        stats: {
          onlineUsers: getOnlineCount(),
          liveGames,
          completedGames,
          gamesToday,
          totalUsers,
          bannedUsers,
          flaggedUsers,
          pendingReports,
        },
      });
    })
  );

  // GET /api/v1/admin/users?search=&filter=all|active|banned|flagged&page=1&limit=20
  router.get(
    '/users',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const skip = (page - 1) * limit;
      const search = String(req.query.search || '').trim();
      const filterMode = String(req.query.filter || 'all').toLowerCase();

      const filter = {};
      if (search) {
        filter.$or = [
          { username: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } },
        ];
      }
      if (filterMode === 'banned') filter.isBanned = true;
      else if (filterMode === 'active') filter.isBanned = { $ne: true };
      else if (filterMode === 'flagged') filter.flagged = true;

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
    const { banned, reason } = parseWithZod(banSchema, req.body);

    const target = await UserModel.findById(id).lean();
    if (!target) {
      throw new HttpError(404, 'NOT_FOUND', 'User not found.');
    }
    if (String(target.role || '').toUpperCase() === 'ADMIN') {
      throw new HttpError(403, 'FORBIDDEN', 'Cannot ban an administrator account.');
    }

    const updated = await UserModel.findByIdAndUpdate(
      id,
      { $set: { isBanned: banned } },
      { new: true }
    ).lean();

    await writeAudit({
      action: banned ? 'USER_BAN' : 'USER_UNBAN',
      adminId: req.user._id,
      targetUserId: updated._id,
      reason,
      metadata: { username: updated.username },
    });

    return sendSuccess(res, { user: serializeUser(updated, { includeEmail: true }) });
  });

  router.patch('/users/:id/ban', handleBan);
  router.patch('/users/:id', handleBan);

  // PATCH /api/v1/admin/users/:id/flag
  router.patch(
    '/users/:id/flag',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'User not found.');
      }
      const { flagged, reason } = parseWithZod(flagSchema, req.body);

      const updated = await UserModel.findByIdAndUpdate(
        id,
        { $set: { flagged } },
        { new: true }
      ).lean();

      if (!updated) {
        throw new HttpError(404, 'NOT_FOUND', 'User not found.');
      }

      await writeAudit({
        action: flagged ? 'USER_FLAG' : 'USER_UNFLAG',
        adminId: req.user._id,
        targetUserId: updated._id,
        reason,
        metadata: { username: updated.username },
      });

      return sendSuccess(res, { user: serializeUser(updated, { includeEmail: true }) });
    })
  );

  // GET /api/v1/admin/games?status=all|ACTIVE|FINISHED|VOIDED|ABORTED&page=1&limit=20
  router.get(
    '/games',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const skip = (page - 1) * limit;
      const rawStatus = String(req.query.status || 'all').toUpperCase();

      const filter = Object.values(GAME_STATUSES).includes(rawStatus)
        ? { status: rawStatus }
        : {};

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

      const items = games.map((g) => serializeGameSummary(g, usersById));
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

  // GET /api/v1/admin/games/:id (Full inspection including moves, ratings, and analysis)
  router.get(
    '/games/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const game = await GameModel.findById(id).lean();
      if (!game) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const userIds = [];
      if (game.white && game.white !== 'AI') userIds.push(game.white);
      if (game.black && game.black !== 'AI') userIds.push(game.black);
      const users = userIds.length
        ? await UserModel.find({ _id: { $in: userIds } })
            .select('_id username ratings isBanned flagged')
            .lean()
        : [];
      const usersById = new Map(users.map((u) => [String(u._id), u]));

      const analysisDoc = AnalysisModel
        ? await AnalysisModel.findOne({ gameId: game._id }).lean()
        : null;

      return sendSuccess(res, {
        game: {
          ...serializeGameSummary(game, usersById),
          moves: game.moves || [],
        },
        analysis: analysisDoc ? serializeAnalysis(analysisDoc) : null,
      });
    })
  );

  const handleVoidGame = asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
    }
    const { reason } = parseWithZod(voidSchema, req.body || {});

    async function executeVoid(session = null) {
      const sessionOpts = session ? { session } : {};
      const game = await GameModel.findById(id, null, sessionOpts).lean();
      if (!game) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }
      if (game.status === GAME_STATUSES.VOIDED) {
        throw new HttpError(409, 'ALREADY_VOIDED', 'This game has already been voided.');
      }
      if (game.status !== GAME_STATUSES.FINISHED) {
        throw new HttpError(409, 'CONFLICT', 'Only finished games can be voided.');
      }

      // Atomic conditional update prevents duplicate rating reversals under concurrent calls.
      const voided = await GameModel.findOneAndUpdate(
        { _id: id, status: GAME_STATUSES.FINISHED },
        { $set: { status: GAME_STATUSES.VOIDED } },
        { new: true, ...sessionOpts }
      ).lean();

      if (!voided) {
        throw new HttpError(409, 'ALREADY_VOIDED', 'Game was already voided or modified.');
      }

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
          Object.keys(wInc).length
            ? UserModel.updateOne({ _id: voided.white }, { $inc: wInc }, sessionOpts)
            : null,
          Object.keys(bInc).length
            ? UserModel.updateOne({ _id: voided.black }, { $inc: bInc }, sessionOpts)
            : null,
          RatingHistoryModel && typeof RatingHistoryModel.deleteMany === 'function'
            ? RatingHistoryModel.deleteMany({ gameId: voided._id }, sessionOpts)
            : null,
        ]);
      }

      await writeAudit({
        action: 'GAME_VOID',
        adminId: req.user._id,
        targetGameId: voided._id,
        reason,
        metadata: {
          ratingDelta: voided.ratingDelta || null,
          previousResult: voided.result || null,
        },
        session,
      });

      return voided;
    }

    let voided;
    if (mongoose.connection.readyState === 1) {
      let session = null;
      try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
          voided = await executeVoid(session);
        });
      } catch (err) {
        if (isReplicaSetUnsupportedError(err)) {
          voided = await executeVoid(null);
        } else {
          throw err;
        }
      } finally {
        if (session) await session.endSession();
      }
    } else {
      voided = await executeVoid(null);
    }

    return sendSuccess(res, {
      gameId: String(voided._id),
      status: voided.status,
      revertedDelta: voided.ratingDelta || null,
    });
  });

  router.post('/games/:id/void', handleVoidGame);
  router.patch('/games/:id/void', handleVoidGame);

  // GET /api/v1/admin/reports
  router.get(
    '/reports',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
      const skip = (page - 1) * limit;
      const rawStatus = req.query.status ? String(req.query.status) : 'pending';
      const filter = rawStatus === 'all' ? {} : { status: rawStatus };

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

      const actionMap = {
        reviewed: 'REPORT_REVIEWED',
        resolved: 'REPORT_RESOLVED',
        dismissed: 'REPORT_DISMISSED',
        actioned: 'REPORT_ACTIONED',
      };
      if (actionMap[status]) {
        await writeAudit({
          action: actionMap[status],
          adminId: req.user._id,
          targetUserId: updated.reportedId,
          targetGameId: updated.gameId,
          targetReportId: updated._id,
          reason: resolutionNote,
        });
      }

      return sendSuccess(res, { report: updated });
    })
  );

  // GET /api/v1/admin/audit-logs
  router.get(
    '/audit-logs',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const skip = (page - 1) * limit;

      const [logs, total] = await Promise.all([
        AuditLogModel.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        AuditLogModel.countDocuments({}),
      ]);

      const adminIds = Array.from(new Set(logs.map((l) => String(l.adminId)).filter(Boolean)));
      const admins = adminIds.length
        ? await UserModel.find({ _id: { $in: adminIds } })
            .select('_id username')
            .lean()
        : [];
      const adminNames = new Map(admins.map((a) => [String(a._id), a.username]));

      const items = logs.map((l) => ({
        id: String(l._id),
        action: l.action,
        adminId: String(l.adminId),
        adminUsername: adminNames.get(String(l.adminId)) || 'Admin',
        targetUserId: l.targetUserId ? String(l.targetUserId) : null,
        targetGameId: l.targetGameId ? String(l.targetGameId) : null,
        targetReportId: l.targetReportId ? String(l.targetReportId) : null,
        reason: l.reason || '',
        metadata: l.metadata || {},
        createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : null,
      }));

      return sendSuccess(res, {
        logs: items,
        items,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    })
  );

  return router;
}
