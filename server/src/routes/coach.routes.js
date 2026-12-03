import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { Analysis } from '../models/Analysis.js';
import { Game } from '../models/Game.js';
import { User } from '../models/User.js';
import { explainMoveWithCoach, teachChessWithCoach } from '../services/coach.service.js';
import { asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';

const explainSchema = z.object({
  gameId: z.string().trim().min(1),
  ply: z.number().int().positive(),
  retry: z.boolean().optional().default(false),
});

const teachSchema = z.object({
  question: z.string().trim().min(1).max(500),
  fen: z.string().trim().max(150).optional(),
  topic: z.string().trim().max(60).optional().default('general'),
  skillLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional().default('beginner'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().max(400),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

export function createCoachRouter({
  GameModel = Game,
  AnalysisModel = Analysis,
  UserModel = User,
  jwtSecret,
  provider,
  apiKey,
  model,
  fetchImpl,
  enableRateLimit = true,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });
  const tutorLimiter = enableRateLimit
    ? rateLimit({
        windowMs: 60 * 1000,
        max: 25,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many AI Coach questions. Please wait a moment and try again.',
          },
        },
      })
    : (_req, _res, next) => next();

  router.post(
    '/explain',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { gameId, ply, retry } = parseWithZod(explainSchema, req.body);

      const explanation = await explainMoveWithCoach({
        gameId,
        ply,
        forceRetry: retry,
        GameModel,
        AnalysisModel,
        ...(provider !== undefined ? { provider } : {}),
        ...(apiKey !== undefined ? { apiKey } : {}),
        ...(model !== undefined ? { model } : {}),
        ...(fetchImpl ? { fetchImpl } : {}),
      });

      return sendSuccess(res, { explanation });
    })
  );

  // Public interactive AI Chess Tutor endpoint for any user learning chess
  router.post(
    '/teach',
    tutorLimiter,
    asyncHandler(async (req, res) => {
      const { question, fen, topic, skillLevel, history } = parseWithZod(
        teachSchema,
        req.body
      );

      const reply = await teachChessWithCoach({
        question,
        fen,
        topic,
        skillLevel,
        history,
        ...(provider !== undefined ? { provider } : {}),
        ...(apiKey !== undefined ? { apiKey } : {}),
        ...(model !== undefined ? { model } : {}),
        ...(fetchImpl ? { fetchImpl } : {}),
      });

      return sendSuccess(res, { reply });
    })
  );

  return router;
}
