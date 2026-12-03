import { useState } from 'react';
import { Check, Copy, Link2, Swords } from 'lucide-react';
import { gameApi } from '../../services/game.api';
import { useUiStore } from '../../store/uiStore';

const CHALLENGE_TIME_CONTROLS = ['1+0', '3+2', '5+0', '10+0'];

export default function ChallengeFriendCard({ isAuthenticated, onRequireAuth }) {
  const addToast = useUiStore((s) => s.addToast);
  const [timeControl, setTimeControl] = useState('5+0');
  const [color, setColor] = useState('random');
  const [rated, setRated] = useState(true);
  const [loading, setLoading] = useState(false);
  const [challengeLink, setChallengeLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const handleCreateChallenge = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    if (loading) return;

    setLoading(true);
    setError('');
    setCopied(false);
    try {
      const data = await gameApi.createChallenge({ timeControl, color, rated });
      const challenge = data?.challenge || data;
      const link =
        challenge?.url ||
        challenge?.inviteUrl ||
        (challenge?.gameId
          ? `${window.location.origin}/game/${challenge.gameId}`
          : challenge?.code
            ? `${window.location.origin}/game/${challenge.code}`
            : '');

      if (!link) {
        throw new Error('Challenge created, but no invite link was returned by the server.');
      }

      setChallengeLink(link);
      addToast({
        type: 'success',
        title: 'Challenge link ready',
        message: 'Share this URL with your friend to start playing.',
      });
    } catch (err) {
      const msg = err.message || 'Unable to create friend challenge.';
      setError(msg);
      addToast({ type: 'error', title: 'Challenge failed', message: msg });
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!challengeLink) return;
    try {
      await navigator.clipboard.writeText(challengeLink);
      setCopied(true);
      addToast({ type: 'success', title: 'Copied', message: 'Challenge link copied to clipboard.' });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Copy the link manually.' });
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">Challenge a Friend</h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Generate a private invite link with your preferred rules.
          </p>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#769656]/20 text-[#9fc478]">
          <Swords className="h-4.5 w-4.5" />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
        <div>
          <label htmlFor="challenge-tc" className="mb-1 block text-[var(--text-secondary)]">
            Time Control
          </label>
          <select
            id="challenge-tc"
            value={timeControl}
            onChange={(e) => setTimeControl(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-2 text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
          >
            {CHALLENGE_TIME_CONTROLS.map((tc) => (
              <option key={tc} value={tc}>
                {tc}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="challenge-color" className="mb-1 block text-[var(--text-secondary)]">
            Your Colour
          </label>
          <select
            id="challenge-color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-2 text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
          >
            <option value="random">Random</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
        </div>
      </div>

      <label className="mt-3 inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
        <input
          type="checkbox"
          checked={rated}
          onChange={(e) => setRated(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-[var(--border-subtle)] bg-[var(--background)] accent-[#F5A524]"
        />
        Rated game (affects Elo)
      </label>

      <button
        type="button"
        disabled={loading}
        onClick={handleCreateChallenge}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[#F5A524]/50 hover:bg-[var(--surface-hover)] disabled:opacity-60 transition-colors"
      >
        <Link2 className="h-4 w-4 text-[#F5A524]" />
        {loading ? 'Creating Invite...' : 'Generate Challenge Link'}
      </button>

      {error ? (
        <p role="alert" className="mt-2.5 text-xs text-[#E5484D]">
          {error}
        </p>
      ) : null}

      {challengeLink ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#F5A524]/30 bg-[var(--background)] p-2">
          <input
            type="text"
            readOnly
            value={challengeLink}
            aria-label="Challenge invite URL"
            className="min-w-0 flex-1 bg-transparent px-1 text-xs text-[var(--text-primary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md bg-[#F5A524] px-2.5 py-1.5 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
