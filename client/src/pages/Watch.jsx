import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BarChart3, Check, Copy, Eye } from 'lucide-react';
import BoardControls from '../components/board/BoardControls';
import ChessBoard from '../components/board/ChessBoard';
import ChessClock from '../components/clock/ChessClock';
import ConnectionStatus from '../components/clock/ConnectionStatus';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import MoveList from '../components/game/MoveList';
import PlayerCard from '../components/game/PlayerCard';
import AppLayout from '../components/layout/AppLayout';
import { useSocket } from '../hooks/useSocket';
import { gameApi } from '../services/game.api';
import { SOCKET_EVENTS } from '../socket/gameEvents';
import { getSocket } from '../socket/socket';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { getLastMoveSquares } from '../utils/chessHelpers';
import { formatTimeControl } from '../utils/formatters';
import { playChessSound } from '../utils/sound';

export default function Watch() {
  const { id: gameId } = useParams();
  const soundEnabled = useUiStore((s) => s.soundEnabled);

  const fen = useGameStore((s) => s.fen);
  const turn = useGameStore((s) => s.turn);
  const timeControl = useGameStore((s) => s.timeControl);
  const rated = useGameStore((s) => s.rated);
  const players = useGameStore((s) => s.players);
  const moves = useGameStore((s) => s.moves);
  const clocks = useGameStore((s) => s.clocks);
  const status = useGameStore((s) => s.status);
  const result = useGameStore((s) => s.result);
  const spectatorCount = useGameStore((s) => s.spectatorCount);
  const error = useGameStore((s) => s.error);

  const setLoading = useGameStore((s) => s.setLoading);
  const setError = useGameStore((s) => s.setError);
  const applyServerState = useGameStore((s) => s.applyServerState);
  const applyServerMove = useGameStore((s) => s.applyServerMove);
  const setGameOver = useGameStore((s) => s.setGameOver);
  const setSpectatorCount = useGameStore((s) => s.setSpectatorCount);
  const resetGame = useGameStore((s) => s.resetGame);

  const [orientation, setOrientation] = useState('white');
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyWatchLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const fetchGame = useCallback(async () => {
    setLoading(gameId);
    try {
      const data = await gameApi.getGame(gameId);
      applyServerState(data);
    } catch (err) {
      setError(err.message || 'Unable to load this live game.');
    }
  }, [gameId, setLoading, applyServerState, setError]);

  useEffect(() => {
    fetchGame();
    return () => {
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit(SOCKET_EVENTS.GAME_SPECTATE_LEAVE, { gameId });
      }
      resetGame();
    };
  }, [gameId, fetchGame, resetGame]);

  const socketHandlers = useMemo(
    () => ({
      [SOCKET_EVENTS.GAME_STATE]: (payload) => applyServerState(payload),
      [SOCKET_EVENTS.GAME_MOVED]: (payload) => {
        applyServerMove(payload);
        const san = payload?.move?.san || payload?.san || '';
        playChessSound(san.includes('x') ? 'capture' : 'move', soundEnabled);
      },
      [SOCKET_EVENTS.GAME_OVER]: (payload) => {
        setGameOver(payload);
        playChessSound('gameEnd', soundEnabled);
      },
      [SOCKET_EVENTS.SPECTATOR_COUNT]: (payload) => {
        const count = typeof payload === 'number' ? payload : payload?.count;
        setSpectatorCount(count);
      },
    }),
    [applyServerState, applyServerMove, setGameOver, setSpectatorCount, soundEnabled]
  );

  const { socket, connectionStatus } = useSocket(socketHandlers, { autoConnect: true });

  useEffect(() => {
    if (connectionStatus === 'connected' && gameId) {
      socket.emit(SOCKET_EVENTS.GAME_SPECTATE, { gameId });
    }
  }, [connectionStatus, gameId, socket]);

  const lastMove = useMemo(() => getLastMoveSquares(moves), [moves]);
  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';

  if (status === 'loading') {
    return (
      <AppLayout showFooter={false}>
        <div className="flex min-h-[70vh] items-center justify-center">
          <Loader label="Joining live broadcast..." size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (status === 'error') {
    return (
      <AppLayout showFooter={false}>
        <div className="mx-auto max-w-lg py-12">
          <ErrorState title="Broadcast unavailable" message={error} onRetry={fetchGame} />
        </div>
      </AppLayout>
    );
  }

  const isTopTurn = status === 'active' && ((topColor === 'white' && turn === 'w') || (topColor === 'black' && turn === 'b'));
  const isBottomTurn = status === 'active' && ((bottomColor === 'white' && turn === 'w') || (bottomColor === 'black' && turn === 'b'));

  return (
    <AppLayout showFooter={false} compact>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center">
          <div className="w-full max-w-[600px] space-y-2.5">
            <PlayerCard
              player={players[topColor]}
              color={topColor}
              isTurn={isTopTurn}
              clockSlot={
                <ChessClock
                  label={`${topColor} clock`}
                  timeMs={topColor === 'white' ? clocks.whiteMs : clocks.blackMs}
                  lastSyncAt={clocks.lastSyncAt}
                  isActive={isTopTurn}
                  running={clocks.running}
                />
              }
            />

            <ChessBoard
              fen={fen}
              orientation={orientation}
              interactive={false}
              lastMove={lastMove}
            />

            <PlayerCard
              player={players[bottomColor]}
              color={bottomColor}
              isTurn={isBottomTurn}
              clockSlot={
                <ChessClock
                  label={`${bottomColor} clock`}
                  timeMs={bottomColor === 'white' ? clocks.whiteMs : clocks.blackMs}
                  lastSyncAt={clocks.lastSyncAt}
                  isActive={isBottomTurn}
                  running={clocks.running}
                />
              }
            />
          </div>
        </div>

        <div className="lg:col-span-5 xl:col-span-4 space-y-3.5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F5A524]/15 px-2.5 py-1 text-xs font-semibold text-[#F5A524]">
                <Eye className="h-3.5 w-3.5" />
                <span>Spectating ({spectatorCount})</span>
              </div>
              <ConnectionStatus status={connectionStatus} />
            </div>

            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>
                {rated ? 'Rated' : 'Casual'} &bull;{' '}
                <strong className="font-mono-tabular text-[var(--text-primary)]">
                  {formatTimeControl(timeControl)}
                </strong>
              </span>
              <span className="capitalize font-medium text-[var(--text-primary)]">Status: {status}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[var(--text-muted)]">Read-only spectator view</span>
                <button
                  type="button"
                  onClick={handleCopyWatchLink}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {copiedLink ? <Check className="h-3 w-3 text-[#46a758]" /> : <Copy className="h-3 w-3" />}
                  {copiedLink ? 'Copied' : 'Share'}
                </button>
              </div>
              <BoardControls onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />
            </div>
          </div>

          {result ? (
            <div className="rounded-xl border border-[#F5A524]/40 bg-[#F5A524]/10 p-4 text-center space-y-2">
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {result.winner === 'draw' || !result.winner
                  ? 'Game Drawn'
                  : `${result.winner === 'white' ? 'White' : 'Black'} Wins`}
              </p>
              <p className="text-xs capitalize text-[var(--text-secondary)]">{result.reason || 'Completed'}</p>
              <Link
                to={`/review/${gameId}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-3.5 py-1.5 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Review Game
              </Link>
            </div>
          ) : null}

          <MoveList moves={moves} />
        </div>
      </div>
    </AppLayout>
  );
}
