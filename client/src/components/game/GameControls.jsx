import { useState } from 'react';
import { Check, Flag, Handshake, RotateCcw, X } from 'lucide-react';
import BoardControls from '../board/BoardControls';

export default function GameControls({
  isActive = false,
  canAbort = false,
  playerColor = null, // 'white' | 'black' | null
  drawOfferFrom = null, // 'white' | 'black' | null
  onResign,
  onOfferDraw,
  onAcceptDraw,
  onDeclineDraw,
  onAbort,
  onFlipBoard,
}) {
  const [confirmResign, setConfirmResign] = useState(false);

  const incomingDrawOffer = drawOfferFrom && playerColor && drawOfferFrom !== playerColor;
  const outgoingDrawOffer = drawOfferFrom && playerColor && drawOfferFrom === playerColor;

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3.5">
      {incomingDrawOffer ? (
        <div
          role="alert"
          className="rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 p-3 text-xs"
        >
          <p className="font-semibold text-[var(--text-primary)]">Your opponent offered a draw.</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={onAcceptDraw}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-[#46a758] py-1.5 font-semibold text-white hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" />
              Accept
            </button>
            <button
              type="button"
              onClick={onDeclineDraw}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--background)] py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
            >
              <X className="h-3.5 w-3.5" />
              Decline
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {isActive && playerColor ? (
          <>
            {canAbort ? (
              <button
                type="button"
                onClick={onAbort}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[#F5A524]/50 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#F5A524]" />
                Abort
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={Boolean(outgoingDrawOffer)}
                  onClick={onOfferDraw}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 transition-colors"
                >
                  <Handshake className="h-3.5 w-3.5 text-[#F5A524]" />
                  {outgoingDrawOffer ? 'Draw Offered' : 'Offer Draw'}
                </button>

                {confirmResign ? (
                  <div className="flex flex-1 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmResign(false);
                        onResign();
                      }}
                      className="flex-1 rounded-lg bg-[#E5484D] px-2.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      Confirm Resign
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResign(false)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--text-secondary)]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResign(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5484D]/30 bg-[#E5484D]/10 px-3 py-2 text-xs font-semibold text-[#E5484D] hover:bg-[#E5484D]/20 transition-colors"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Resign
                  </button>
                )}
              </>
            )}
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)]">
        <span className="text-[11px] text-[var(--text-muted)]">Board Controls</span>
        <BoardControls onFlip={onFlipBoard} />
      </div>
    </div>
  );
}
