import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { useMatchmakingStore } from '../../store/matchmakingStore';
import TimeControlCard from './TimeControlCard';

export const QUICK_TIME_CONTROLS = [
  { timeControl: '1+0', label: 'Bullet', category: 'bullet', description: '1 min • No increment' },
  { timeControl: '3+2', label: 'Blitz', category: 'blitz', description: '3 min • 2 sec increment' },
  { timeControl: '5+0', label: 'Blitz', category: 'blitz', description: '5 min • No increment' },
  { timeControl: '10+0', label: 'Rapid', category: 'rapid', description: '10 min • No increment' },
];

export default function MatchmakingPanel({ onJoinQueue, onCancelQueue, disabled = false }) {
  const inQueue = useMatchmakingStore((s) => s.inQueue);
  const activeTimeControl = useMatchmakingStore((s) => s.timeControl);
  const searchingSince = useMatchmakingStore((s) => s.searchingSince);
  const error = useMatchmakingStore((s) => s.error);
  const [rated, setRated] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!inQueue || !searchingSince) {
      setElapsedSec(0);
      return undefined;
    }
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - searchingSince) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [inQueue, searchingSince]);

  return (
    <section aria-labelledby="quick-match-heading" className="rounded-2xl border border-white/8 bg-[#262421]/60 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="quick-match-heading" className="text-lg font-semibold text-[#eceae4]">
            Quick Matchmaking
          </h2>
          <p className="text-xs text-[#a8a49c]">
            Select a time control to enter the live rating queue.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-white/10 bg-[#161512] p-0.5 text-xs">
          <button
            type="button"
            disabled={inQueue}
            onClick={() => setRated(true)}
            className={`rounded-md px-3 py-1 font-medium transition-colors ${
              rated ? 'bg-[#F5A524] text-[#161512]' : 'text-[#a8a49c] hover:text-[#eceae4]'
            } disabled:opacity-60`}
          >
            Rated
          </button>
          <button
            type="button"
            disabled={inQueue}
            onClick={() => setRated(false)}
            className={`rounded-md px-3 py-1 font-medium transition-colors ${
              !rated ? 'bg-[#F5A524] text-[#161512]' : 'text-[#a8a49c] hover:text-[#eceae4]'
            } disabled:opacity-60`}
          >
            Casual
          </button>
        </div>
      </div>

      {inQueue ? (
        <div
          role="status"
          className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-[#F5A524]/40 bg-[#F5A524]/10 p-5"
        >
          <div className="flex items-center gap-3.5">
            <Loader2 className="h-6 w-6 animate-spin text-[#F5A524]" />
            <div>
              <p className="text-sm font-semibold text-[#eceae4]">
                Searching for an opponent ({activeTimeControl} &bull; {rated ? 'Rated' : 'Casual'})
              </p>
              <p className="font-mono-tabular text-xs text-[#a8a49c]">
                Waiting in queue: {elapsedSec}s
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancelQueue}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#262421] px-4 py-2 text-sm font-medium text-[#eceae4] hover:bg-[#383530] transition-colors"
          >
            <X className="h-4 w-4 text-[#E5484D]" />
            Cancel Search
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {QUICK_TIME_CONTROLS.map((tc) => (
            <TimeControlCard
              key={tc.timeControl}
              {...tc}
              disabled={disabled}
              onSelect={(selectedTc) => onJoinQueue(selectedTc, rated)}
            />
          ))}
        </div>
      )}

      {error ? (
        <p role="alert" className="mt-3 text-xs text-[#E5484D]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
