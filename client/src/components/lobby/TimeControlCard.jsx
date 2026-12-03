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
      className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
        isSelected
          ? 'border-[#F5A524] bg-[#F5A524]/10'
          : 'border-white/8 bg-[#262421] hover:border-[#F5A524]/50 hover:bg-[#2f2c28]'
      } disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tabular text-2xl font-bold text-[#eceae4]">{timeControl}</span>
        <div
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            isSelected
              ? 'bg-[#F5A524] text-[#161512]'
              : 'bg-white/5 text-[#F5A524] group-hover:bg-[#F5A524]/15'
          }`}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="mt-3">
        <p className="text-sm font-semibold text-[#eceae4]">{label}</p>
        <p className="text-xs text-[#a8a49c]">{description}</p>
      </div>
    </button>
  );
}
