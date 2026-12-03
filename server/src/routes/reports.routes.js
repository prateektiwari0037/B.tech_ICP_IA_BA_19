import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { Game } from '../models/Game.js';
import { Report } from '../models/Report.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';

const createReportSchema = z.object({
  gameId: z.string().trim().min(1),
  reportedUserId: z.string().trim().min(1).optional(),
  reportedId: z.string().trim().min(1).optional(),
  reason: z.string().trim().min(3, 'Please provide a reason.').max(1000),
});

export function createReportsRouter({
  ReportModel = Report,
  GameModel = Game,
  UserModel = User,
  jwtSecret,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseWithZod(createReportSchema, req.body);
      const targetUserId = data.reportedUserId || data.reportedId;
      if (!targetUserId || !mongoose.isValidObjectId(targetUserId)) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Valid reportedUserId is required.');
      }
      if (!mongoose.isValidObjectId(data.gameId)) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Valid gameId is required.');
      }

      const game = await GameModel.findById(data.gameId).select('_id').lean();
      if (!game) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const report = await ReportModel.create({
        reporterId: req.user._id,
        reportedId: targetUserId,
        gameId: game._id,
        reason: data.reason,
        status: 'pending',
      });

      return sendSuccess(res, { report }, 201, 'Report submitted.');
    })
  );

  return router;
}
