import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Link2, Swords, X } from 'lucide-react';
import { gameApi } from '../../services/game.api';
import { SOCKET_EVENTS } from '../../socket/gameEvents';
import { getSocket } from '../../socket/socket';
import { useUiStore } from '../../store/uiStore';

const CHALLENGE_TIME_CONTROLS = ['1+0', '3+2', '5+0', '10+0'];

export default function ChallengeFriendCard({ isAuthenticated, onRequireAuth }) {
  const navigate = useNavigate();
  const addToast = useUiStore((s) => s.addToast);
  const [timeControl, setTimeControl] = useState('5+0');
  const [color, setColor] = useState('random');
  const [rated, setRated] = useState(true);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [activeChallenge, setActiveChallenge] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  // Redirect creator automatically when friend accepts the challenge link
  useEffect(() => {
    if (!activeChallenge?.code || !isAuthenticated) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const onAccepted = (payload) => {
      if (
        payload?.gameId &&
        (payload.code === activeChallenge.code || payload.gameId === activeChallenge.gameId)
      ) {
        addToast({
          type: 'success',
          title: 'Challenge accepted!',
          message: `${payload.acceptedBy?.username || 'Your friend'} joined the game.`,
        });
        setActiveChallenge(null);
        navigate(`/game/${payload.gameId}`);
      }
    };

    socket.on(SOCKET_EVENTS.CHALLENGE_ACCEPTED, onAccepted);
    return () => {
      socket.off(SOCKET_EVENTS.CHALLENGE_ACCEPTED, onAccepted);
    };
  }, [activeChallenge, isAuthenticated, navigate, addToast]);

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
      const code = challenge?.code;
      const gameId = challenge?.gameId || data?.gameId;
      const link =
        challenge?.url ||
        challenge?.inviteUrl ||
        (code
          ? `${window.location.origin}/challenge/${code}`
          : gameId
            ? `${window.location.origin}/game/${gameId}`
            : '');

      if (!link) {
        throw new Error('Challenge created, but no invite link was returned by the server.');
      }

      setActiveChallenge({ code, gameId, url: link });
      addToast({
        type: 'success',
        title: 'Challenge link ready',
        message: 'Share this URL with your friend. You will enter the board automatically when they accept.',
      });
    } catch (err) {
      const msg = err.message || 'Unable to create friend challenge.';
      setError(msg);
      addToast({ type: 'error', title: 'Challenge failed', message: msg });
    } finally {
      setLoading(false);
    }
  };

  const handleCancelChallenge = async () => {
    if (!activeChallenge?.code || cancelling) return;
    setCancelling(true);
    try {
      await gameApi.cancelChallenge(activeChallenge.code);
      setActiveChallenge(null);
      addToast({
        type: 'info',
        title: 'Challenge cancelled',
        message: 'The invite link is no longer active.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could not cancel',
        message: err.message || 'Unable to cancel challenge.',
      });
    } finally {
      setCancelling(false);
    }
  };

  const handleCopy = async () => {
    if (!activeChallenge?.url) return;
    try {
      await navigator.clipboard.writeText(activeChallenge.url);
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
            disabled={Boolean(activeChallenge)}
            onChange={(e) => setTimeControl(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-2 text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none disabled:opacity-60"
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
            disabled={Boolean(activeChallenge)}
            onChange={(e) => setColor(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-2 text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none disabled:opacity-60"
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
          disabled={Boolean(activeChallenge)}
          onChange={(e) => setRated(e.target.checked)}
          className="h-3.5 w-3.5 rounded border-[var(--border-subtle)] bg-[var(--background)] accent-[#F5A524]"
        />
        Rated game (affects Elo)
      </label>

      {!activeChallenge ? (
        <button
          type="button"
          disabled={loading}
          onClick={handleCreateChallenge}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:border-[#F5A524]/50 hover:bg-[var(--surface-hover)] disabled:opacity-60 transition-colors"
        >
          <Link2 className="h-4 w-4 text-[#F5A524]" />
          {loading ? 'Creating Invite...' : 'Generate Challenge Link'}
        </button>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-[#F5A524]/30 bg-[var(--background)] p-2">
            <input
              type="text"
              readOnly
              value={activeChallenge.url}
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

          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => navigate(`/game/${activeChallenge.gameId}`)}
              className="font-semibold text-[#F5A524] hover:underline"
            >
              Enter waiting room &rarr;
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancelChallenge}
              className="inline-flex items-center gap-1 text-[#E5484D] hover:underline disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
              {cancelling ? 'Cancelling...' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" className="mt-2.5 text-xs text-[#E5484D]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
