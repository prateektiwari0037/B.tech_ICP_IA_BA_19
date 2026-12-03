import { Chess } from 'chess.js';
import {
  buildAccuracySummary,
  classifyMove,
  cpToWinPercent,
  moveAccuracy,
} from './evaluation';
import { parseUciInfo } from './uci';

function scoreFromSearch(result, turn) {
  const infos = (result?.output || []).map(parseUciInfo).filter(Boolean);
  const latest = infos.at(-1) || {};
  const sign = turn === 'w' ? 1 : -1;
  if (latest.mate !== null && latest.mate !== undefined) {
    return {
      cp: null,
      mate: latest.mate * sign,
      depth: latest.depth || 12,
      pv: latest.pv || [],
    };
  }
  return {
    cp: Number(latest.cp || 0) * sign,
    mate: null,
    depth: latest.depth || 12,
    pv: latest.pv || [],
  };
}

function uciToSan(fen, uci) {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const applied = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    return applied?.san || null;
  } catch {
    return null;
  }
}

export async function analyzeCompletedGame({
  game,
  engine,
  depth = 10,
  onProgress = () => { },
}) {
  const status = String(game?.status || '').toUpperCase();
  if (!game || status !== 'FINISHED') {
    throw new Error('Only completed games can be analyzed.');
  }

  const chess = new Chess(game.initialFen || undefined);
  const positions = [{ ply: 0, fen: chess.fen(), turn: chess.turn() }];
  const moves = [];

  for (let i = 0; i < (game.moves || []).length; i += 1) {
    const stored = game.moves[i];
    const uci =
      stored.uci ||
      (stored.from && stored.to ? `${stored.from}${stored.to}${stored.promotion || ''}` : null);
    const applied = uci
      ? chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      })
      : chess.move(stored.san);

    if (!applied) {
      throw new Error(`Invalid stored move at ply ${i + 1}.`);
    }

    moves.push({
      ply: i + 1,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion || ''}`,
      color: stored.by || applied.color || (i % 2 === 0 ? 'w' : 'b'),
      fenBefore: positions[i].fen,
      fenAfter: chess.fen(),
    });
    positions.push({ ply: i + 1, fen: chess.fen(), turn: chess.turn() });
  }

  const evaluations = [];
  for (let i = 0; i < positions.length; i += 1) {
    const position = positions[i];
    const result = await engine.search({
      fen: position.fen,
      depth,
      skillLevel: 20,
      movetimeMs: 900,
    });
    const parsedScore = scoreFromSearch(result, position.turn);
    const bestUci = result?.uci || parsedScore.pv?.[0] || null;
    evaluations.push({
      ply: i,
      fen: position.fen,
      turn: position.turn,
      ...parsedScore,
      bestUci: bestUci || '',
      bestSan: uciToSan(position.fen, bestUci) || '',
    });
    onProgress(Math.round(((i + 1) / positions.length) * 95));
  }

  const evalToWhiteCp = (ev, turnAtPos) => {
    if (ev.cp !== null && ev.cp !== undefined) return ev.cp;
    if (ev.mate === 0) return turnAtPos === 'w' ? -10000 : 10000;
    return ev.mate > 0 ? 10000 : -10000;
  };

  const enriched = moves.map((move, index) => {
    const before = evaluations[index];
    const after = evaluations[index + 1];
    const sideSign = move.color === 'w' ? 1 : -1;
    const beforeCp = evalToWhiteCp(before, positions[index].turn);
    const afterCp = evalToWhiteCp(after, positions[index + 1].turn);

    // If the played move equals engine best move, cpLoss is 0.
    const rawLossPawns =
      before.bestUci && move.uci === before.bestUci
        ? 0
        : Math.max(0, ((beforeCp - afterCp) * sideSign) / 100);

    return {
      ...move,
      evalBeforeCp: before.cp,
      evalAfterCp: after.cp,
      mateBefore: before.mate,
      mateAfter: after.mate,
      cpLoss: Math.round(rawLossPawns * 100),
      evalCp: after.cp,
      mate: after.mate,
      bestMoveUci: before.bestUci || '',
      bestMoveSan: before.bestSan || '',
      pv: before.pv || [],
      depth: before.depth || depth,
      classification: classifyMove(rawLossPawns),
      accuracy: moveAccuracy(
        cpToWinPercent(beforeCp * sideSign),
        cpToWinPercent(afterCp * sideSign)
      ),
    };
  });

  const summary = buildAccuracySummary(enriched);
  onProgress(100);

  return {
    engineVersion: 'Stockfish 19 Lite WASM',
    depth,
    moves: enriched,
    evaluations,
    evals: evaluations,
    classifications: enriched.map((m) => m.classification),
    accuracy: {
      w: summary.white,
      b: summary.black,
      white: summary.white,
      black: summary.black,
    },
  };
}
