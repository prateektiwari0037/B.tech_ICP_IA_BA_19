import { Chess } from 'chess.js';
import { classifyMove, cpToWinPercent, moveAccuracy } from './evaluation';
import { parseUciInfo } from './uci';
function scoreFromSearch(result, turn) {
  const infos = (result?.output || []).map(parseUciInfo).filter(Boolean);
  const latest = infos.at(-1) || {};
  if (latest.mate !== null && latest.mate !== undefined) return { cp: null, mate: latest.mate * (turn === 'w' ? 1 : -1), depth: latest.depth, pv: latest.pv || [] };
  return { cp: Number(latest.cp || 0) * (turn === 'w' ? 1 : -1), mate: null, depth: latest.depth || null, pv: latest.pv || [] };
}
export async function analyzeCompletedGame({ game, engine, depth = 12, onProgress = () => {} }) {
  if (!game || game.status !== 'FINISHED') throw new Error('Only completed games can be analysed.');
  const chess = new Chess(game.initialFen);
  const positions = [{ ply: 0, fen: chess.fen(), turn: chess.turn() }];
  const moves = [];
  for (let i = 0; i < game.moves.length; i += 1) {
    const stored = game.moves[i];
    const applied = chess.move({ from: stored.uci.slice(0, 2), to: stored.uci.slice(2, 4), promotion: stored.uci[4] });
    if (!applied) throw new Error(`Invalid stored move at ply ${i + 1}.`);
    moves.push({ ply: i + 1, san: applied.san, uci: stored.uci, color: stored.by || (i % 2 ? 'b' : 'w'), fen: chess.fen() });
    positions.push({ ply: i + 1, fen: chess.fen(), turn: chess.turn() });
  }
  const evaluations = [];
  for (let i = 0; i < positions.length; i += 1) {
    const position = positions[i];
    const result = await engine.search({ fen: position.fen, depth, skillLevel: 20 });
    evaluations.push({ ply: i, fen: position.fen, ...scoreFromSearch(result, position.turn), bestMoveUci: result.uci || null });
    onProgress(Math.round(((i + 1) / positions.length) * 90));
  }
  const enriched = moves.map((move, index) => {
    const before = evaluations[index]; const after = evaluations[index + 1];
    const sideSign = move.color === 'w' ? 1 : -1;
    const beforeCp = before.cp === null ? (before.mate > 0 ? 10000 : -10000) : before.cp;
    const afterCp = after.cp === null ? (after.mate > 0 ? 10000 : -10000) : after.cp;
    const loss = Math.max(0, (beforeCp - afterCp) * sideSign / 100);
    return { ...move, evalCp: after.cp, mate: after.mate, bestMoveUci: before.bestMoveUci, pv: before.pv, depth: before.depth, classification: classifyMove(loss), accuracy: moveAccuracy(cpToWinPercent(beforeCp * sideSign), cpToWinPercent(afterCp * sideSign)) };
  });
  const avg = (color) => { const values = enriched.filter((m) => m.color === color).map((m) => m.accuracy); return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null; };
  onProgress(100);
  return { moves: enriched, evaluations, accuracy: { white: avg('w'), black: avg('b') } };
}
