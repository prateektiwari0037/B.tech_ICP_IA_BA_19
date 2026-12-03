import { FlipVertical2, Volume2, VolumeX } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

export default function BoardControls({ onFlip, className = '' }) {
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const toggleSound = useUiStore((s) => s.toggleSound);

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={onFlip}
        aria-label="Flip board"
        title="Flip board"
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] transition-colors"
      >
        <FlipVertical2 className="h-3.5 w-3.5" />
        <span>Flip</span>
      </button>

      <button
        type="button"
        onClick={toggleSound}
        aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
        title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] transition-colors"
      >
        {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
      </button>
    </div>
  );
}
