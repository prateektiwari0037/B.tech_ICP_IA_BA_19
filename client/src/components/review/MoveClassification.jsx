import { getClassificationMeta } from '../../utils/classificationMeta';

export default function MoveClassification({ classification, san = '', bestMoveSan = '' }) {
  const meta = getClassificationMeta(classification);
  if (!meta) return null;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${meta.classes}`}
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="font-mono-tabular flex h-7 min-w-7 items-center justify-center rounded-md bg-black/25 px-1.5 text-xs font-bold"
        >
          {meta.symbol}
        </span>
        <div>
          <p className="text-sm font-semibold">
            {san ? `${san} is ` : ''}
            {meta.label}
          </p>
          {bestMoveSan &&
          ['inaccuracy', 'mistake', 'blunder'].includes(classification?.toLowerCase()) ? (
            <p className="text-xs opacity-85">
              Engine preferred: <strong className="font-mono-tabular">{bestMoveSan}</strong>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
