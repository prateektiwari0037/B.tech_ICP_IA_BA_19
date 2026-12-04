import { useCallback, useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import {
  createChessInstance,
  findKingInCheckSquare,
  getLegalDestinations,
  INITIAL_FEN,
  isPromotionMove,
} from '../../utils/chessHelpers';
import PromotionPicker from './PromotionPicker';

export default function ChessBoard({
  fen = INITIAL_FEN,
  orientation = 'white',
  interactive = true,
  allowedColor = null, // 'w' | 'b' | null (null = current turn color when interactive)
  lastMove = null, // { from, to }
  arrows = [],
  onMove, // ({ from, to, promotion }) => boolean | void
}) {
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [pendingPromotion, setPendingPromotion] = useState(null);

  const chess = useMemo(() => createChessInstance(fen), [fen]);
  const turn = chess.turn();
  const checkSquare = useMemo(() => findKingInCheckSquare(fen), [fen]);

  const canControlPieceColor = useCallback(
    (pieceColor) => {
      if (!interactive) return false;
      if (allowedColor && pieceColor !== allowedColor) return false;
      return pieceColor === turn;
    },
    [interactive, allowedColor, turn]
  );

  const legalMoves = useMemo(() => {
    if (!interactive || !selectedSquare) return [];
    const piece = chess.get(selectedSquare);
    if (!piece || !canControlPieceColor(piece.color)) return [];
    return getLegalDestinations(fen, selectedSquare);
  }, [interactive, selectedSquare, fen, chess, canControlPieceColor]);

  const squareStyles = useMemo(() => {
    const styles = {};

    if (lastMove?.from && lastMove?.to) {
      styles[lastMove.from] = {
        backgroundColor: 'rgba(245, 165, 36, 0.28)',
      };
      styles[lastMove.to] = {
        backgroundColor: 'rgba(245, 165, 36, 0.38)',
      };
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        ...(styles[selectedSquare] || {}),
        backgroundColor: 'rgba(245, 165, 36, 0.45)',
      };
    }

    legalMoves.forEach((move) => {
      const targetSquare = move.to;
      const isCapture = Boolean(move.captured);
      styles[targetSquare] = {
        ...(styles[targetSquare] || {}),
        backgroundImage: isCapture
          ? 'radial-gradient(circle, transparent 58%, rgba(22, 21, 18, 0.35) 60%)'
          : 'radial-gradient(circle, rgba(22, 21, 18, 0.32) 22%, transparent 24%)',
      };
    });

    if (checkSquare) {
      styles[checkSquare] = {
        ...(styles[checkSquare] || {}),
        backgroundImage:
          'radial-gradient(circle, rgba(229, 72, 77, 0.85) 0%, rgba(229, 72, 77, 0.35) 65%, transparent 75%)',
      };
    }

    return styles;
  }, [lastMove, selectedSquare, legalMoves, checkSquare]);

  const submitMove = (from, to, promotion) => {
    setSelectedSquare(null);
    if (!onMove) return false;
    const result = onMove({ from, to, promotion });
    return result !== false;
  };

  const handlePieceDrop = ({ sourceSquare, targetSquare, piece }) => {
    if (!interactive || !targetSquare || sourceSquare === targetSquare) return false;
    const pieceColor = piece?.pieceType?.[0];
    if (!canControlPieceColor(pieceColor)) return false;

    const movesFromSource = getLegalDestinations(fen, sourceSquare);
    const matching = movesFromSource.find((m) => m.to === targetSquare);
    if (!matching) return false;

    if (isPromotionMove(fen, sourceSquare, targetSquare)) {
      setPendingPromotion({ from: sourceSquare, to: targetSquare, color: pieceColor });
      return true;
    }

    return submitMove(sourceSquare, targetSquare, undefined);
  };

  const handleSquareClick = ({ square, piece }) => {
    if (!interactive) return;

    // If a source square is selected and user clicks a legal destination
    if (selectedSquare && square !== selectedSquare) {
      const matching = legalMoves.find((m) => m.to === square);
      if (matching) {
        if (isPromotionMove(fen, selectedSquare, square)) {
          const srcPiece = chess.get(selectedSquare);
          setPendingPromotion({
            from: selectedSquare,
            to: square,
            color: srcPiece?.color || turn,
          });
          return;
        }
        submitMove(selectedSquare, square, undefined);
        return;
      }
    }

    // Select a controllable piece on the clicked square
    const pieceColor = piece?.pieceType?.[0] || chess.get(square)?.color;
    if (pieceColor && canControlPieceColor(pieceColor)) {
      setSelectedSquare(square === selectedSquare ? null : square);
    } else {
      setSelectedSquare(null);
    }
  };

  const options = {
    id: 'arena-chessboard',
    position: fen,
    boardOrientation: orientation,
    animationDurationInMs: 150,
    showAnimations: true,
    allowDragging: interactive,
    canDragPiece: ({ piece }) => {
      const pieceColor = piece?.pieceType?.[0];
      return canControlPieceColor(pieceColor);
    },
    darkSquareStyle: { backgroundColor: '#769656' },
    lightSquareStyle: { backgroundColor: '#EEEED2' },
    darkSquareNotationStyle: { color: '#EEEED2', fontSize: '11px', fontWeight: 600 },
    lightSquareNotationStyle: { color: '#769656', fontSize: '11px', fontWeight: 600 },
    dropSquareStyle: { boxShadow: 'inset 0 0 0 3px rgba(245, 165, 36, 0.8)' },
    squareStyles,
    arrows,
    onPieceDrop: handlePieceDrop,
    onSquareClick: handleSquareClick,
  };

  return (
    <div className="relative w-full min-w-[300px] select-none">
      <div className="aspect-square w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] shadow-2xl">
        <Chessboard options={options} />
      </div>

      {pendingPromotion ? (
        <PromotionPicker
          color={pendingPromotion.color}
          onSelect={(promo) => {
            const { from, to } = pendingPromotion;
            setPendingPromotion(null);
            submitMove(from, to, promo);
          }}
          onCancel={() => {
            setPendingPromotion(null);
            setSelectedSquare(null);
          }}
        />
      ) : null}
    </div>
  );
}
