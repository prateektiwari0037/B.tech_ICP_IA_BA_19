import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ListOrdered } from 'lucide-react';
import { groupMovesIntoPairs } from '../../utils/chessHelpers';

export default function MoveList({
  moves = [],
  activePly = null, // When null, highlights the latest move
  onSelectPly = null,
  collapsibleOnMobile = true,
  className = '',
}) {
  const [collapsed, setCollapsed] = useState(false);
  const scrollRef = useRef(null);
  const pairs = groupMovesIntoPairs(moves);
  const highlightedPly = activePly !== null ? activePly : moves.length;

  useEffect(() => {
    if (activePly === null && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [moves.length, activePly]);

  const renderMoveCell = (move, ply) => {
    if (!move) return <span className="text-[var(--text-muted)]">—</span>;
    const isSelected = highlightedPly === ply;
    const badge = move.badge || move.symbol;

    if (onSelectPly) {
      return (
        <button
          type="button"
          onClick={() => onSelectPly(ply)}
          className={`font-mono-tabular flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs font-medium transition-colors ${
            isSelected
              ? 'bg-[#F5A524] text-[#161512] font-semibold'
              : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)]'
          }`}
        >
          <span>{move.san}</span>
          {badge ? (
            <span className="ml-1 text-[10px] font-bold opacity-85">{badge}</span>
          ) : null}
        </button>
      );
    }

    return (
      <span
        className={`font-mono-tabular inline-block rounded px-2 py-1 text-xs font-medium ${
          isSelected ? 'bg-[#F5A524]/20 text-[#F5A524] font-semibold' : 'text-[var(--text-primary)]'
        }`}
      >
        {move.san}
      </span>
    );
  };

  return (
    <div className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] ${className}`}>
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          <ListOrdered className="h-3.5 w-3.5 text-[#F5A524]" />
          <span>Moves ({moves.length})</span>
        </div>

        {collapsibleOnMobile ? (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            className="lg:hidden rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        ) : null}
      </div>

      <div
        ref={scrollRef}
        className={`${
          collapsed ? 'hidden lg:block' : 'block'
        } max-h-56 lg:max-h-64 overflow-y-auto px-2 py-2`}
      >
        {pairs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">No moves played yet.</p>
        ) : (
          <table className="w-full table-fixed border-collapse text-xs">
            <thead>
              <tr className="text-[10px] uppercase text-[var(--text-muted)]">
                <th className="w-10 py-1 text-left pl-2 font-medium">#</th>
                <th className="py-1 text-left pl-2 font-medium">White</th>
                <th className="py-1 text-left pl-2 font-medium">Black</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((pair) => (
                <tr key={pair.moveNumber} className="border-t border-white/[0.04]">
                  <td className="font-mono-tabular py-1 pl-2 text-[var(--text-muted)]">
                    {pair.moveNumber}.
                  </td>
                  <td className="py-0.5 pr-1">{renderMoveCell(pair.white, pair.whitePly)}</td>
                  <td className="py-0.5 pr-1">{renderMoveCell(pair.black, pair.blackPly)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
