import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Flag, ShieldAlert } from 'lucide-react';
import ChessBoard from '../components/board/ChessBoard';
import ChessClock from '../components/clock/ChessClock';
import ConnectionStatus from '../components/clock/ConnectionStatus';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import GameChat from '../components/game/GameChat';
import GameControls from '../components/game/GameControls';
import GameResultModal from '../components/game/GameResultModal';
import MoveList from '../components/game/MoveList';
import PlayerCard from '../components/game/PlayerCard';
import AppLayout from '../components/layout/AppLayout';
import { useSocket } from '../hooks/useSocket';
import { gameApi } from '../services/game.api';
import { SOCKET_EVENTS } from '../socket/gameEvents';
import { getSocket } from '../socket/socket';
import { useAuthStore } from '../store/authStore';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { getLastMoveSquares, validateLocalMove } from '../utils/chessHelpers';
import { formatTimeControl, getRatingCategory } from '../utils/formatters';
import { playChessSound } from '../utils/sound';

export default function Game() {
  const { id: gameId } = useParams();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const updateRatings = useAuthStore((s) => s.updateRatings);
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const addToast = useUiStore((s) => s.addToast);

  const fen = useGameStore((s) => s.fen);
  const turn = useGameStore((s) => s.turn);
  const moveNo = useGameStore((s) => s.moveNo);
  const timeControl = useGameStore((s) => s.timeControl);
  const rated = useGameStore((s) => s.rated);
  const players = useGameStore((s) => s.players);
  const moves = useGameStore((s) => s.moves);
  const clocks = useGameStore((s) => s.clocks);
  const status = useGameStore((s) => s.status);
  const result = useGameStore((s) => s.result);
  const drawOfferFrom = useGameStore((s) => s.drawOfferFrom);
  const opponentStatus = useGameStore((s) => s.opponentStatus);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const chatDisabled = useGameStore((s) => s.chatDisabled);
  const error = useGameStore((s) => s.error);

  const setLoading = useGameStore((s) => s.setLoading);
  const setError = useGameStore((s) => s.setError);
  const applyServerState = useGameStore((s) => s.applyServerState);
  const applyOptimisticMove = useGameStore((s) => s.applyOptimisticMove);
  const rollbackOptimisticMove = useGameStore((s) => s.rollbackOptimisticMove);
  const applyServerMove = useGameStore((s) => s.applyServerMove);
  const setGameOver = useGameStore((s) => s.setGameOver);
  const setDrawOfferFrom = useGameStore((s) => s.setDrawOfferFrom);
  const setRematchOfferFrom = useGameStore((s) => s.setRematchOfferFrom);
  const setOpponentStatus = useGameStore((s) => s.setOpponentStatus);
  const setChatDisabled = useGameStore((s) => s.setChatDisabled);
  const addChatMessage = useGameStore((s) => s.addChatMessage);
  const resetGame = useGameStore((s) => s.resetGame);

  const [flipped, setFlipped] = useState(false);
  const [showResultModal, setShowResultModal] = useState(false);
  const [rematchPending, setRematchPending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatMuted, setChatMuted] = useState(false);
  const wasDisconnectedRef = useRef(false);

  // Determine user's color in this game
  const playerColor = useMemo(() => {
    if (!user) return null;
    const wId = players.white?.id || players.white?._id || players.white?.userId;
    const bId = players.black?.id || players.black?._id || players.black?.userId;
    if (wId && (wId === user.id || players.white?.username === user.username)) return 'white';
    if (bId && (bId === user.id || players.black?.username === user.username)) return 'black';
    if (players.white?.username === user.username) return 'white';
    if (players.black?.username === user.username) return 'black';
    return null;
  }, [user, players]);

  const baseOrientation = playerColor === 'black' ? 'black' : 'white';
  const orientation = flipped
    ? baseOrientation === 'white'
      ? 'black'
      : 'white'
    : baseOrientation;

  const loadInitialGame = useCallback(async () => {
    setLoading(gameId);
    try {
      const data = await gameApi.getGame(gameId);
      applyServerState(data);
      const gStatus = data?.game?.status || data?.status;
      if (gStatus === 'finished' || gStatus === 'completed') {
        setShowResultModal(true);
      }
    } catch (err) {
      setError(err.message || 'Could not load this game.');
    }
  }, [gameId, setLoading, applyServerState, setError]);

  useEffect(() => {
    loadInitialGame();
    return () => {
      const socket = getSocket();
      if (socket?.connected) {
        socket.emit(SOCKET_EVENTS.GAME_LEAVE, { gameId });
      }
      resetGame();
    };
  }, [gameId, loadInitialGame, resetGame]);

  const socketHandlers = useMemo(
    () => ({
      [SOCKET_EVENTS.GAME_STATE]: (payload) => {
        applyServerState(payload);
        if (wasDisconnectedRef.current) {
          wasDisconnectedRef.current = false;
          addToast({
            type: 'success',
            title: 'Synchronized',
            message: 'Restored latest game state from server.',
          });
        }
      },
      [SOCKET_EVENTS.GAME_MOVED]: (payload) => {
        const wasOptimistic = useGameStore.getState().optimisticPending;
        applyServerMove(payload);
        if (!wasOptimistic) {
          const san = payload?.move?.san || payload?.san || '';
          if (san.includes('+') || san.includes('#')) {
            playChessSound('check', soundEnabled);
          } else if (san.includes('x')) {
            playChessSound('capture', soundEnabled);
          } else {
            playChessSound('move', soundEnabled);
          }
        }
      },
      [SOCKET_EVENTS.GAME_ERROR]: (payload) => {
        rollbackOptimisticMove();
        const msg = payload?.message || 'Move or action was rejected by the server.';
        addToast({ type: 'error', title: 'Game Action Error', message: msg });
      },
      [SOCKET_EVENTS.GAME_OVER]: (payload) => {
        setGameOver(payload);
        setShowResultModal(true);
        playChessSound('gameEnd', soundEnabled);

        const nextRatings = payload?.newRatings || payload?.ratingAfter;
        if (playerColor && nextRatings?.[playerColor] !== undefined && nextRatings?.[playerColor] !== null) {
          const tcCategory = payload?.category || getRatingCategory(timeControl);
          updateRatings({ [tcCategory]: nextRatings[playerColor] });
        }
      },
      [SOCKET_EVENTS.OPPONENT_STATUS]: (payload) => {
        setOpponentStatus(payload?.status || (payload?.online ? 'online' : 'disconnected'));
      },
      [SOCKET_EVENTS.DRAW_OFFERED]: (payload) => {
        setDrawOfferFrom(payload?.by || payload?.color || null);
      },
      [SOCKET_EVENTS.DRAW_DECLINED]: () => {
        setDrawOfferFrom(null);
        addToast({ type: 'info', title: 'Draw declined', message: 'Your opponent declined the draw.' });
      },
      [SOCKET_EVENTS.REMATCH_OFFERED]: (payload) => {
        setRematchOfferFrom(payload?.by || 'opponent');
        addToast({ type: 'info', title: 'Rematch offered', message: 'Your opponent wants a rematch.' });
      },
      [SOCKET_EVENTS.REMATCH_ACCEPTED]: (payload) => {
        const nextId = payload?.newGameId || payload?.gameId || payload?.id;
        setRematchPending(false);
        if (nextId) {
          navigate(`/game/${nextId}`);
        }
      },
      [SOCKET_EVENTS.CHAT_MESSAGE]: (payload) => {
        addChatMessage(payload);
      },
      [SOCKET_EVENTS.CHAT_STATUS]: (payload) => {
        if (payload?.disabled !== undefined) {
          setChatDisabled(Boolean(payload.disabled));
        }
        if (payload?.muted !== undefined) {
          setChatMuted(Boolean(payload.muted));
        }
      },
    }),
    [
      applyServerState,
      applyServerMove,
      rollbackOptimisticMove,
      setGameOver,
      setOpponentStatus,
      setDrawOfferFrom,
      setRematchOfferFrom,
      setChatDisabled,
      addChatMessage,
      addToast,
      soundEnabled,
      playerColor,
      timeControl,
      updateRatings,
      navigate,
    ]
  );

  const { socket, connectionStatus } = useSocket(socketHandlers, { autoConnect: true });

  // Join game room whenever socket connects or gameId changes
  useEffect(() => {
    if (connectionStatus === 'reconnecting' || connectionStatus === 'disconnected') {
      wasDisconnectedRef.current = true;
    }
    if (connectionStatus === 'connected' && gameId) {
      socket.emit(SOCKET_EVENTS.GAME_JOIN, { gameId });
    }
  }, [connectionStatus, gameId, socket]);

  const handleMove = ({ from, to, promotion }) => {
    if (status !== 'active' && status !== 'waiting') return false;
    if (!playerColor) return false;

    const myShortColor = playerColor === 'white' ? 'w' : 'b';
    if (turn !== myShortColor) return false;

    const local = validateLocalMove(fen, { from, to, promotion });
    if (!local) return false;

    const nextMoveNo = moveNo + 1;
    applyOptimisticMove({
      fen: local.fen,
      turn: local.turn,
      move: {
        ply: nextMoveNo,
        san: local.san,
        uci: local.uci,
        from,
        to,
        fen: local.fen,
      },
    });

    if (local.isCheck) {
      playChessSound('check', soundEnabled);
    } else if (local.isCapture) {
      playChessSound('capture', soundEnabled);
    } else {
      playChessSound('move', soundEnabled);
    }

    socket.emit(SOCKET_EVENTS.GAME_MOVE, {
      gameId,
      uci: local.uci,
      moveNo: nextMoveNo,
    });

    return true;
  };

  const handleResign = () => {
    socket.emit(SOCKET_EVENTS.GAME_RESIGN, { gameId });
  };

  const handleOfferDraw = () => {
    socket.emit(SOCKET_EVENTS.GAME_DRAW_OFFER, { gameId });
    addToast({ type: 'info', title: 'Draw offered', message: 'Waiting for opponent response.' });
  };

  const handleAcceptDraw = () => {
    socket.emit(SOCKET_EVENTS.GAME_DRAW_ACCEPT, { gameId });
  };

  const handleDeclineDraw = () => {
    socket.emit(SOCKET_EVENTS.GAME_DRAW_DECLINE, { gameId });
    setDrawOfferFrom(null);
  };

  const handleAbort = () => {
    socket.emit(SOCKET_EVENTS.GAME_ABORT, { gameId });
  };

  const handleRematch = () => {
    setRematchPending(true);
    socket.emit(SOCKET_EVENTS.GAME_REMATCH, { gameId });
  };

  const handleSendChat = (text) => {
    if (!socket.connected) {
      setChatError('Cannot send message while disconnected.');
      return;
    }
    setChatError('');
    socket.emit(SOCKET_EVENTS.CHAT_MESSAGE, { gameId, text });
  };

  const handleReportOpponent = async () => {
    const opponent = playerColor === 'white' ? players.black : players.white;
    const reportedUserId = opponent?.id || opponent?._id;
    if (!reportedUserId) return;
    try {
      await gameApi.submitReport({
        gameId,
        reportedUserId,
        reason: 'Suspicious play or misconduct',
      });
      addToast({
        type: 'success',
        title: 'Report submitted',
        message: 'Moderators will review this game.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Report failed',
        message: err.message || 'Unable to submit report.',
      });
    }
  };

  const lastMove = useMemo(() => getLastMoveSquares(moves), [moves]);
  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';

  const topPlayer = players[topColor];
  const bottomPlayer = players[bottomColor];

  const isTopTurn = status === 'active' && ((topColor === 'white' && turn === 'w') || (topColor === 'black' && turn === 'b'));
  const isBottomTurn = status === 'active' && ((bottomColor === 'white' && turn === 'w') || (bottomColor === 'black' && turn === 'b'));

  const isGameActive = status === 'active' || status === 'waiting';
  const canAbort = isGameActive && moves.length < 2;
  const canMove = isGameActive && Boolean(playerColor) && ((playerColor === 'white' && turn === 'w') || (playerColor === 'black' && turn === 'b'));

  if (status === 'loading') {
    return (
      <AppLayout showFooter={false} compact>
        <div className="flex min-h-[70vh] items-center justify-center">
          <Loader label="Connecting to game room..." size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (status === 'error') {
    return (
      <AppLayout showFooter={false}>
        <div className="mx-auto max-w-lg py-12">
          <ErrorState
            title="Could not open game"
            message={error || 'This game may not exist or is unavailable.'}
            onRetry={loadInitialGame}
          />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout showFooter={false} compact>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left/Center: Chessboard & Player Cards */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center">
          <div className="w-full max-w-[600px] space-y-2.5">
            {/* Top Player Card + Clock */}
            <PlayerCard
              player={topPlayer}
              color={topColor}
              isTurn={isTopTurn}
              connectionState={playerColor && topColor !== playerColor ? opponentStatus : 'online'}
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

            {/* Main Chessboard */}
            <ChessBoard
              fen={fen}
              orientation={orientation}
              interactive={canMove}
              allowedColor={playerColor === 'white' ? 'w' : playerColor === 'black' ? 'b' : null}
              lastMove={lastMove}
              onMove={handleMove}
            />

            {/* Bottom Player Card + Clock */}
            <PlayerCard
              player={bottomPlayer}
              color={bottomColor}
              isTurn={isBottomTurn}
              connectionState={playerColor && bottomColor !== playerColor ? opponentStatus : 'online'}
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

        {/* Right Panel: Metadata, Controls, Moves, Chat */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-3.5">
          {/* Room Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <span>{rated ? 'Rated' : 'Casual'}</span>
                <span className="text-[var(--text-muted)]">&bull;</span>
                <span className="font-mono-tabular text-[#F5A524]">
                  {formatTimeControl(timeControl)}
                </span>
              </div>
              <p className="text-xs capitalize text-[var(--text-secondary)]">Status: {status}</p>
            </div>
            <ConnectionStatus status={connectionStatus} />
          </div>

          {/* Game Controls */}
          <GameControls
            isActive={isGameActive}
            canAbort={canAbort}
            playerColor={playerColor}
            drawOfferFrom={drawOfferFrom}
            onResign={handleResign}
            onOfferDraw={handleOfferDraw}
            onAcceptDraw={handleAcceptDraw}
            onDeclineDraw={handleDeclineDraw}
            onAbort={handleAbort}
            onFlipBoard={() => setFlipped((v) => !v)}
          />

          {/* Move List */}
          <MoveList moves={moves} />

          {/* Chat */}
          <GameChat
            messages={chatMessages}
            currentUser={user}
            isPlayer={Boolean(playerColor)}
            disabled={!playerColor || chatDisabled}
            disabledReason={
              !playerColor
                ? 'Spectators cannot chat in player chat.'
                : 'Chat is disabled for this game.'
            }
            muted={chatMuted}
            onToggleMute={() => {
              const nextMuted = !chatMuted;
              setChatMuted(nextMuted);
              if (socket?.connected) {
                socket.emit(SOCKET_EVENTS.CHAT_MUTE, { gameId, muted: nextMuted });
              }
            }}
            onToggleDisabled={() => {
              const nextDisabled = !chatDisabled;
              if (socket?.connected) {
                socket.emit(SOCKET_EVENTS.CHAT_TOGGLE, { gameId, disabled: nextDisabled });
              }
            }}
            error={chatError}
            onSendMessage={handleSendChat}
          />

          {/* Result / Report shortcut */}
          <div className="flex items-center justify-between px-1 text-xs text-[var(--text-muted)]">
            {status === 'finished' || status === 'aborted' ? (
              <button
                type="button"
                onClick={() => setShowResultModal(true)}
                className="inline-flex items-center gap-1.5 font-medium text-[#F5A524] hover:underline"
              >
                <Flag className="h-3.5 w-3.5" />
                View Game Summary
              </button>
            ) : (
              <span>Move #{Math.floor(moves.length / 2) + 1}</span>
            )}

            {playerColor ? (
              <button
                type="button"
                onClick={handleReportOpponent}
                className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[#E5484D] transition-colors"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Report
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <GameResultModal
        isOpen={showResultModal}
        onClose={() => setShowResultModal(false)}
        result={result}
        gameId={gameId}
        playerColor={playerColor}
        onRematch={playerColor ? handleRematch : null}
        rematchPending={rematchPending}
      />
    </AppLayout>
  );
}
