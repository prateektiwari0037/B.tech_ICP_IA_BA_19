import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Check,
  Eye,
  Flame,
  GraduationCap,
  Heart,
  History,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import AppLayout from '../components/layout/AppLayout';
import Modal from '../components/common/Modal';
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

const HERO_POSITION = [
  '♜♞♝♛♚♝♞♜',
  '♟♟♟♟.♟♟♟',
  '........',
  '....♟...',
  '....♙...',
  '........',
  '♙♙♙♙.♙♙♙',
  '♖♘♗♕♔♗♘♖',
];

const MATCH_INTRO_DURATION_MS = 1450;

const INTRO_COPY = {
  quick: {
    authTitle: 'Finding a worthy rival…',
    guestTitle: 'Your next game is waiting…',
    authBody: 'May your moves be clever and your match a good one.',
    guestBody: 'Sign in after the board is set to join the rated arena.',
  },
  online: {
    authTitle: 'Finding an online rival…',
    guestTitle: 'Preparing online arena…',
    authBody: 'May your moves be clever and your match a good one.',
    guestBody: 'Sign in after the board is set to play rated online matches.',
  },
  ai: {
    authTitle: 'Setting up Stockfish AI…',
    guestTitle: 'Setting up Stockfish AI…',
    authBody: 'Sharpening calculations for your match against Stockfish.',
    guestBody: 'Sign in after the board is set to play Stockfish AI.',
  },
  local: {
    authTitle: 'Preparing local friend board…',
    guestTitle: 'Preparing local friend board…',
    authBody: 'Pass & play with a friend on one device — no AI interference.',
    guestBody: 'Pass & play with a friend on one device — no AI interference.',
  },
  friend: {
    authTitle: 'Inviting a friend to play…',
    guestTitle: 'Inviting a friend to play…',
    authBody: 'Choose your time control and share a private challenge link.',
    guestBody: 'Sign in after the board is set to send a friend challenge link.',
  },
};

function MatchIntroModal({ isAuthenticated, mode = 'quick', onCancel }) {
  const copy = INTRO_COPY[mode] || INTRO_COPY.quick;
  const heading = isAuthenticated ? copy.authTitle : copy.guestTitle;
  const subtext = isAuthenticated ? copy.authBody : copy.guestBody;

  return (
    <Modal
      isOpen
      onClose={onCancel}
      title="A great game starts here"
      maxWidth="max-w-md"
      closeOnBackdrop={false}
    >
      <div className="text-center">
        <p className="mb-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5A524]">
          A little good-game energy
        </p>

        <div
          role="img"
          aria-label="Two chess pawns meet and share a heart"
          className="match-intro-board mx-auto grid grid-cols-5 overflow-hidden rounded-xl border border-[var(--border-subtle)]"
        >
          {Array.from({ length: 25 }, (_, index) => {
            const row = Math.floor(index / 5);
            const column = index % 5;
            const whitePawn = row === 2 && column === 1;
            const blackPawn = row === 2 && column === 3;

            return (
              <div
                key={index}
                className={`relative flex aspect-square items-center justify-center ${
                  (row + column) % 2 === 0
                    ? 'bg-[var(--board-dark)]'
                    : 'bg-[var(--board-light)]'
                }`}
              >
                {whitePawn ? (
                  <span className="match-intro-piece match-intro-piece-light">♙</span>
                ) : null}
                {blackPawn ? (
                  <span className="match-intro-piece match-intro-piece-dark">♟</span>
                ) : null}
              </div>
            );
          })}
          <Heart className="match-intro-heart" fill="currentColor" aria-hidden="true" />
          <Sparkles className="match-intro-sparkle" aria-hidden="true" />
        </div>

        <h3 className="mt-5 text-lg font-bold text-[var(--text-primary)]">{heading}</h3>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[var(--text-secondary)]">
          {subtext}
        </p>

        <div className="match-intro-progress mt-5 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
          <span />
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="mt-4 rounded-lg px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
      </div>
    </Modal>
  );
}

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
  const [matchIntroMode, setMatchIntroMode] = useState(null);
  const matchIntroTimer = useRef(null);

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
    const timer = setInterval(() => {
      fetchLiveGames();
    }, 15000);
    return () => clearInterval(timer);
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

  const launchWithIntro = (mode, action) => {
    if (matchIntroTimer.current !== null) {
      window.clearTimeout(matchIntroTimer.current);
      matchIntroTimer.current = null;
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      action();
      return;
    }

    setMatchIntroMode(mode);
    matchIntroTimer.current = window.setTimeout(() => {
      matchIntroTimer.current = null;
      setMatchIntroMode(null);
      action();
    }, MATCH_INTRO_DURATION_MS);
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

  const handleQuickMatch = () => {
    launchWithIntro('quick', () => handleJoinQueue('3+2', true));
  };

  const handleChallengeFriend = () => {
    launchWithIntro('friend', () => {
      navigate('/challenge');
    });
  };

  const handlePlayAi = () => {
    launchWithIntro('ai', () => navigate('/ai'));
  };

  const handlePlayLocal = () => {
    launchWithIntro('local', () => navigate('/local'));
  };

  const handleCancelMatchIntro = () => {
    if (matchIntroTimer.current !== null) {
      window.clearTimeout(matchIntroTimer.current);
      matchIntroTimer.current = null;
    }
    setMatchIntroMode(null);
  };

  useEffect(
    () => () => {
      if (matchIntroTimer.current !== null) {
        window.clearTimeout(matchIntroTimer.current);
      }
    },
    []
  );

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
      <div className="space-y-8 sm:space-y-10">
        <section className="landing-hero relative isolate overflow-hidden rounded-3xl border border-[var(--border-subtle)]">
          <div className="landing-hero-grid relative z-10 grid gap-9 p-5 sm:p-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-8 lg:p-10 xl:p-12">
            <div className="landing-enter">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--background)]/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                <span className="landing-live-dot h-2 w-2 rounded-full bg-[#46a758]" />
                The arena is live
              </div>

              <h1 className="mt-5 max-w-2xl text-4xl font-black leading-[1.03] tracking-tight text-[var(--text-primary)] sm:text-5xl xl:text-6xl">
                {isAuthenticated && user ? (
                  <>
                    <span className="block">Welcome back, {user.username}</span>
                    <span className="mt-2 block text-[var(--text-secondary)]">
                      Ready for your next{' '}
                      <span className="landing-accent-text">victory?</span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="block">Make your next</span>
                    <span className="mt-2 block landing-accent-text">move legendary.</span>
                  </>
                )}
              </h1>

              <p className="mt-5 max-w-xl text-sm leading-6 text-[var(--text-secondary)] sm:text-base">
                {isAuthenticated
                  ? 'Your board is waiting. Climb the ratings, challenge a friend, or test your edge against AI.'
                  : 'Find your rival, challenge a friend, or take on the machine. Every great game starts with one move.'}
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                {!isAuthenticated ? (
                  <button
                    type="button"
                    onClick={handleQuickMatch}
                    className="landing-primary-cta inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5A524] px-5 py-3 text-sm font-bold text-[#161512] shadow-lg shadow-[#F5A524]/15 transition-all hover:-translate-y-0.5 hover:bg-[#ffb43b] hover:shadow-xl"
                  >
                    <Swords className="h-4 w-4" />
                    Play a quick match
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleChallengeFriend}
                    className="landing-primary-cta inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5A524] px-5 py-3 text-sm font-bold text-[#161512] shadow-lg shadow-[#F5A524]/15 transition-all hover:-translate-y-0.5 hover:bg-[#ffb43b] hover:shadow-xl"
                  >
                    <Swords className="h-4 w-4" />
                    Challenge a Friend
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePlayAi}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/75 px-5 py-3 text-sm font-semibold text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:border-[#F5A524]/45 hover:bg-[var(--surface-elevated)]"
                >
                  <Bot className="h-4 w-4 text-[#F5A524]" />
                  Play vs AI
                </button>
                <button
                  type="button"
                  onClick={handlePlayLocal}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/75 px-5 py-3 text-sm font-semibold text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:border-[#769656]/60 hover:bg-[var(--surface-elevated)]"
                >
                  <Users className="h-4 w-4 text-[#769656]" />
                  Play with Local Friend
                </button>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-xs text-[var(--text-secondary)]">
                <div className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#46a758]" />
                  <span>
                    <strong className="font-mono-tabular text-[var(--text-primary)]">
                      {onlineCount !== null ? onlineCount : '—'}
                    </strong>{' '}
                    players online
                  </span>
                </div>
                <span className="hidden h-4 w-px bg-[var(--border-subtle)] sm:block" />
                <div className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4 text-[#46a758]" />
                  Fair-play matchmaking
                </div>
                <div className="inline-flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#F5A524]" />
                  AI game review
                </div>
                <div className="inline-flex items-center gap-2">
                  <Eye className="h-4 w-4 text-[var(--text-muted)]" />
                  Watch live games
                </div>
              </div>

              {isAuthenticated ? (
                <div className="mt-8 grid max-w-md grid-cols-3 gap-2.5">
                  {[
                    { label: 'Bullet', value: ratings.bullet, icon: Flame },
                    { label: 'Blitz', value: ratings.blitz, icon: Zap },
                    { label: 'Rapid', value: ratings.rapid, icon: Timer },
                  ].map(({ label, value, icon: Icon }) => (
                    <div
                      key={label}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)]/70 px-3 py-2.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <Icon className="h-3.5 w-3.5 text-[#F5A524]" />
                        {label}
                      </div>
                      <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="landing-board-stage landing-enter landing-delay-2 relative mx-auto w-full max-w-[440px]">
              <div className="landing-board-orbit" aria-hidden="true" />
              <div className="landing-board-float relative z-10 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)]/95 p-3 shadow-[0_28px_90px_rgba(0,0,0,0.35)] backdrop-blur-md sm:p-4">
                <div className="mb-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className="landing-live-dot h-2 w-2 rounded-full bg-[#46a758]" />
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                      Board preview
                    </span>
                  </div>
                  <span className="font-mono-tabular rounded-md border border-[var(--border-subtle)] bg-[var(--background)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">
                    3 + 2 BLITZ
                  </span>
                </div>

                <div
                  role="img"
                  aria-label="Decorative chessboard showing a tense opening position"
                  className="landing-chessboard grid aspect-square grid-cols-8 overflow-hidden rounded-lg border border-black/25"
                >
                  {HERO_POSITION.flatMap((rank, row) =>
                    [...rank].map((piece, column) => {
                      const darkSquare = (row + column) % 2 === 0;
                      const isWhitePiece = row >= 4;
                      const isMoveSquare = (row === 3 && column === 4) || (row === 4 && column === 4);
                      return (
                        <div
                          key={`${row}-${column}`}
                          className={`relative flex aspect-square items-center justify-center ${
                            darkSquare ? 'bg-[var(--board-dark)]' : 'bg-[var(--board-light)]'
                          } ${isMoveSquare ? 'landing-move-square' : ''}`}
                        >
                          {piece !== '.' ? (
                            <span
                              className={`landing-chess-piece select-none ${
                                isWhitePiece ? 'landing-piece-light' : 'landing-piece-dark'
                              }`}
                            >
                              {piece}
                            </span>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-sm">
                      ♙
                    </div>
                    <p className="text-[11px] font-semibold text-[var(--text-primary)]">White</p>
                  </div>
                  <span className="font-mono-tabular rounded-md bg-[var(--background)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">
                    SAMPLE GAME
                  </span>
                  <div className="flex items-center gap-2 text-right">
                    <p className="text-[11px] font-semibold text-[var(--text-primary)]">Black</p>
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-sm">
                      ♟
                    </div>
                  </div>
                </div>
              </div>

              <div className="landing-float-card landing-float-card-top absolute -left-2 top-14 z-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/95 px-3 py-2 shadow-xl sm:-left-8">
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                  Opening move
                </p>
                <p className="mt-0.5 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  1. e4 e5
                </p>
              </div>
              <div className="landing-float-card landing-float-card-bottom absolute -right-1 bottom-14 z-20 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]/95 px-3 py-2 shadow-xl sm:-right-6">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F5A524]/15 text-[#F5A524]">
                  <Trophy className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--text-muted)]">
                    Your next win
                  </p>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Starts here</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="play-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5A524]">
                Choose your game
              </p>
              <h2
                id="play-heading"
                className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl"
              >
                Find your next challenge
              </h2>
            </div>
            <Link
              to="/leaderboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:text-[#F5A524]"
            >
              Explore the leaderboard
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="space-y-5 lg:col-span-2">
              <div id="matchmaking" className="landing-enter landing-delay-1 landing-card">
                <MatchmakingPanel
                  onJoinQueue={(tc, rated) => launchWithIntro('online', () => handleJoinQueue(tc, rated))}
                  onCancelQueue={handleCancelQueue}
                />
              </div>

              <div className="landing-enter landing-delay-2 landing-card">
                <LiveGames
                  games={liveGames}
                  loading={liveLoading}
                  error={liveError}
                  onRefresh={fetchLiveGames}
                />
              </div>
            </div>

            <div className="space-y-5">
              <div className="landing-enter landing-delay-1 landing-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      2 Players (No AI)
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Pass &amp; Play on one device with optional clocks — no AI or engine analysis.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#769656]/20 text-[#769656]">
                    <Users className="h-5 w-5" />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePlayLocal}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:border-[#769656]/60 hover:bg-[var(--surface-elevated)]"
                >
                  Play with Local Friend
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="landing-enter landing-delay-1 landing-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      Train with Stockfish
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Find your level, sharpen your tactics, and review every game.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5A524]/15 text-[#F5A524]">
                    <Bot className="h-5 w-5" />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePlayAi}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A524] py-2.5 text-sm font-semibold text-[#161512] transition-all hover:-translate-y-0.5 hover:bg-[#ffb43b]"
                >
                  Choose your opponent
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="landing-enter landing-delay-1 landing-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      Learn with AI Coach
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Guided interactive lessons and live chess Q&amp;A for beginners and improvers.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5A524]/15 text-[#F5A524]">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                </div>

                <Link
                  to="/learn"
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 py-2.5 text-sm font-semibold text-[#F5A524] transition-all hover:-translate-y-0.5 hover:bg-[#F5A524]/20"
                >
                  Open AI Chess Academy
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div id="challenge-friend" className="landing-enter landing-delay-2 landing-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      Challenge a Friend
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Generate a private invite link with your preferred time control and colour.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#769656]/20 text-[#769656]">
                    <Swords className="h-5 w-5" />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleChallengeFriend}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:border-[#F5A524]/50 hover:bg-[var(--surface-elevated)]"
                >
                  Open Friend Challenge
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="landing-enter landing-delay-3 landing-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[#F5A524]" />
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      Recent Performance
                    </h3>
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
                  <p className="text-xs text-[var(--text-secondary)]">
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
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {recentGames.map((g) => {
                      const id = g.id || g._id || g.gameId;
                      const opponent = g.opponent?.username || g.opponentName || 'Opponent';
                      const outcome = g.userOutcome || g.result?.outcome || g.status;
                      return (
                        <div key={id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--text-primary)]">vs {opponent}</p>
                            <p className="text-[var(--text-muted)]">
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
                                    : 'bg-[var(--surface-hover-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {outcome || 'Done'}
                            </span>
                            <Link
                              to={`/review/${id}`}
                              className="rounded border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
        </section>
      </div>
      {matchIntroMode ? (
        <MatchIntroModal
          isAuthenticated={isAuthenticated}
          mode={matchIntroMode}
          onCancel={handleCancelMatchIntro}
        />
      ) : null}
    </AppLayout>
  );
}
