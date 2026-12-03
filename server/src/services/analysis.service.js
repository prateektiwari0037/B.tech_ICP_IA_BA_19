import { Chess } from 'chess.js';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ANALYSIS_STATUSES, Analysis } from '../models/Analysis.js';
import { GAME_STATUSES, Game, STARTING_FEN } from '../models/Game.js';
import { HttpError } from '../utils/httpErrors.js';
import { createServerStockfishSession } from './stockfishEngine.service.js';

const THRESHOLDS = [0.05, 0.2, 0.5, 1.0, 2.0];

// Deduplicates concurrent server analysis jobs per gameId.
const activeAnalysisJobs = new Map();

export function classifyLoss(lossPawns) {
  if (!Number.isFinite(lossPawns)) return 'good';
  const n = Math.max(0, lossPawns);
  if (n <= THRESHOLDS[0]) return 'best';
  if (n <= THRESHOLDS[1]) return 'excellent';
  if (n <= THRESHOLDS[2]) return 'good';
  if (n <= THRESHOLDS[3]) return 'inaccuracy';
  if (n <= THRESHOLDS[4]) return 'mistake';
  return 'blunder';
}

export function cpToWinPercent(cp) {
  const x = Math.max(-10000, Math.min(10000, Number(cp) || 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * x)) - 1);
}

export function accuracyFromWinPercent(before, after) {
  const delta = Math.max(0, Number(before) - Number(after));
  const val = 103.1668 * Math.exp(-0.04354 * delta) - 3.1669;
  return Math.max(0, Math.min(100, Number.isFinite(val) ? val : 0));
}

export function uciToSan(fen, uci) {
  if (!uci || uci.length < 4) return '';
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    return move?.san || '';
  } catch {
    return '';
  }
}

export function reconstructGamePositions(game) {
  const chess = new Chess(game?.initialFen || STARTING_FEN);
  const positions = [
    {
      ply: 0,
      fen: chess.fen(),
      turn: chess.turn(),
      san: null,
      uci: null,
    },
  ];

  const moves = Array.isArray(game?.moves) ? game.moves : [];
  for (let i = 0; i < moves.length; i += 1) {
    const m = moves[i];
    const uci = m?.uci ? String(m.uci).trim() : '';
    let applied = null;
    if (uci.length >= 4) {
      try {
        applied = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4],
        });
      } catch {
        applied = null;
      }
    }
    if (!applied && m?.san) {
      applied = chess.move(m.san);
    }
    if (!applied) {
      throw new HttpError(
        400,
        'CORRUPTED_GAME',
        `Invalid stored move at ply ${i + 1}.`
      );
    }

    positions.push({
      ply: i + 1,
      fen: chess.fen(),
      turn: chess.turn(),
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion || ''}`,
      color: m.by || applied.color,
      fenBefore: positions[i].fen,
    });
  }

  return positions;
}

export function buildMovesAndAccuracyFromEvals(positions, evaluations, depth = 10) {
  const analyzedMoves = [];
  const wAcc = [];
  const bAcc = [];

  const evalToWhiteCp = (ev, turnAtPos) => {
    if (ev.cp !== null && ev.cp !== undefined) return ev.cp;
    if (ev.mate === 0) return turnAtPos === 'w' ? -10000 : 10000;
    return ev.mate > 0 ? 10000 : -10000;
  };

  for (let i = 1; i < positions.length; i += 1) {
    const pos = positions[i];
    const prevPos = positions[i - 1];
    const before = evaluations[i - 1];
    const after = evaluations[i];
    const sideSign = pos.color === 'w' ? 1 : -1;

    const beforeCp = evalToWhiteCp(before, prevPos.turn);
    const afterCp = evalToWhiteCp(after, pos.turn);

    const isBest = Boolean(before.bestUci && pos.uci === before.bestUci);
    const lossPawns = isBest
      ? 0
      : Math.max(0, ((beforeCp - afterCp) * sideSign) / 100);
    const classification = classifyLoss(lossPawns);
    const acc = accuracyFromWinPercent(
      cpToWinPercent(beforeCp * sideSign),
      cpToWinPercent(afterCp * sideSign)
    );

    if (pos.color === 'w') wAcc.push(acc);
    else bAcc.push(acc);

    analyzedMoves.push({
      ply: pos.ply,
      san: pos.san,
      uci: pos.uci,
      color: pos.color,
      fenBefore: pos.fenBefore,
      fenAfter: pos.fen,
      evalBeforeCp: before.cp,
      evalAfterCp: after.cp,
      mateBefore: before.mate,
      mateAfter: after.mate,
      cpLoss: Math.round(lossPawns * 100),
      classification,
      bestMoveUci: before.bestUci || '',
      bestMoveSan: before.bestSan || uciToSan(pos.fenBefore, before.bestUci),
      pv: Array.isArray(before.pv) ? before.pv : [],
      depth: before.depth || depth,
      accuracy: Math.round(acc * 10) / 10,
    });
  }

  const avg = (arr) =>
    arr.length
      ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10
      : 0;

  return {
    moves: analyzedMoves,
    classifications: analyzedMoves.map((m) => m.classification),
    accuracy: {
      w: avg(wAcc),
      b: avg(bAcc),
    },
  };
}

/**
 * Serialize Analysis document into a unified shape compatible with PS-02 & Review UI.
 */
export function serializeAnalysis(doc) {
  if (!doc) return null;
  const rawStatus = String(doc.status || ANALYSIS_STATUSES.PENDING).toUpperCase();
  const uiStatus =
    rawStatus === ANALYSIS_STATUSES.COMPLETED
      ? 'complete'
      : rawStatus === ANALYSIS_STATUSES.FAILED
        ? 'failed'
        : rawStatus === ANALYSIS_STATUSES.PROCESSING
          ? 'processing'
          : 'pending';

  const evals = (doc.evals || []).map((e) => ({
    ...e,
    evalCp: e.cp ?? null,
  }));
  const moves = (doc.moves || []).map((m) => ({
    ...m,
    evalCp: m.evalAfterCp ?? null,
    mate: m.mateAfter ?? null,
    from: m.uci ? m.uci.slice(0, 2) : undefined,
    to: m.uci ? m.uci.slice(2, 4) : undefined,
  }));

  return {
    id: String(doc._id),
    gameId: String(doc.gameId),
    engineVersion: doc.engineVersion || 'Stockfish WASM',
    depth: doc.depth || 12,
    status: uiStatus,
    rawStatus,
    progress: doc.progress ?? (uiStatus === 'complete' ? 100 : 0),
    error: doc.error || null,
    evals,
    evaluations: evals,
    moves,
    classifications: doc.classifications || moves.map((m) => m.classification),
    accuracy: {
      w: doc.accuracy?.w ?? 0,
      b: doc.accuracy?.b ?? 0,
      white: doc.accuracy?.w ?? 0,
      black: doc.accuracy?.b ?? 0,
    },
    coachExplanations: Array.isArray(doc.coachExplanations)
      ? doc.coachExplanations.filter((item) => item?.source === 'llm' || !env.aiApiKey)
      : [],
    startedAt: doc.startedAt || null,
    completedAt: doc.completedAt || null,
    createdAt: doc.createdAt || null,
  };
}

export async function getCachedAnalysis(gameId, { AnalysisModel = Analysis } = {}) {
  if (!mongoose.isValidObjectId(gameId)) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }
  const doc = await AnalysisModel.findOne({ gameId }).lean();
  if (!doc) return null;
  return serializeAnalysis(doc);
}

/**
 * Save genuine client-worker Stockfish evaluations after server-side chess.js verification.
 */
export async function saveClientAnalysis({
  gameId,
  payload,
  GameModel = Game,
  AnalysisModel = Analysis,
}) {
  if (!mongoose.isValidObjectId(gameId)) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }
  const game = await GameModel.findById(gameId).lean();
  if (!game) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }
  if (game.status !== GAME_STATUSES.FINISHED) {
    throw new HttpError(
      409,
      'GAME_NOT_FINISHED',
      'Analysis is only allowed for completed games.'
    );
  }

  const existing = await AnalysisModel.findOne({ gameId }).lean();
  if (existing && existing.status === ANALYSIS_STATUSES.COMPLETED) {
    return serializeAnalysis(existing);
  }

  const positions = reconstructGamePositions(game);
  const rawEvals = payload?.evaluations || payload?.evals || [];
  if (!Array.isArray(rawEvals) || rawEvals.length !== positions.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Expected ${positions.length} position evaluations matching the game move history.`
    );
  }

  const normalizedEvals = positions.map((pos, idx) => {
    const item = rawEvals[idx] || {};
    const bestUci = String(item.bestUci || item.bestMoveUci || '').trim();
    return {
      ply: pos.ply,
      fen: pos.fen,
      cp: item.cp === null || item.cp === undefined ? null : Number(item.cp),
      mate: item.mate === null || item.mate === undefined ? null : Number(item.mate),
      bestUci,
      bestSan: item.bestSan || uciToSan(pos.fen, bestUci),
      pv: Array.isArray(item.pv) ? item.pv.map(String) : [],
      depth: Number(item.depth || payload?.depth || 12),
    };
  });

  const depth = Number(payload?.depth || 12);
  const { moves, classifications, accuracy } = buildMovesAndAccuracyFromEvals(
    positions,
    normalizedEvals,
    depth
  );

  const saved = await AnalysisModel.findOneAndUpdate(
    { gameId },
    {
      $set: {
        engineVersion: payload?.engineVersion || 'Stockfish 19 Lite WASM',
        depth,
        status: ANALYSIS_STATUSES.COMPLETED,
        progress: 100,
        error: null,
        evals: normalizedEvals,
        moves,
        classifications,
        accuracy,
        completedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  ).lean();

  return serializeAnalysis(saved);
}

/**
 * Trigger or return cached/in-progress server-side Stockfish analysis.
 * Deduplicates simultaneous requests per gameId and supports retrying FAILED jobs.
 */
export async function requestServerAnalysis({
  gameId,
  forceRetry = false,
  depth = env.analysisDepth,
  GameModel = Game,
  AnalysisModel = Analysis,
  sessionFactory = createServerStockfishSession,
}) {
  if (!mongoose.isValidObjectId(gameId)) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }
  const game = await GameModel.findById(gameId).lean();
  if (!game) {
    throw new HttpError(404, 'NOT_FOUND', 'Game not found.');
  }
  if (game.status !== GAME_STATUSES.FINISHED) {
    throw new HttpError(
      409,
      'GAME_NOT_FINISHED',
      'AI game analysis is blocked until the game is finished.'
    );
  }

  const key = String(gameId);
  const existing = await AnalysisModel.findOne({ gameId }).lean();
  if (existing) {
    if (existing.status === ANALYSIS_STATUSES.COMPLETED) {
      return serializeAnalysis(existing);
    }
    if (
      (existing.status === ANALYSIS_STATUSES.PENDING ||
        existing.status === ANALYSIS_STATUSES.PROCESSING) &&
      activeAnalysisJobs.has(key)
    ) {
      return serializeAnalysis(existing);
    }
    if (existing.status === ANALYSIS_STATUSES.FAILED && !forceRetry) {
      return serializeAnalysis(existing);
    }
  }

  // Create or reset record atomically to PROCESSING
  const record = await AnalysisModel.findOneAndUpdate(
    {
      gameId,
      status: { $ne: ANALYSIS_STATUSES.COMPLETED },
    },
    {
      $set: {
        depth,
        status: ANALYSIS_STATUSES.PROCESSING,
        progress: 5,
        error: null,
        startedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  ).lean();

  if (record?.status === ANALYSIS_STATUSES.COMPLETED) {
    return serializeAnalysis(record);
  }

  if (!activeAnalysisJobs.has(key)) {
    const jobPromise = (async () => {
      const engine = sessionFactory();
      try {
        const positions = reconstructGamePositions(game);
        const evaluations = [];

        for (let i = 0; i < positions.length; i += 1) {
          const pos = positions[i];
          const res = await engine.evaluatePosition({
            fen: pos.fen,
            depth,
            movetimeMs: 1200,
          });
          const sign = pos.turn === 'w' ? 1 : -1;
          const cp =
            res.cp === null || res.cp === undefined ? null : Number(res.cp) * sign;
          const mate =
            res.mate === null || res.mate === undefined
              ? null
              : Number(res.mate) * sign;

          evaluations.push({
            ply: pos.ply,
            fen: pos.fen,
            cp,
            mate,
            bestUci: res.bestUci || '',
            bestSan: uciToSan(pos.fen, res.bestUci),
            pv: res.pv || [],
            depth: res.depth || depth,
          });

          const progress = Math.min(
            95,
            Math.max(5, Math.round(((i + 1) / positions.length) * 90))
          );
          await AnalysisModel.updateOne(
            { gameId },
            { $set: { progress, engineVersion: engine.getEngineVersion() } }
          );
        }

        const { moves, classifications, accuracy } = buildMovesAndAccuracyFromEvals(
          positions,
          evaluations,
          depth
        );

        await AnalysisModel.updateOne(
          { gameId },
          {
            $set: {
              engineVersion: engine.getEngineVersion(),
              depth,
              status: ANALYSIS_STATUSES.COMPLETED,
              progress: 100,
              error: null,
              evals: evaluations,
              moves,
              classifications,
              accuracy,
              completedAt: new Date(),
            },
          }
        );
      } catch (err) {
        await AnalysisModel.updateOne(
          { gameId },
          {
            $set: {
              status: ANALYSIS_STATUSES.FAILED,
              error: err?.message || 'Stockfish analysis failed.',
            },
          }
        );
      } finally {
        engine.close();
        activeAnalysisJobs.delete(key);
      }
    })();

    activeAnalysisJobs.set(key, jobPromise);
  }

  return serializeAnalysis(record);
}

export function getActiveAnalysisJobPromise(gameId) {
  return activeAnalysisJobs.get(String(gameId)) || null;
}
