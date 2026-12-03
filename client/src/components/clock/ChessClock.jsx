import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { formatClockMs } from '../../utils/formatters';
import { playChessSound } from '../../utils/sound';

export default function ChessClock({
  timeMs = 0,
  lastSyncAt = null,
  isActive = false,
  running = false,
  label = 'Clock',
}) {
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const safeTime = Math.max(0, Number(timeMs) || 0);
  const [tickMs, setTickMs] = useState(safeTime);
  const lowTimePlayedRef = useRef(false);

  useEffect(() => {
    if (safeTime > 10000) {
      lowTimePlayedRef.current = false;
    }
    if (!isActive || !running) return undefined;

    const syncOrigin = lastSyncAt || Date.now();
    const update = () => {
      const elapsed = Math.max(0, Date.now() - syncOrigin);
      const remaining = Math.max(0, safeTime - elapsed);
      setTickMs(remaining);

      if (remaining > 0 && remaining < 10000 && !lowTimePlayedRef.current) {
        lowTimePlayedRef.current = true;
        playChessSound('lowTime', soundEnabled);
      }
    };

    update();
    const intervalId = setInterval(update, 100);
    return () => clearInterval(intervalId);
  }, [safeTime, lastSyncAt, isActive, running, soundEnabled]);

  const displayMs = isActive && running ? tickMs : safeTime;
  const isLowTime = displayMs > 0 && displayMs < 10000;
  const isFlagged = displayMs === 0 && running;

  return (
    <div
      aria-label={`${label}: ${formatClockMs(displayMs)}`}
      className={`font-mono-tabular flex items-center gap-2 rounded-xl border px-3.5 py-2 text-lg sm:text-xl font-bold tracking-tight transition-colors ${
        isLowTime || isFlagged
          ? isActive
            ? 'border-[#E5484D] bg-[#E5484D] text-white'
            : 'border-[#E5484D]/50 bg-[#E5484D]/15 text-[#E5484D]'
          : isActive
            ? 'border-[#EEEED2]/60 bg-[#EEEED2] text-[#161512]'
            : 'border-[var(--border-subtle)] bg-[var(--background)] text-[var(--text-secondary)]'
      }`}
    >
      <Clock className="h-4 w-4 shrink-0 opacity-75" />
      <span>{formatClockMs(displayMs)}</span>
    </div>
  );
}
