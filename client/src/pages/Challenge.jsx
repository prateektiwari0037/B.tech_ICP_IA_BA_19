import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Clock, ShieldAlert, Swords, X } from 'lucide-react';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import AppLayout from '../components/layout/AppLayout';
import { gameApi } from '../services/game.api';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { formatTimeControl } from '../utils/formatters';

export default function Challenge() {
  const { code } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const addToast = useUiStore((s) => s.addToast);

  const [challenge, setChallenge] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchChallenge = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await gameApi.getChallenge(code);
      setChallenge(data?.challenge || data);
    } catch (err) {
      setError(err.message || 'Challenge invitation could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    fetchChallenge();
  }, [fetchChallenge]);

  const handleAccept = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }
    setBusy(true);
    try {
      const data = await gameApi.acceptChallenge(code);
      const gameId = data?.gameId || challenge?.gameId;
      addToast({
        type: 'success',
        title: 'Challenge accepted!',
        message: 'Entering game room...',
      });
      navigate(`/game/${gameId}`);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Cannot accept challenge',
        message: err.message || 'Failed to accept challenge.',
      });
      fetchChallenge();
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await gameApi.cancelChallenge(code);
      addToast({ type: 'info', title: 'Challenge cancelled', message: 'Invite deactivated.' });
      fetchChallenge();
    } catch (err) {
      addToast({ type: 'error', title: 'Cancel failed', message: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader label="Loading challenge invitation..." size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (error || !challenge) {
    return (
      <AppLayout>
        <div className="mx-auto max-w-lg py-12">
          <ErrorState
            title="Invalid Challenge Link"
            message={error || 'This invitation link does not exist.'}
            onRetry={fetchChallenge}
          />
        </div>
      </AppLayout>
    );
  }

  const isCreator = user && challenge.from && String(user.id) === String(challenge.from.id);
  const status = String(challenge.status || 'waiting').toLowerCase();
  const isWaiting = status === 'waiting';

  return (
    <AppLayout>
      <div className="mx-auto max-w-md py-10">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F5A524]/15 text-[#F5A524]">
              <Swords className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)]">Friend Challenge</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                From <strong className="text-[var(--text-primary)]">{challenge.from?.username}</strong>{' '}
                ({challenge.from?.rating ?? 1200})
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3.5 text-center text-xs">
            <div>
              <p className="text-[var(--text-muted)]">Time</p>
              <p className="font-mono-tabular mt-1 font-bold text-[#F5A524]">
                {formatTimeControl(challenge.timeControl)}
              </p>
            </div>
            <div>
              <p className="text-[var(--text-muted)]">Mode</p>
              <p className="mt-1 font-bold text-[var(--text-primary)]">
                {challenge.rated ? 'Rated' : 'Casual'}
              </p>
            </div>
            <div>
              <p className="text-[var(--text-muted)]">Status</p>
              <p className="mt-1 font-bold capitalize text-[var(--text-primary)]">{status}</p>
            </div>
          </div>

          {!isWaiting ? (
            <div className="flex items-center gap-2 rounded-xl border border-[#E5484D]/30 bg-[#E5484D]/10 p-3.5 text-xs text-[#E5484D]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                {status === 'accepted'
                  ? 'This challenge has already been accepted.'
                  : status === 'cancelled'
                    ? 'This challenge was cancelled by the creator.'
                    : 'This challenge link has expired.'}
              </span>
            </div>
          ) : isCreator ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl border border-[#F5A524]/30 bg-[#F5A524]/10 p-3.5 text-xs text-[#F5A524]">
                <Clock className="h-4 w-4 shrink-0" />
                <span>Waiting for your friend to open and accept this invite link.</span>
              </div>
              <div className="flex gap-2.5">
                <Link
                  to={`/game/${challenge.gameId}`}
                  className="flex-1 rounded-xl bg-[#F5A524] py-2.5 text-center text-sm font-semibold text-[#161512] hover:bg-[#ffb43b]"
                >
                  Open Waiting Room
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCancel}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5484D]/40 px-4 py-2.5 text-sm font-semibold text-[#E5484D] hover:bg-[#E5484D]/10 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleAccept}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#46a758] py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {isAuthenticated
                ? busy
                  ? 'Joining Match...'
                  : 'Accept & Start Game'
                : 'Sign In to Accept Challenge'}
            </button>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
