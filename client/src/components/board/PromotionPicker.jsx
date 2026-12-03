import { defaultPieces } from 'react-chessboard';

const PROMOTION_PIECES = [
  { type: 'q', label: 'Queen' },
  { type: 'r', label: 'Rook' },
  { type: 'b', label: 'Bishop' },
  { type: 'n', label: 'Knight' },
];

export default function PromotionPicker({ color = 'w', onSelect, onCancel }) {
  const prefix = color === 'b' ? 'b' : 'w';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose promotion piece"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onCancel}
    >
      <div
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="mb-3 text-center text-sm font-semibold text-[var(--text-primary)]">
          Promote pawn to
        </p>
        <div className="grid grid-cols-4 gap-2">
          {PROMOTION_PIECES.map(({ type, label }) => {
            const key = `${prefix}${type.toUpperCase()}`;
            const PieceRenderer = defaultPieces[key];
            return (
              <button
                key={type}
                type="button"
                aria-label={label}
                onClick={() => onSelect(type)}
                className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-2 hover:border-[#F5A524] hover:bg-[var(--surface-elevated)] transition-colors"
              >
                {PieceRenderer ? <PieceRenderer /> : <span className="text-lg font-bold">{type}</span>}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="mt-3 w-full rounded-lg py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
