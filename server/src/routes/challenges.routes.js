import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { Challenge } from '../models/Challenge.js';
import { GAME_MODES, GAME_STATUSES, Game, STARTING_FEN } from '../models/Game.js';
import { User } from '../models/User.js';
import { TIME_CONTROLS } from '../services/matchmaking.service.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';

const createChallengeSchema = z.object({
  timeControl: z.enum(['1+0', '3+2', '5+0', '10+0']).default('5+0'),
  color: z.enum(['white', 'black', 'random', 'w', 'b']).optional(),
  colour: z.enum(['white', 'black', 'random', 'w', 'b']).optional(),
  rated: z.boolean().optional().default(true),
});

function resolveCreatorColor(raw) {
  const c = String(raw || 'random').toLowerCase();
  if (c === 'white' || c === 'w') return 'w';
  if (c === 'black' || c === 'b') return 'b';
  return Math.random() < 0.5 ? 'w' : 'b';
}

export function createChallengesRouter({
  ChallengeModel = Challenge,
  GameModel = Game,
  UserModel = User,
  jwtSecret,
  clientUrl = env.clientUrl,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseWithZod(createChallengeSchema, req.body || {});
      const tc = TIME_CONTROLS[data.timeControl];
      const creatorColor = resolveCreatorColor(data.color ?? data.colour);
      const token = crypto.randomBytes(8).toString('hex');

      const game = await GameModel.create({
        white: creatorColor === 'w' ? req.user._id : null,
        black: creatorColor === 'b' ? req.user._id : null,
        timeControl: tc,
        rated: Boolean(data.rated),
        mode: GAME_MODES.CHALLENGE,
        status: GAME_STATUSES.WAITING,
        fen: STARTING_FEN,
        initialFen: STARTING_FEN,
        turn: 'w',
        clocks: {
          wMs: tc.baseMs,
          bMs: tc.baseMs,
          lastMoveAt: null,
        },
      });

      const challenge = await ChallengeModel.create({
        from: req.user._id,
        token,
        gameId: game._id,
        timeControl: tc,
        rated: Boolean(data.rated),
        colour: creatorColor === 'w' ? 'white' : 'black',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      const gameId = String(game._id);
      const inviteUrl = `${clientUrl.replace(/\/+$/, '')}/game/${gameId}`;

      return sendSuccess(
        res,
        {
          challenge: {
            id: String(challenge._id),
            gameId,
            code: token,
            url: inviteUrl,
            inviteUrl,
            timeControl: tc,
            rated: Boolean(data.rated),
          },
          gameId,
        },
        201
      );
    })
  );

  router.post(
    '/:code/accept',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { code } = req.params;
      const challenge = await ChallengeModel.findOne({ token: code }).lean();
      if (!challenge) {
        throw new HttpError(404, 'NOT_FOUND', 'Challenge not found or expired.');
      }

      const game = await GameModel.findById(challenge.gameId);
      if (!game || game.status !== GAME_STATUSES.WAITING) {
        throw new HttpError(409, 'CONFLICT', 'Challenge is no longer available.');
      }

      const userId = String(req.user._id);
      if (String(game.white) !== userId && String(game.black) !== userId) {
        const seatField = !game.white ? 'white' : !game.black ? 'black' : null;
        if (!seatField) {
          throw new HttpError(409, 'CONFLICT', 'Challenge has already been accepted.');
        }
        await GameModel.findByIdAndUpdate(game._id, {
          $set: { [seatField]: req.user._id },
        });
        await ChallengeModel.findByIdAndUpdate(challenge._id, {
          $set: { acceptedBy: req.user._id },
        });
      }

      return sendSuccess(res, { gameId: String(game._id) });
    })
  );

  return router;
}
