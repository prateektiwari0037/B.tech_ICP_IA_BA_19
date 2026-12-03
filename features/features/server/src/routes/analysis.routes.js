import { Router } from 'express';
import Analysis from '../models/Analysis.js';
import Game from '../models/Game.js';
import { getOrCreateAnalysis, saveCompletedAnalysis } from '../services/analysis.service.js';
import { explainMoveFromAnalysis } from '../services/coach.service.js';

// Inject the project's existing JWT middleware; do not create a second auth system.
export function createAnalysisRouter({ requireAuth }) {
  if (typeof requireAuth !== 'function') throw new Error('createAnalysisRouter requires Member 2 requireAuth middleware.');
  const router = Router();
  router.get('/games/:gameId/analysis', requireAuth, async (req, res, next) => {
    try {
      const game = await Game.findById(req.params.gameId);
      if (!game) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Game not found.' } });
      const isPlayer = [String(game.white), String(game.black)].includes(String(req.user.id || req.user._id));
      if (!isPlayer) return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not a player in this game.' } });
      const analysis = await getOrCreateAnalysis(game._id);
      return res.json({ success: true, data: { analysis } });
    } catch (error) { return next(error); }
  });
  router.post('/games/:gameId/analysis', requireAuth, async (req, res, next) => {
    try {
      const analysis = await saveCompletedAnalysis({ gameId: req.params.gameId, userId: req.user.id || req.user._id, moves: req.body.moves, evaluations: req.body.evaluations });
      return res.json({ success: true, data: { analysis } });
    } catch (error) { return next(error); }
  });
  router.post('/coach/explain', requireAuth, async (req, res, next) => {
    try {
      const { gameId, ply } = req.body;
      const game = await Game.findById(gameId);
      if (!game) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Game not found.' } });
      if (![String(game.white), String(game.black)].includes(String(req.user.id || req.user._id))) return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not a player in this game.' } });
      const analysis = await Analysis.findOne({ gameId });
      if (!analysis || analysis.status !== 'complete') return res.status(409).json({ success: false, error: { code: 'ANALYSIS_PENDING', message: 'Complete engine analysis before requesting a coach explanation.' } });
      const explanation = await explainMoveFromAnalysis({ analysis, ply });
      return res.json({ success: true, data: { explanation } });
    } catch (error) { return next(error); }
  });
  return router;
}
