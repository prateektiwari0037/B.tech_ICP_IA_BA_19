import { Router } from 'express';
import { Chess } from 'chess.js';
import Game from '../models/Game.js';
import { applyMove } from '../../../../server/src/services/game.service.js';

const DEFAULT_TIME = { baseMs: 10 * 60 * 1000, incMs: 0, category: 'rapid' };
function parseTimeControl(value) {
  if (!value || value === 'untimed') return { baseMs: 24 * 60 * 60 * 1000, incMs: 0, category: 'rapid' };
  const match = /^(\d{1,3})\+(\d{1,2})$/.exec(value);
  if (!match) return DEFAULT_TIME;
  const baseMs = Number(match[1]) * 60_000; const incMs = Number(match[2]) * 1000;
  return { baseMs, incMs, category: baseMs <= 180_000 ? 'bullet' : baseMs <= 600_000 ? 'blitz' : 'rapid' };
}
export function createAiGameRouter({ requireAuth }) {
  if (typeof requireAuth !== 'function') throw new Error('createAiGameRouter requires existing JWT middleware.');
  const router = Router();
  router.post('/games/ai', requireAuth, async (req, res, next) => {
    try {
      const userId = req.user.id || req.user._id;
      const aiLevel = Math.max(1, Math.min(8, Number(req.body.aiLevel || 3)));
      const playerColor = req.body.playerColor === 'black' ? 'black' : 'white';
      const white = playerColor === 'white' ? userId : 'AI'; const black = playerColor === 'black' ? userId : 'AI';
      const timeControl = parseTimeControl(req.body.timeControl);
      const now = new Date();
      const game = await Game.create({ white, black, aiLevel, timeControl, rated: false, mode: 'AI', status: 'ACTIVE', clocks: { wMs: timeControl.baseMs, bMs: timeControl.baseMs, lastMoveAt: now }, startedAt: now, joinedPlayers: { w: true, b: true } });
      return res.status(201).json({ success: true, data: { game } });
    } catch (error) { return next(error); }
  });
  router.post('/games/ai/:gameId/moves', requireAuth, async (req, res, next) => {
    try {
      const { uci, moveNo, by } = req.body;
      const game = await Game.findById(req.params.gameId);
      if (!game || game.mode !== 'AI') return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'AI game not found.' } });
      const isAiMove = by === 'ai';
      const result = await applyMove(game._id, req.user.id || req.user._id, uci, Number(moveNo), undefined, { isAiMove });
      return res.json({ success: true, data: { move: result } });
    } catch (error) { return next(error); }
  });
  router.post('/games/ai/:gameId/finish', requireAuth, async (req, res, next) => {
    try {
      const game = await Game.findById(req.params.gameId);
      if (!game || game.mode !== 'AI') return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'AI game not found.' } });
      if (![String(game.white), String(game.black)].includes(String(req.user.id || req.user._id))) return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not a player in this game.' } });
      const chess = new Chess(game.fen);
      if (!chess.isGameOver()) return res.status(409).json({ success: false, error: { code: 'GAME_STILL_ACTIVE', message: 'The server does not detect a finished position.' } });
      // Game service normally finalizes on the accepted final move. This route is a safe idempotent read.
      const latest = await Game.findById(game._id);
      return res.json({ success: true, data: { game: latest } });
    } catch (error) { return next(error); }
  });
  return router;
}
