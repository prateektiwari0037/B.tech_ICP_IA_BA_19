import { Chess } from 'chess.js';
import Analysis from '../models/Analysis.js';
import Game from '../models/Game.js';

const thresholds = [0.05, 0.2, 0.5, 1, 2];
export function classifyLoss(loss) {
  if (!Number.isFinite(loss)) return 'unknown';
  const n = Math.max(0, loss);
  return n <= thresholds[0] ? 'best' : n <= thresholds[1] ? 'excellent' : n <= thresholds[2] ? 'good' : n <= thresholds[3] ? 'inaccuracy' : n <= thresholds[4] ? 'mistake' : 'blunder';
}
export function cpToWinPercent(cp) {
  const x = Math.max(-10000, Math.min(10000, Number(cp) || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * x)) - 1);
}
export function accuracyFromWinPercent(before, after) {
  const delta = Math.max(0, Number(before) - Number(after));
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * delta) - 3.1669));
}

export function reconstructPositions(game) {
  const chess = new Chess(game.initialFen);
  const positions = [{ ply: 0, fen: chess.fen(), turn: chess.turn(), san: null, uci: null }];
  for (let i = 0; i < game.moves.length; i += 1) {
    const move = game.moves[i];
    const applied = chess.move({ from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), promotion: move.uci[4] });
    if (!applied) throw new Error(`Stored move ${i + 1} is invalid; cannot analyse corrupted history.`);
    positions.push({ ply: i + 1, fen: chess.fen(), turn: chess.turn(), san: applied.san, uci: move.uci, color: move.by || (i % 2 === 0 ? 'w' : 'b') });
  }
  return positions;
}

/** Persist a completed client-worker analysis. Evaluations must originate from Stockfish. */
export async function saveCompletedAnalysis({ gameId, userId, moves, evaluations, AnalysisModel = Analysis, GameModel = Game }) {
  const game = await GameModel.findById(gameId);
  if (!game) { const e = new Error('Game not found.'); e.statusCode = 404; throw e; }
  const participant = String(game.white) === String(userId) || String(game.black) === String(userId);
  if (!participant) { const e = new Error('Only a player in this game can submit analysis.'); e.statusCode = 403; throw e; }
  if (game.status !== 'FINISHED') { const e = new Error('Only completed games can be analysed.'); e.statusCode = 409; throw e; }
  if (!Array.isArray(moves) || moves.length !== game.moves.length || !Array.isArray(evaluations) || evaluations.length !== moves.length + 1) {
    const e = new Error('Analysis payload does not match the stored game move history.'); e.statusCode = 400; throw e;
  }
  const record = await AnalysisModel.findOneAndUpdate(
    { gameId },
    { $set: { status: 'complete', progress: 100, moves, evaluations, completedAt: new Date(), error: null } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return record;
}

export async function getOrCreateAnalysis(gameId, AnalysisModel = Analysis) {
  return AnalysisModel.findOneAndUpdate({ gameId }, { $setOnInsert: { gameId, status: 'pending', progress: 0 } }, { upsert: true, new: true, setDefaultsOnInsert: true });
}
