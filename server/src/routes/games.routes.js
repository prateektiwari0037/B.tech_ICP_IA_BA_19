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
import {
  getCachedAnalysis,
  requestServerAnalysis,
  saveClientAnalysis,
} from '../services/analysis.service.js';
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
  timeControl: z
    .enum(['untimed', '1+0', '3+2', '5+0', '10+0'])
    .optional()
    .default('untimed'),
  rated: z.boolean().optional(),
});

const aiMoveSchema = z.object({
  uci: z.string().trim().min(4).max(5),
  san: z.string().trim().optional(),
  fen: z.string().trim().optional(),
  moveNo: z.number().int().positive().optional(),
  promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
  by: z.enum(['w', 'b', 'human', 'player', 'ai', 'AI']).optional(),
  isAiMove: z.boolean().optional(),
});

const finishAiSchema = z.object({
  winner: z.enum(['white', 'black', 'draw', '1-0', '0-1', '½-½', '1/2-1/2']).optional(),
  reason: z.string().trim().optional(),
});

const saveAnalysisSchema = z.object({
  engineVersion: z.string().trim().optional(),
  depth: z.number().int().min(1).max(40).optional().default(12),
  evals: z.array(z.any()).optional(),
  evaluations: z.array(z.any()).optional(),
  moves: z.array(z.any()).optional(),
  classifications: z.array(z.any()).optional(),
  accuracy: z
    .object({
      w: z.number().optional(),
      b: z.number().optional(),
      white: z.number().optional(),
      black: z.number().optional(),
    })
    .optional(),
  retry: z.boolean().optional(),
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
  getViewerCount = () => 0,
  analysisSessionFactory,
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

      const items = games.map((g) => ({
        ...serializeGameSummary(g, usersById),
        spectatorCount: Number(getViewerCount(String(g._id)) || 0),
      }));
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
      const tc =
        data.timeControl === 'untimed'
          ? { baseMs: 0, incMs: 0, category: 'rapid' }
          : TIME_CONTROLS[data.timeControl] || TIME_CONTROLS['10+0'];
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
      return sendSuccess(
        res,
        {
          ...snapshot,
          playerColor: humanColor === 'w' ? 'white' : 'black',
        },
        201,
        'AI game created.'
      );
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
      const isAiMove =
        Boolean(data.isAiMove) ||
        String(data.by || '').toLowerCase() === 'ai' ||
        activeSeat === 'AI';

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
      const reasonAliasMap = {
        RESIGNATION: END_REASONS.RESIGN,
        'THREEFOLD REPETITION': END_REASONS.REPETITION,
        'INSUFFICIENT MATERIAL': END_REASONS.INSUFFICIENT,
        '50-MOVE RULE': END_REASONS.FIFTY_MOVE,
        DRAW: END_REASONS.AGREEMENT,
      };
      const endReason =
        reasonAliasMap[reasonUpper] ||
        (Object.values(END_REASONS).includes(reasonUpper)
          ? reasonUpper
          : END_REASONS.RESIGN);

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

      const game = await GameModel.findById(id).select('_id status').lean();
      if (!game) {
        throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
      }
      if (game.status !== GAME_STATUSES.FINISHED) {
        throw new HttpError(
          409,
          'GAME_NOT_FINISHED',
          'Analysis is unavailable while the game is still in progress.'
        );
      }

      const analysis = await getCachedAnalysis(id, { AnalysisModel });
      if (!analysis) {
        throw new HttpError(404, 'NOT_FOUND', 'Analysis not yet computed for this game.');
      }

      return sendSuccess(res, analysis);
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

      const data = parseWithZod(saveAnalysisSchema, req.body || {});
      const hasClientEvals =
        (Array.isArray(data.evaluations) && data.evaluations.length > 0) ||
        (Array.isArray(data.evals) && data.evals.length > 0);

      if (hasClientEvals) {
        const saved = await saveClientAnalysis({
          gameId: id,
          payload: data,
          GameModel,
          AnalysisModel,
        });
        return sendSuccess(res, saved, 201);
      }

      const analysis = await requestServerAnalysis({
        gameId: id,
        forceRetry: Boolean(data.retry),
        depth: data.depth,
        GameModel,
        AnalysisModel,
        ...(analysisSessionFactory ? { sessionFactory: analysisSessionFactory } : {}),
      });

      const statusCode = analysis.status === 'complete' ? 200 : 202;
      return sendSuccess(res, analysis, statusCode);
    })
  );

  return router;
}
