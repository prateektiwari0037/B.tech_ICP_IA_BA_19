import { Target } from 'lucide-react';

export default function AccuracyCard({
  whiteAccuracy = null,
  blackAccuracy = null,
  whiteName = 'White',
  blackName = 'Black',
}) {
  const formatAcc = (val) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
    return `${Number(val).toFixed(1)}%`;
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        <Target className="h-3.5 w-3.5 text-[#F5A524]" />
        <span>Accuracy</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[#EEEED2] p-3 text-[#161512]">
          <p className="truncate text-[11px] font-semibold opacity-75">{whiteName}</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold">{formatAcc(whiteAccuracy)}</p>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] p-3 text-[var(--text-primary)]">
          <p className="truncate text-[11px] font-semibold text-[var(--text-secondary)]">{blackName}</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold">{formatAcc(blackAccuracy)}</p>
        </div>
      </div>
    </div>
  );
}
