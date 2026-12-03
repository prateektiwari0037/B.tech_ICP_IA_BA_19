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
    <div className="rounded-xl border border-white/8 bg-[#262421] p-4">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#a8a49c]">
        <Target className="h-3.5 w-3.5 text-[#F5A524]" />
        <span>Accuracy</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-white/10 bg-[#EEEED2] p-3 text-[#161512]">
          <p className="truncate text-[11px] font-semibold opacity-75">{whiteName}</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold">{formatAcc(whiteAccuracy)}</p>
        </div>

        <div className="rounded-lg border border-white/10 bg-[#161512] p-3 text-[#eceae4]">
          <p className="truncate text-[11px] font-semibold text-[#a8a49c]">{blackName}</p>
          <p className="font-mono-tabular mt-1 text-2xl font-bold">{formatAcc(blackAccuracy)}</p>
        </div>
      </div>
    </div>
  );
}
