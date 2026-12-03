import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import { Analysis } from '../models/Analysis.js';
import { Chat } from '../models/Chat.js';
import {
  END_REASONS,
  GAME_MODES,
  GAME_RESULTS,
  GAME_STATUSES,
  Game,
  STARTING_FEN,
} from '../models/Game.js';
import { User } from '../models/User.js';
import { applyMove } from '../services/game.service.js';
import { fetchFullGameSnapshot } from '../services/gameState.service.js';
import { TIME_CONTROLS } from '../services/matchmaking.service.js';
import { finalizeGameWithRatings } from '../services/rating.service.js';
import { reconstructChessGame } from '../utils/chessHelpers.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';
import { serializeGameSummary } from '../utils/serializers.js';
import { GameError } from '../utils/socketErrors.js';

const createAiGameSchema = z.object({
  level: z.number().int().min(1).max(8).optional(),
  difficulty: z.number().int().min(1).max(8).optional(),
  color: z.enum(['white', 'black', 'random', 'w', 'b']).optional(),
  colour: z.enum(['white', 'black', 'random', 'w', 'b']).optional(),
  timeControl: z.enum(['1+0', '3+2', '5+0', '10+0']).optional().default('10+0'),
});

const aiMoveSchema = z.object({
  uci: z.string().trim().min(4).max(5),
  moveNo: z.number().int().positive().optional(),
  promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
  by: z.enum(['w', 'b', 'human', 'ai', 'AI']).optional(),
  isAiMove: z.boolean().optional(),
});

const finishAiSchema = z.object({
  winner: z.enum(['white', 'black', 'draw', '1-0', '0-1', '½-½', '1/2-1/2']).optional(),
  reason: z.string().trim().optional(),
});

const saveAnalysisSchema = z.object({
  depth: z.number().int().min(1).max(40).optional().default(12),
  evals: z.array(z.any()).default([]),
  classifications: z.array(z.any()).default([]),
  accuracy: z
    .object({
      w: z.number().optional(),
      b: z.number().optional(),
      white: z.number().optional(),
      black: z.number().optional(),
    })
    .optional(),
});

function resolveHumanColor(rawColor) {
  const c = String(rawColor || 'random').toLowerCase();
  if (c === 'white' || c === 'w') return 'w';
  if (c === 'black' || c === 'b') return 'b';
  return Math.random() < 0.5 ? 'w' : 'b';
}

export function createGamesRouter({
  GameModel = Game,
  UserModel = User,
  ChatModel = Chat,
  AnalysisModel = Analysis,
  jwtSecret,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  // GET /api/v1/games/live
  router.get(
    '/live',
    asyncHandler(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const skip = (page - 1) * limit;

      const filter = { status: GAME_STATUSES.ACTIVE };
      const [games, total] = await Promise.all([
        GameModel.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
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

  // GET /api/v1/games/:id
  router.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const snapshot = await fetchFullGameSnapshot(id, {
        GameModel,
        UserModel,
        ChatModel,
        isSpectator: false,
      });
      if (!snapshot) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      return sendSuccess(res, snapshot);
    })
  );

  // GET /api/v1/games/:id/pgn
  router.get(
    '/:id/pgn',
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
            .select('_id username')
            .lean()
        : [];
      const usersById = new Map(users.map((u) => [String(u._id), u.username]));

      const whiteName =
        game.white === 'AI'
          ? `Stockfish AI (Lvl ${game.aiLevel || 1})`
          : usersById.get(String(game.white)) || 'White';
      const blackName =
        game.black === 'AI'
          ? `Stockfish AI (Lvl ${game.aiLevel || 1})`
          : usersById.get(String(game.black)) || 'Black';

      const chess = reconstructChessGame(game);
      chess.header(
        'Event',
        `Online Chess Arena (${game.mode || 'MATCHMAKING'})`,
        'White',
        whiteName,
        'Black',
        blackName,
        'Result',
        game.result || '*'
      );
      const pgn = chess.pgn();

      res.setHeader('Content-Type', 'application/x-chess-pgn; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="chess-arena-${id}.pgn"`);
      return res.status(200).send(pgn);
    })
  );

  // POST /api/v1/games/ai
  router.post(
    '/ai',
    requireAuth,
    asyncHandler(async (req, res) => {
      const data = parseWithZod(createAiGameSchema, req.body || {});
      const aiLevel = data.level ?? data.difficulty ?? 3;
      const humanColor = resolveHumanColor(data.color ?? data.colour);
      const tc = TIME_CONTROLS[data.timeControl] || TIME_CONTROLS['10+0'];
      const now = new Date();

      const game = await GameModel.create({
        white: humanColor === 'w' ? req.user._id : 'AI',
        black: humanColor === 'b' ? req.user._id : 'AI',
        aiLevel,
        timeControl: tc,
        rated: false,
        mode: GAME_MODES.AI,
        status: GAME_STATUSES.ACTIVE,
        fen: STARTING_FEN,
        initialFen: STARTING_FEN,
        turn: 'w',
        clocks: {
          wMs: tc.baseMs,
          bMs: tc.baseMs,
          lastMoveAt: null,
        },
        joinedPlayers: { w: true, b: true },
        startedAt: now,
      });

      const snapshot = await fetchFullGameSnapshot(game._id, {
        GameModel,
        UserModel,
        ChatModel,
      });
      return sendSuccess(res, snapshot, 201, 'AI game created.');
    })
  );

  // POST /api/v1/games/ai/:id/moves
  router.post(
    '/ai/:id/moves',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const data = parseWithZod(aiMoveSchema, req.body);
      const game = await GameModel.findById(id).lean();
      if (!game || game.mode !== GAME_MODES.AI) {
        throw new HttpError(404, 'NOT_FOUND', 'AI game not found.');
      }

      // Ensure caller is the human participant in this AI game.
      const callerId = String(req.user._id);
      if (String(game.white) !== callerId && String(game.black) !== callerId) {
        throw new HttpError(403, 'FORBIDDEN', 'You are not a player in this AI game.');
      }

      const expectedMoveNo = data.moveNo ?? game.moves.length + 1;
      const activeSeat = game.turn === 'w' ? game.white : game.black;
      const isAiMove = Boolean(data.isAiMove) || activeSeat === 'AI';

      try {
        const outcome = await applyMove(
          id,
          isAiMove ? null : req.user._id,
          data.uci,
          expectedMoveNo,
          data.promotion,
          {
            isAiMove,
            GameModel,
            UserModel,
          }
        );

        return sendSuccess(res, {
          accepted: outcome.accepted,
          move: outcome.moveEvent,
          gameOver: outcome.gameOver,
        });
      } catch (err) {
        if (err instanceof GameError) {
          const status = err.code === 'GAME_NOT_FOUND' ? 404 : 400;
          throw new HttpError(status, err.code, err.message);
        }
        throw err;
      }
    })
  );

  // POST /api/v1/games/ai/:id/finish
  router.post(
    '/ai/:id/finish',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const data = parseWithZod(finishAiSchema, req.body || {});
      const game = await GameModel.findById(id).lean();
      if (!game || game.mode !== GAME_MODES.AI) {
        throw new HttpError(404, 'NOT_FOUND', 'AI game not found.');
      }

      const callerId = String(req.user._id);
      if (String(game.white) !== callerId && String(game.black) !== callerId) {
        throw new HttpError(403, 'FORBIDDEN', 'You are not a player in this AI game.');
      }

      if (game.status !== GAME_STATUSES.ACTIVE) {
        return sendSuccess(res, { status: game.status, result: game.result });
      }

      let result = GAME_RESULTS.DRAW;
      if (data.winner === 'white' || data.winner === '1-0') {
        result = GAME_RESULTS.WHITE_WIN;
      } else if (data.winner === 'black' || data.winner === '0-1') {
        result = GAME_RESULTS.BLACK_WIN;
      }

      const reasonUpper = String(data.reason || 'RESIGN').toUpperCase();
      const endReason = Object.values(END_REASONS).includes(reasonUpper)
        ? reasonUpper
        : END_REASONS.RESIGN;

      const outcome = await finalizeGameWithRatings({
        gameId: game._id,
        result,
        endReason,
        GameModel,
        UserModel,
      });

      return sendSuccess(res, {
        status: outcome.game?.status || GAME_STATUSES.FINISHED,
        result: outcome.game?.result || result,
        endReason: outcome.game?.endReason || endReason,
      });
    })
  );

  // GET /api/v1/games/:id/analysis
  router.get(
    '/:id/analysis',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const analysis = await AnalysisModel.findOne({ gameId: id }).lean();
      if (!analysis) {
        throw new HttpError(404, 'NOT_FOUND', 'Analysis not yet computed for this game.');
      }

      return sendSuccess(res, {
        status: 'completed',
        gameId: String(analysis.gameId),
        depth: analysis.depth,
        evals: analysis.evals,
        classifications: analysis.classifications,
        accuracy: {
          w: analysis.accuracy?.w ?? 0,
          b: analysis.accuracy?.b ?? 0,
          white: analysis.accuracy?.w ?? 0,
          black: analysis.accuracy?.b ?? 0,
        },
        createdAt: analysis.createdAt,
      });
    })
  );

  // POST /api/v1/games/:id/analysis
  router.post(
    '/:id/analysis',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const game = await GameModel.findById(id).select('_id status').lean();
      if (!game) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }

      const existing = await AnalysisModel.findOne({ gameId: id }).lean();
      if (existing) {
        return sendSuccess(res, existing);
      }

      const data = parseWithZod(saveAnalysisSchema, req.body || {});
      const accuracyW = data.accuracy?.w ?? data.accuracy?.white ?? 0;
      const accuracyB = data.accuracy?.b ?? data.accuracy?.black ?? 0;

      const created = await AnalysisModel.create({
        gameId: id,
        depth: data.depth,
        evals: data.evals,
        classifications: data.classifications,
        accuracy: { w: accuracyW, b: accuracyB },
      });

      return sendSuccess(res, created, 201);
    })
  );

  return router;
}
