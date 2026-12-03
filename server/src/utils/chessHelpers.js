import { Chess } from 'chess.js';
import { END_REASONS, GAME_RESULTS, STARTING_FEN } from '../models/Game.js';
import { ERROR_CODES, GameError } from './socketErrors.js';

const UCI_REGEX = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i;

/**
 * Parse and validate a UCI move string (e.g. "e2e4" or "e7e8q").
 * Optional `explicitPromotion` from payload is reconciled against UCI suffix.
 */
export function parseUciMove(uci, explicitPromotion = undefined) {
  if (typeof uci !== 'string') {
    throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'UCI move must be a string.');
  }

  const trimmed = uci.trim();
  const match = UCI_REGEX.exec(trimmed);
  if (!match) {
    throw new GameError(ERROR_CODES.ILLEGAL_MOVE, `Malformed UCI move: "${uci}".`);
  }

  const from = match[1].toLowerCase();
  const to = match[2].toLowerCase();
  const uciPromo = match[3] ? match[3].toLowerCase() : undefined;
  const payloadPromo =
    typeof explicitPromotion === 'string' && explicitPromotion.trim()
      ? explicitPromotion.trim().toLowerCase()
      : undefined;

  if (uciPromo && payloadPromo && uciPromo !== payloadPromo) {
    throw new GameError(
      ERROR_CODES.INVALID_PAYLOAD,
      'UCI promotion piece conflicts with explicit promotion field.'
    );
  }

  const promotion = uciPromo || payloadPromo;
  if (promotion && !['q', 'r', 'b', 'n'].includes(promotion)) {
    throw new GameError(ERROR_CODES.INVALID_PAYLOAD, 'Invalid promotion piece.');
  }

  return {
    from,
    to,
    promotion,
    normalizedUci: `${from}${to}${promotion || ''}`,
  };
}

/**
 * Reconstruct a Chess instance by replaying the stored move history from initialFen.
 * Preserves threefold repetition history and the 50-move halfmove clock,
 * which loading only the latest FEN would lose.
 */
export function reconstructChessGame(game) {
  const initialFen = game?.initialFen || STARTING_FEN;
  const chess = new Chess(initialFen);

  const moves = Array.isArray(game?.moves) ? game.moves : [];
  for (const move of moves) {
    let applied = null;
    if (move?.uci) {
      const parsed = UCI_REGEX.exec(String(move.uci).trim());
      if (parsed) {
        try {
          applied = chess.move({
            from: parsed[1].toLowerCase(),
            to: parsed[2].toLowerCase(),
            promotion: parsed[3] ? parsed[3].toLowerCase() : undefined,
          });
        } catch {
          applied = null;
        }
      }
    }
    if (!applied && move?.san) {
      applied = chess.move(move.san);
    }
    if (!applied) {
      throw new Error(`Corrupted move history in game ${game?._id || 'unknown'}`);
    }
  }

  return chess;
}

/**
 * Validate and apply a UCI move against a reconstructed Chess instance.
 * Explicitly distinguishes PROMOTION_REQUIRED from general ILLEGAL_MOVE.
 */
export function validateAndApplyMove(chess, uci, explicitPromotion = undefined) {
  const { from, to, promotion, normalizedUci } = parseUciMove(uci, explicitPromotion);

  const legalMovesFromSquare = chess.moves({ square: from, verbose: true });
  const candidateMoves = legalMovesFromSquare.filter((m) => m.to === to);

  if (candidateMoves.length === 0) {
    throw new GameError(ERROR_CODES.ILLEGAL_MOVE, `Illegal move: ${normalizedUci}.`);
  }

  const requiresPromotion = candidateMoves.some((m) => Boolean(m.promotion));
  if (requiresPromotion && !promotion) {
    throw new GameError(
      ERROR_CODES.PROMOTION_REQUIRED,
      'Pawn reached the final rank; a promotion piece (q, r, b, n) is required.'
    );
  }

  if (!requiresPromotion && promotion) {
    throw new GameError(
      ERROR_CODES.ILLEGAL_MOVE,
      `Move ${from}${to} is not a pawn promotion.`
    );
  }

  let applied;
  try {
    applied = chess.move({ from, to, promotion });
  } catch {
    applied = null;
  }

  if (!applied) {
    throw new GameError(ERROR_CODES.ILLEGAL_MOVE, `Illegal move: ${normalizedUci}.`);
  }

  return {
    san: applied.san,
    uci: `${applied.from}${applied.to}${applied.promotion || ''}`,
    fen: chess.fen(),
    nextTurn: chess.turn(),
    by: applied.color,
  };
}

/**
 * Detect all chess.js board termination conditions after a move.
 */
export function detectBoardEndCondition(chess) {
  if (chess.isCheckmate()) {
    // Turn has already switched to the mated side.
    const winnerResult =
      chess.turn() === 'w' ? GAME_RESULTS.BLACK_WIN : GAME_RESULTS.WHITE_WIN;
    return {
      ended: true,
      result: winnerResult,
      endReason: END_REASONS.CHECKMATE,
    };
  }

  if (chess.isStalemate()) {
    return {
      ended: true,
      result: GAME_RESULTS.DRAW,
      endReason: END_REASONS.STALEMATE,
    };
  }

  if (chess.isThreefoldRepetition()) {
    return {
      ended: true,
      result: GAME_RESULTS.DRAW,
      endReason: END_REASONS.REPETITION,
    };
  }

  if (chess.isInsufficientMaterial()) {
    return {
      ended: true,
      result: GAME_RESULTS.DRAW,
      endReason: END_REASONS.INSUFFICIENT,
    };
  }

  if (
    (typeof chess.isDrawByFiftyMoves === 'function' && chess.isDrawByFiftyMoves()) ||
    chess.isDraw()
  ) {
    return {
      ended: true,
      result: GAME_RESULTS.DRAW,
      endReason: END_REASONS.FIFTY_MOVE,
    };
  }

  return {
    ended: false,
    result: null,
    endReason: null,
  };
}

/**
 * Determine whether `color` ('w' | 'b') has sufficient mating material on `fen`.
 * Used for the timeout insufficient-material exception: if the side that still
 * has time left cannot checkmate (e.g. lone King, K+B, K+N), timeout is a draw.
 */
export function hasSufficientMatingMaterial(fen, color) {
  const placement = String(fen || STARTING_FEN).split(' ')[0];
  const rows = placement.split('/');
  const isWhite = color === 'w';

  let pawnsRooksQueens = 0;
  let knights = 0;
  let lightBishops = 0;
  let darkBishops = 0;

  for (let rankIdx = 0; rankIdx < rows.length; rankIdx++) {
    let fileIdx = 0;
    for (const ch of rows[rankIdx]) {
      if (ch >= '1' && ch <= '8') {
        fileIdx += Number(ch);
        continue;
      }

      const pieceIsWhite = ch === ch.toUpperCase();
      if (pieceIsWhite === isWhite) {
        const lower = ch.toLowerCase();
        if (lower === 'p' || lower === 'r' || lower === 'q') {
          pawnsRooksQueens += 1;
        } else if (lower === 'n') {
          knights += 1;
        } else if (lower === 'b') {
          const isLightSquare = (rankIdx + fileIdx) % 2 === 0;
          if (isLightSquare) lightBishops += 1;
          else darkBishops += 1;
        }
      }
      fileIdx += 1;
    }
  }

  if (pawnsRooksQueens > 0) return true;
  if (lightBishops > 0 && darkBishops > 0) return true;
  if (lightBishops + darkBishops >= 1 && knights >= 1) return true;
  if (knights >= 2) return true;

  return false;
}

/**
 * Return 'w' | 'b' if userId is a player in `game`, otherwise null.
 */
export function getPlayerColor(game, userId) {
  if (!game || !userId) return null;
  const uid = String(userId);
  if (game.white && game.white !== 'AI' && String(game.white._id || game.white) === uid) {
    return 'w';
  }
  if (game.black && game.black !== 'AI' && String(game.black._id || game.black) === uid) {
    return 'b';
  }
  return null;
}

export function getOpponentColor(color) {
  return color === 'w' ? 'b' : 'w';
}
