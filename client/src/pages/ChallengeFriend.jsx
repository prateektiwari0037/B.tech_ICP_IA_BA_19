import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Swords, Users } from 'lucide-react';
import ChallengeFriendCard from '../components/lobby/ChallengeFriendCard';
import AppLayout from '../components/layout/AppLayout';
import { useSocket } from '../hooks/useSocket';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

export default function ChallengeFriend() {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const addToast = useUiStore((s) => s.addToast);

  // Keep Socket.io connected so CHALLENGE_ACCEPTED auto-redirects the creator to the game room
  useSocket({}, { autoConnect: isAuthenticated });

  const handleRequireAuth = () => {
    addToast({
      type: 'info',
      title: 'Sign in required',
      message: 'Please sign in to create a friend challenge link.',
    });
    navigate('/login');
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl py-4 sm:py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#769656]/20 text-[#769656]">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)]">
                Challenge a Friend
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Configure your match settings and share a private invite link.
              </p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Lobby
          </Link>
        </div>

        <ChallengeFriendCard
          isAuthenticated={isAuthenticated}
          onRequireAuth={handleRequireAuth}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/70 p-4 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-[#F5A524]" />
              <span>Real-time Invite Sync</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              Once your friend opens and accepts your link, both of you automatically enter the live game room.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/70 p-4 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-[#46a758]" />
              <span>Rated or Casual</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              Toggle Rated to update official Elo ratings, or uncheck it for relaxed unrated practice with friends.
            </p>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
