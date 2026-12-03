import { formatEvalScore } from '../../utils/formatters';

function computeWhitePercent(cp = 0, mate = null) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? 100 : 0;
  }
  const pawns = Number(cp || 0) / 100;
  // Smooth sigmoid-like clamp between 5% and 95%
  const clamped = Math.max(-10, Math.min(10, pawns));
  const pct = 50 + 45 * Math.tanh(clamped / 4);
  return Math.max(4, Math.min(96, pct));
}

export default function EvalBar({ cp = 0, mate = null, orientation = 'white' }) {
  const whitePct = computeWhitePercent(cp, mate);
  const label = formatEvalScore(cp, mate);
  const isWhiteWinning = mate !== null && mate !== undefined ? mate > 0 : (cp || 0) >= 0;

  return (
    <div
      aria-label={`Position evaluation: ${label}`}
      className="relative flex h-full min-h-[300px] w-7 shrink-0 flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--background)]"
    >
      {/* Top half depends on orientation */}
      {orientation === 'white' ? (
        <>
          <div
            style={{ height: `${100 - whitePct}%` }}
            className="w-full bg-[#1e1c19] transition-[height] duration-300"
          />
          <div
            style={{ height: `${whitePct}%` }}
            className="w-full bg-[#EEEED2] transition-[height] duration-300"
          />
        </>
      ) : (
        <>
          <div
            style={{ height: `${whitePct}%` }}
            className="w-full bg-[#EEEED2] transition-[height] duration-300"
          />
          <div
            style={{ height: `${100 - whitePct}%` }}
            className="w-full bg-[#1e1c19] transition-[height] duration-300"
          />
        </>
      )}

      <span
        className={`font-mono-tabular pointer-events-none absolute left-0 right-0 text-center text-[10px] font-bold ${
          isWhiteWinning
            ? orientation === 'white'
              ? 'bottom-1.5 text-[#161512]'
              : 'top-1.5 text-[#161512]'
            : orientation === 'white'
              ? 'top-1.5 text-[#EEEED2]'
              : 'bottom-1.5 text-[#EEEED2]'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
