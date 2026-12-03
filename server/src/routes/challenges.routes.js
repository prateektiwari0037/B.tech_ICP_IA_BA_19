import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { CHALLENGE_STATUSES, Challenge } from '../models/Challenge.js';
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
  challengeTtlMs = env.challengeTtlMs,
  getIo = () => null,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  // GET /api/v1/challenges/:code (Inspect invite link before accepting)
  router.get(
    '/:code',
    asyncHandler(async (req, res) => {
      const { code } = req.params;
      let challenge = await ChallengeModel.findOne({ token: code }).lean();
      if (!challenge) {
        throw new HttpError(404, 'NOT_FOUND', 'Challenge invite not found.');
      }

      const now = new Date();
      if (
        challenge.status === CHALLENGE_STATUSES.WAITING &&
        challenge.expiresAt &&
        new Date(challenge.expiresAt).getTime() <= now.getTime()
      ) {
        challenge = await ChallengeModel.findByIdAndUpdate(
          challenge._id,
          { $set: { status: CHALLENGE_STATUSES.EXPIRED } },
          { new: true }
        ).lean();
      }

      const challenger = await UserModel.findById(challenge.from)
        .select('_id username ratings')
        .lean();
      const cat = challenge.timeControl?.category || 'blitz';

      return sendSuccess(res, {
        challenge: {
          id: String(challenge._id),
          code: challenge.token,
          gameId: String(challenge.gameId),
          status: challenge.status || CHALLENGE_STATUSES.WAITING,
          timeControl: challenge.timeControl,
          rated: Boolean(challenge.rated),
          colour: challenge.colour,
          from: {
            id: String(challenge.from),
            username: challenger?.username || 'Player',
            rating: challenger?.ratings?.[cat] ?? 1200,
          },
          expiresAt: challenge.expiresAt,
          createdAt: challenge.createdAt,
        },
      });
    })
  );

  // POST /api/v1/challenges
  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseWithZod(createChallengeSchema, req.body || {});
      const tc = TIME_CONTROLS[data.timeControl];
      const creatorColor = resolveCreatorColor(data.color ?? data.colour);
      const token = crypto.randomBytes(12).toString('hex');
      const expiresAt = new Date(Date.now() + challengeTtlMs);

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
        status: CHALLENGE_STATUSES.WAITING,
        expiresAt,
      });

      const gameId = String(game._id);
      const inviteUrl = `${clientUrl.replace(/\/+$/, '')}/challenge/${token}`;

      return sendSuccess(
        res,
        {
          challenge: {
            id: String(challenge._id),
            gameId,
            code: token,
            url: inviteUrl,
            inviteUrl,
            status: challenge.status,
            timeControl: tc,
            rated: Boolean(data.rated),
            colour: challenge.colour,
            expiresAt: expiresAt.toISOString(),
          },
          gameId,
        },
        201
      );
    })
  );

  // POST /api/v1/challenges/:code/accept
  router.post(
    '/:code/accept',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { code } = req.params;
      const now = new Date();
      const existing = await ChallengeModel.findOne({ token: code }).lean();
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', 'Challenge not found.');
      }

      if (String(existing.from) === String(req.user._id)) {
        throw new HttpError(
          400,
          'SELF_CHALLENGE',
          'You cannot accept your own challenge.'
        );
      }

      if (existing.status === CHALLENGE_STATUSES.CANCELLED) {
        throw new HttpError(409, 'CHALLENGE_CANCELLED', 'This challenge was cancelled.');
      }

      if (
        existing.status === CHALLENGE_STATUSES.EXPIRED ||
        (existing.expiresAt && new Date(existing.expiresAt).getTime() <= now.getTime())
      ) {
        await ChallengeModel.updateOne(
          { _id: existing._id, status: CHALLENGE_STATUSES.WAITING },
          { $set: { status: CHALLENGE_STATUSES.EXPIRED } }
        );
        throw new HttpError(410, 'CHALLENGE_EXPIRED', 'This challenge link has expired.');
      }

      if (existing.status === CHALLENGE_STATUSES.ACCEPTED) {
        throw new HttpError(
          409,
          'CHALLENGE_ACCEPTED',
          'This challenge has already been accepted.'
        );
      }

      // Atomic conditional state transition prevents concurrent double-acceptance race conditions.
      const accepted = await ChallengeModel.findOneAndUpdate(
        {
          _id: existing._id,
          status: CHALLENGE_STATUSES.WAITING,
          acceptedBy: null,
        },
        {
          $set: {
            status: CHALLENGE_STATUSES.ACCEPTED,
            acceptedBy: req.user._id,
            acceptedAt: now,
          },
        },
        { new: true }
      ).lean();

      if (!accepted) {
        throw new HttpError(
          409,
          'CHALLENGE_ACCEPTED',
          'This challenge is no longer available.'
        );
      }

      const game = await GameModel.findById(accepted.gameId);
      if (!game || game.status !== GAME_STATUSES.WAITING) {
        throw new HttpError(409, 'CONFLICT', 'Challenge game is no longer waiting.');
      }

      const seatField = !game.white ? 'white' : !game.black ? 'black' : null;
      if (!seatField) {
        throw new HttpError(409, 'CONFLICT', 'Challenge game already has two players.');
      }

      await GameModel.findByIdAndUpdate(game._id, {
        $set: { [seatField]: req.user._id },
      });

      const gameId = String(game._id);
      const io = getIo();
      if (io) {
        const payload = {
          code: accepted.token,
          gameId,
          acceptedBy: {
            id: String(req.user._id),
            username: req.user.username,
          },
        };
        io.to(`user:${String(accepted.from)}`).emit('challenge:accepted', payload);
        io.to(`user:${String(req.user._id)}`).emit('challenge:accepted', payload);
      }

      return sendSuccess(res, {
        gameId,
        code: accepted.token,
        status: CHALLENGE_STATUSES.ACCEPTED,
      });
    })
  );

  // POST /api/v1/challenges/:code/cancel
  router.post(
    '/:code/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { code } = req.params;
      const existing = await ChallengeModel.findOne({ token: code }).lean();
      if (!existing) {
        throw new HttpError(404, 'NOT_FOUND', 'Challenge not found.');
      }

      if (String(existing.from) !== String(req.user._id)) {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'Only the creator can cancel this challenge.'
        );
      }

      if (existing.status !== CHALLENGE_STATUSES.WAITING) {
        throw new HttpError(
          409,
          'CONFLICT',
          `Cannot cancel a challenge that is already ${existing.status}.`
        );
      }

      const now = new Date();
      const cancelled = await ChallengeModel.findOneAndUpdate(
        { _id: existing._id, status: CHALLENGE_STATUSES.WAITING },
        { $set: { status: CHALLENGE_STATUSES.CANCELLED, cancelledAt: now } },
        { new: true }
      ).lean();

      if (!cancelled) {
        throw new HttpError(409, 'CONFLICT', 'Challenge could not be cancelled.');
      }

      await GameModel.findOneAndUpdate(
        { _id: cancelled.gameId, status: GAME_STATUSES.WAITING },
        { $set: { status: GAME_STATUSES.ABORTED, endReason: 'ABORT', endedAt: now } }
      );

      return sendSuccess(res, {
        code: cancelled.token,
        status: CHALLENGE_STATUSES.CANCELLED,
      });
    })
  );

  return router;
}
