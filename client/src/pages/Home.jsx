import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Flame, History, Timer, Users, Zap } from 'lucide-react';
import AppLayout from '../components/layout/AppLayout';
import ChallengeFriendCard from '../components/lobby/ChallengeFriendCard';
import LiveGames from '../components/lobby/LiveGames';
import MatchmakingPanel from '../components/lobby/MatchmakingPanel';
import EmptyState from '../components/common/EmptyState';
import Loader from '../components/common/Loader';
import { useSocket } from '../hooks/useSocket';
import { gameApi } from '../services/game.api';
import { profileApi } from '../services/profile.api';
import { SOCKET_EVENTS } from '../socket/gameEvents';
import { connectSocket, getSocket } from '../socket/socket';
import { useAuthStore } from '../store/authStore';
import { useMatchmakingStore } from '../store/matchmakingStore';
import { useUiStore } from '../store/uiStore';
import { formatRelativeDate, formatTimeControl } from '../utils/formatters';

export default function Home() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const addToast = useUiStore((s) => s.addToast);

  const startSearch = useMatchmakingStore((s) => s.startSearch);
  const cancelSearch = useMatchmakingStore((s) => s.cancelSearch);
  const setQueueError = useMatchmakingStore((s) => s.setError);
  const inQueue = useMatchmakingStore((s) => s.inQueue);

  const [onlineCount, setOnlineCount] = useState(null);
  const [liveGames, setLiveGames] = useState([]);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState('');

  const [recentGames, setRecentGames] = useState([]);
  const [recentLoading, setRecentLoading] = useState(false);

  const fetchLiveGames = useCallback(async () => {
    setLiveLoading(true);
    setLiveError('');
    try {
      const data = await gameApi.getLiveGames();
      const list = Array.isArray(data) ? data : data?.games || [];
      setLiveGames(list);
    } catch (err) {
      setLiveError(err.message || 'Unable to fetch live games.');
    } finally {
      setLiveLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveGames();
  }, [fetchLiveGames]);

  useEffect(() => {
    if (!isAuthenticated || !user?.username) {
      setRecentGames([]);
      return;
    }
    let cancelled = false;
    setRecentLoading(true);
    profileApi
      .getUserGames(user.username, { limit: 5 })
      .then((data) => {
        if (!cancelled) {
          setRecentGames(Array.isArray(data) ? data : data?.games || []);
        }
      })
      .catch(() => {
        if (!cancelled) setRecentGames([]);
      })
      .finally(() => {
        if (!cancelled) setRecentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.username]);

  const socketHandlers = useMemo(
    () => ({
      [SOCKET_EVENTS.MATCH_FOUND]: (payload) => {
        const gameId = payload?.gameId || payload?.id || payload?.game?._id || payload?.game?.id;
        cancelSearch();
        if (gameId) {
          addToast({
            type: 'success',
            title: 'Match found!',
            message: 'Entering the game room...',
          });
          navigate(`/game/${gameId}`);
        }
      },
      [SOCKET_EVENTS.GAME_ERROR]: (payload) => {
        if (useMatchmakingStore.getState().inQueue) {
          const msg = payload?.message || 'Matchmaking error occurred.';
          setQueueError(msg);
          addToast({ type: 'error', title: 'Queue error', message: msg });
        }
      },
      [SOCKET_EVENTS.ONLINE_COUNT]: (payload) => {
        const count = typeof payload === 'number' ? payload : payload?.count;
        if (count !== undefined && count !== null) {
          setOnlineCount(Number(count));
        }
      },
    }),
    [addToast, cancelSearch, navigate, setQueueError]
  );

  useSocket(socketHandlers, { autoConnect: isAuthenticated });

  const handleRequireAuth = () => {
    addToast({
      type: 'info',
      title: 'Sign in required',
      message: 'Please sign in to play rated multiplayer games.',
    });
    navigate('/login');
  };

  const handleJoinQueue = (timeControl, rated) => {
    if (!isAuthenticated) {
      handleRequireAuth();
      return;
    }

    const socket = connectSocket();
    startSearch(timeControl, rated);
    socket.emit(SOCKET_EVENTS.QUEUE_JOIN, {
      timeControl,
      rated,
    });
  };

  const handleCancelQueue = () => {
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit(SOCKET_EVENTS.QUEUE_LEAVE);
    }
    cancelSearch();
  };

  // Leave queue if user leaves page while searching
  useEffect(() => {
    return () => {
      if (inQueue) {
        const socket = getSocket();
        if (socket?.connected) {
          socket.emit(SOCKET_EVENTS.QUEUE_LEAVE);
        }
        cancelSearch();
      }
    };
  }, [inQueue, cancelSearch]);

  const ratings = user?.ratings || { bullet: 1200, blitz: 1200, rapid: 1200 };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Welcome Banner */}
        <section className="rounded-2xl border border-white/8 bg-[#262421] p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#eceae4]">
                {isAuthenticated && user
                  ? `Welcome back, ${user.username}`
                  : 'Online Chess Arena'}
              </h1>
              <p className="mt-1 text-sm text-[#a8a49c]">
                {isAuthenticated
                  ? 'Choose a time control to enter matchmaking, or sharpen your tactics against Stockfish.'
                  : 'Sign in to compete in rated matches, track your Elo progression, and unlock AI game review.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#161512] px-3 py-2 text-xs text-[#a8a49c]">
                <Users className="h-4 w-4 text-[#46a758]" />
                <span>
                  Online Players:{' '}
                  <strong className="font-mono-tabular text-[#eceae4]">
                    {onlineCount !== null ? onlineCount : '—'}
                  </strong>
                </span>
              </div>

              {!isAuthenticated ? (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-4 py-2 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
                >
                  Sign in to Play
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : null}
            </div>
          </div>

          {/* User Ratings Row */}
          {isAuthenticated ? (
            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-white/8 bg-[#161512] p-3.5">
                <div className="flex items-center gap-2 text-xs text-[#a8a49c]">
                  <Flame className="h-3.5 w-3.5 text-[#F5A524]" />
                  <span>Bullet</span>
                </div>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#eceae4]">
                  {ratings.bullet}
                </p>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#161512] p-3.5">
                <div className="flex items-center gap-2 text-xs text-[#a8a49c]">
                  <Zap className="h-3.5 w-3.5 text-[#F5A524]" />
                  <span>Blitz</span>
                </div>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#eceae4]">
                  {ratings.blitz}
                </p>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#161512] p-3.5">
                <div className="flex items-center gap-2 text-xs text-[#a8a49c]">
                  <Timer className="h-3.5 w-3.5 text-[#F5A524]" />
                  <span>Rapid</span>
                </div>
                <p className="font-mono-tabular mt-1 text-xl font-bold text-[#eceae4]">
                  {ratings.rapid}
                </p>
              </div>
            </div>
          ) : null}
        </section>

        {/* Main Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <MatchmakingPanel
              onJoinQueue={handleJoinQueue}
              onCancelQueue={handleCancelQueue}
            />

            <LiveGames
              games={liveGames}
              loading={liveLoading}
              error={liveError}
              onRefresh={fetchLiveGames}
            />
          </div>

          <div className="space-y-6">
            {/* Play 2 Players (Pass & Play, No AI) Card */}
            <div className="rounded-2xl border border-white/8 bg-[#262421] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#eceae4]">2 Players (No AI)</h3>
                  <p className="mt-0.5 text-xs text-[#a8a49c]">
                    Pass &amp; Play on one device with optional clocks — no AI or engine analysis.
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#769656]/25 text-[#9fc478]">
                  <Users className="h-5 w-5" />
                </div>
              </div>

              <Link
                to="/local"
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#161512] py-2.5 text-sm font-semibold text-[#eceae4] hover:border-[#769656] hover:text-[#9fc478] transition-colors"
              >
                Play 2 Players Locally
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Play vs AI Card */}
            <div className="rounded-2xl border border-white/8 bg-[#262421] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#eceae4]">Play vs Stockfish AI</h3>
                  <p className="mt-0.5 text-xs text-[#a8a49c]">
                    8 calibrated difficulty levels with unrated practice and full post-game review.
                  </p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5A524]/15 text-[#F5A524]">
                  <Bot className="h-5 w-5" />
                </div>
              </div>

              <Link
                to="/ai"
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A524] py-2.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
              >
                Start AI Match
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Challenge Friend */}
            <ChallengeFriendCard
              isAuthenticated={isAuthenticated}
              onRequireAuth={handleRequireAuth}
            />

            {/* Recent Performance */}
            <div className="rounded-2xl border border-white/8 bg-[#262421] p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#F5A524]" />
                  <h3 className="text-base font-semibold text-[#eceae4]">Recent Performance</h3>
                </div>
                {isAuthenticated && user?.username ? (
                  <Link
                    to={`/u/${user.username}`}
                    className="text-xs font-medium text-[#F5A524] hover:underline"
                  >
                    View all
                  </Link>
                ) : null}
              </div>

              {!isAuthenticated ? (
                <p className="text-xs text-[#a8a49c]">
                  Sign in to view your recent matches and accuracy trends.
                </p>
              ) : recentLoading ? (
                <div className="py-6">
                  <Loader size="sm" label="Loading recent games..." />
                </div>
              ) : recentGames.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No completed games"
                  description="Your recent match results will appear here once you complete a game."
                  className="p-5"
                />
              ) : (
                <div className="divide-y divide-white/8">
                  {recentGames.map((g) => {
                    const id = g.id || g._id || g.gameId;
                    const opponent = g.opponent?.username || g.opponentName || 'Opponent';
                    const outcome = g.userOutcome || g.result?.outcome || g.status;
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#eceae4]">vs {opponent}</p>
                          <p className="text-[#78746c]">
                            {formatTimeControl(g.timeControl)} &bull; {formatRelativeDate(g.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 font-semibold uppercase ${
                              outcome === 'win'
                                ? 'bg-[#46a758]/15 text-[#46a758]'
                                : outcome === 'loss'
                                  ? 'bg-[#E5484D]/15 text-[#E5484D]'
                                  : 'bg-white/10 text-[#a8a49c]'
                            }`}
                          >
                            {outcome || 'Done'}
                          </span>
                          <Link
                            to={`/review/${id}`}
                            className="rounded border border-white/10 px-2 py-1 text-[#a8a49c] hover:text-[#eceae4]"
                          >
                            Review
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
