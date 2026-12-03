import { describe, expect, it } from 'vitest';
import {
  applyUciMove,
  findKingInCheckSquare,
  groupMovesIntoPairs,
  INITIAL_FEN,
  isPromotionMove,
  validateLocalMove,
} from '../utils/chessHelpers';

describe('chessHelpers', () => {
  it('validates legal opening moves and rejects illegal moves', () => {
    const valid = validateLocalMove(INITIAL_FEN, { from: 'e2', to: 'e4' });
    expect(valid).not.toBeNull();
    expect(valid.san).toBe('e4');
    expect(valid.uci).toBe('e2e4');
    expect(valid.turn).toBe('b');

    const illegal = validateLocalMove(INITIAL_FEN, { from: 'e2', to: 'e5' });
    expect(illegal).toBeNull();
  });

  it('supports castling and en passant moves', () => {
    // Kingside castling FEN
    const castleFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    const castle = validateLocalMove(castleFen, { from: 'e1', to: 'g1' });
    expect(castle).not.toBeNull();
    expect(castle.san).toBe('O-O');

    // En passant FEN
    const epFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    const ep = validateLocalMove(epFen, { from: 'e5', to: 'd6' });
    expect(ep).not.toBeNull();
    expect(ep.san).toBe('exd6');
    expect(ep.isCapture).toBe(true);
  });

  it('detects pawn promotion moves and applies UCI promotion', () => {
    const promoFen = '8/4P3/8/8/8/8/6k1/4K3 w - - 0 1';
    expect(isPromotionMove(promoFen, 'e7', 'e8')).toBe(true);
    expect(isPromotionMove(INITIAL_FEN, 'e2', 'e4')).toBe(false);

    const promoted = applyUciMove(promoFen, 'e7e8q');
    expect(promoted).not.toBeNull();
    expect(promoted.san).toContain('=Q');
  });

  it('identifies the king square when in check', () => {
    const checkFen = '4k3/8/8/8/8/8/4R3/4K3 b - - 0 1';
    expect(findKingInCheckSquare(checkFen)).toBe('e8');
    expect(findKingInCheckSquare(INITIAL_FEN)).toBeNull();
  });

  it('groups flat plies into numbered white/black move pairs', () => {
    const pairs = groupMovesIntoPairs([
      { san: 'e4' },
      { san: 'e5' },
      { san: 'Nf3' },
    ]);
    expect(pairs).toHaveLength(2);
    expect(pairs[0]).toMatchObject({ moveNumber: 1, whitePly: 1, blackPly: 2 });
    expect(pairs[1].white.san).toBe('Nf3');
    expect(pairs[1].black).toBeNull();
  });
});
