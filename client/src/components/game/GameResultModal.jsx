import { Link } from 'react-router-dom';
import { BarChart3, Home, RotateCcw, Trophy } from 'lucide-react';
import Modal from '../common/Modal';

export default function GameResultModal({
  isOpen,
  onClose,
  result,
  gameId,
  playerColor = null, // 'white' | 'black' | null
  isAiGame = false,
  onRematch = null,
  rematchPending = false,
}) {
  if (!result) return null;

  const winner = result.winner; // 'white' | 'black' | null / 'draw'
  const isDraw = !winner || winner === 'draw';
  const reason = result.reason || result.termination || 'Game completed';
  const score = result.score || (isDraw ? '½ - ½' : winner === 'white' ? '1 - 0' : '0 - 1');

  const headline = isDraw
    ? 'Game Drawn'
    : playerColor
      ? winner === playerColor
        ? 'You Won!'
        : 'You Lost'
      : `${winner === 'white' ? 'White' : 'Black'} Wins`;

  const ratingChange =
    playerColor && result.ratingChanges
      ? result.ratingChanges[playerColor]
      : result.ratingChange;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Game Over">
      <div className="text-center">
        <div
          className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${
            isDraw
              ? 'bg-[var(--surface-hover-subtle)] text-[var(--text-primary)]'
              : !playerColor || winner === playerColor
                ? 'bg-[#F5A524]/20 text-[#F5A524]'
                : 'bg-[#E5484D]/15 text-[#E5484D]'
          }`}
        >
          <Trophy className="h-7 w-7" />
        </div>

        <h3 className="text-2xl font-bold text-[var(--text-primary)]">{headline}</h3>
        <p className="mt-1 text-sm capitalize text-[var(--text-secondary)]">{reason}</p>

        <div className="mt-4 flex items-center justify-center gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3.5">
          <div>
            <p className="text-[11px] uppercase text-[var(--text-muted)]">Final Result</p>
            <p className="font-mono-tabular text-lg font-bold text-[var(--text-primary)]">{score}</p>
          </div>

          {!isAiGame && ratingChange !== undefined && ratingChange !== null ? (
            <div className="border-l border-[var(--border-subtle)] pl-4">
              <p className="text-[11px] uppercase text-[var(--text-muted)]">Rating Change</p>
              <p
                className={`font-mono-tabular text-lg font-bold ${
                  Number(ratingChange) > 0
                    ? 'text-[#46a758]'
                    : Number(ratingChange) < 0
                      ? 'text-[#E5484D]'
                      : 'text-[var(--text-secondary)]'
                }`}
              >
                {Number(ratingChange) > 0 ? `+${ratingChange}` : ratingChange}
              </p>
            </div>
          ) : null}

          {isAiGame ? (
            <div className="border-l border-[var(--border-subtle)] pl-4">
              <p className="text-[11px] uppercase text-[var(--text-muted)]">Type</p>
              <p className="text-sm font-semibold text-[var(--text-secondary)]">Unrated vs AI</p>
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          {gameId ? (
            <Link
              to={`/review/${gameId}`}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A524] py-2.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
            >
              <BarChart3 className="h-4 w-4" />
              Game Review &amp; AI Coach
            </Link>
          ) : null}

          <div className="flex gap-2.5">
            {onRematch ? (
              <button
                type="button"
                disabled={rematchPending}
                onClick={onRematch}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                {rematchPending ? 'Waiting...' : 'Rematch'}
              </button>
            ) : null}

            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Home className="h-4 w-4" />
              Lobby
            </Link>
          </div>
        </div>
      </div>
    </Modal>
  );
}
