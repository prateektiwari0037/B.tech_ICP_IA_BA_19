import { Flame, Timer, Zap } from 'lucide-react';

const CATEGORY_ICONS = {
  bullet: Flame,
  blitz: Zap,
  rapid: Timer,
};

export default function TimeControlCard({
  timeControl,
  label,
  category,
  description,
  isSelected = false,
  disabled = false,
  onSelect,
}) {
  const Icon = CATEGORY_ICONS[category] || Zap;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(timeControl)}
      className={`group flex min-h-[84px] flex-col justify-between rounded-xl border p-3.5 sm:p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] ${
        isSelected
          ? 'border-[#F5A524] bg-[#F5A524]/10'
          : 'border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[#F5A524]/50 hover:bg-[var(--surface-elevated)]'
      } disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)]">{timeControl}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            isSelected
              ? 'bg-[#F5A524] text-[#161512]'
              : 'bg-[var(--surface-hover-subtle)] text-[#F5A524] group-hover:bg-[#F5A524]/15'
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="mt-3">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{label}</p>
        <p className="text-xs text-[var(--text-secondary)]">{description}</p>
      </div>
    </button>
  );
}
