import { Chess } from 'chess.js';

export const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function createChessInstance(fen = INITIAL_FEN) {
  try {
    return new Chess(fen || INITIAL_FEN);
  } catch {
    return new Chess();
  }
}

export function getLegalDestinations(fen, square) {
  if (!square) return [];
  const game = createChessInstance(fen);
  return game.moves({ square, verbose: true });
}

export function isPromotionMove(fen, from, to) {
  const game = createChessInstance(fen);
  const piece = game.get(from);
  if (!piece || piece.type !== 'p') return false;
  const targetRank = to?.[1];
  return (piece.color === 'w' && targetRank === '8') || (piece.color === 'b' && targetRank === '1');
}

export function validateLocalMove(fen, { from, to, promotion = 'q' }) {
  const game = createChessInstance(fen);
  try {
    const move = game.move({ from, to, promotion });
    if (!move) return null;
    return {
      move,
      fen: game.fen(),
      uci: `${move.from}${move.to}${move.promotion || ''}`,
      san: move.san,
      isCapture: Boolean(move.captured),
      isCheck: game.inCheck(),
      isCheckmate: game.isCheckmate(),
      isDraw: game.isDraw(),
      isGameOver: game.isGameOver(),
      turn: game.turn(),
    };
  } catch {
    return null;
  }
}

export function applyUciMove(fen, uci) {
  if (!uci || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci.length > 4 ? uci[4] : undefined;
  return validateLocalMove(fen, { from, to, promotion });
}

export function findKingInCheckSquare(fen) {
  const game = createChessInstance(fen);
  if (!game.inCheck()) return null;
  const turn = game.turn();
  const board = game.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (piece && piece.type === 'k' && piece.color === turn) {
        const files = 'abcdefgh';
        return `${files[c]}${8 - r}`;
      }
    }
  }
  return null;
}

export function getLastMoveSquares(moves) {
  if (!Array.isArray(moves) || moves.length === 0) return null;
  const last = moves[moves.length - 1];
  if (last?.from && last?.to) {
    return { from: last.from, to: last.to };
  }
  if (typeof last?.uci === 'string' && last.uci.length >= 4) {
    return { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) };
  }
  return null;
}

export function groupMovesIntoPairs(moves = []) {
  const pairs = [];
  for (let i = 0; i < moves.length; i += 2) {
    pairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: moves[i] || null,
      whitePly: i + 1,
      black: moves[i + 1] || null,
      blackPly: i + 2,
    });
  }
  return pairs;
}
