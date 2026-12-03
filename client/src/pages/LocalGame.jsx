import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Handshake,
  Play,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import BoardControls from '../components/board/BoardControls';
import ChessBoard from '../components/board/ChessBoard';
import ChessClock from '../components/clock/ChessClock';
import GameResultModal from '../components/game/GameResultModal';
import MoveList from '../components/game/MoveList';
import PlayerCard from '../components/game/PlayerCard';
import AppLayout from '../components/layout/AppLayout';
import { useUiStore } from '../store/uiStore';
import {
  createChessInstance,
  getLastMoveSquares,
  INITIAL_FEN,
} from '../utils/chessHelpers';
import { playChessSound } from '../utils/sound';

const LOCAL_TIME_CONTROLS = [
  { value: 'untimed', label: 'Untimed', baseMs: 0, incMs: 0 },
  { value: '1+0', label: '1+0 Bullet', baseMs: 60_000, incMs: 0 },
  { value: '3+2', label: '3+2 Blitz', baseMs: 180_000, incMs: 2_000 },
  { value: '5+0', label: '5+0 Blitz', baseMs: 300_000, incMs: 0 },
  { value: '10+0', label: '10+0 Rapid', baseMs: 600_000, incMs: 0 },
];

export default function LocalGame() {
  const soundEnabled = useUiStore((s) => s.soundEnabled);

  // Setup configuration
  const [whiteName, setWhiteName] = useState('Player 1');
  const [blackName, setBlackName] = useState('Player 2');
  const [selectedTc, setSelectedTc] = useState('untimed');
  const [autoFlip, setAutoFlip] = useState(false);

  // Game state
  const [phase, setPhase] = useState('setup'); // 'setup' | 'playing' | 'finished'
  const [fen, setFen] = useState(INITIAL_FEN);
  const [turn, setTurn] = useState('w');
  const [moves, setMoves] = useState([]);
  const [flipped, setFlipped] = useState(false);
  const [result, setResult] = useState(null);
  const [showResultModal, setShowResultModal] = useState(false);

  // Local clock state (only active when time control != 'untimed')
  const [whiteMs, setWhiteMs] = useState(0);
  const [blackMs, setBlackMs] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [clockRunning, setClockRunning] = useState(false);

  // Maintain full Chess instance in ref so threefold repetition & 50-move history are preserved
  const chessRef = useRef(createChessInstance(INITIAL_FEN));

  const tcConfig = useMemo(
    () => LOCAL_TIME_CONTROLS.find((t) => t.value === selectedTc) || LOCAL_TIME_CONTROLS[0],
    [selectedTc]
  );

  const isTimed = tcConfig.baseMs > 0;

  const finishGame = useCallback(
    (finalResult) => {
      setClockRunning(false);
      setResult(finalResult);
      setPhase('finished');
      setShowResultModal(true);
      playChessSound('gameEnd', soundEnabled);
    },
    [soundEnabled]
  );

  // Timeout watcher for timed local games
  useEffect(() => {
    if (phase !== 'playing' || !isTimed || !clockRunning || !lastSyncAt) {
      return undefined;
    }

    const activeRemaining = turn === 'w' ? whiteMs : blackMs;
    const elapsed = Math.max(0, Date.now() - lastSyncAt);
    const delay = Math.max(0, activeRemaining - elapsed);

    const timer = setTimeout(() => {
      if (turn === 'w') {
        setWhiteMs(0);
        finishGame({ winner: 'black', reason: 'Time expired', score: '0 - 1' });
      } else {
        setBlackMs(0);
        finishGame({ winner: 'white', reason: 'Time expired', score: '1 - 0' });
      }
    }, delay + 20);

    return () => clearTimeout(timer);
  }, [phase, isTimed, clockRunning, lastSyncAt, turn, whiteMs, blackMs, finishGame]);

  const handleStartGame = () => {
    chessRef.current = createChessInstance(INITIAL_FEN);
    setFen(INITIAL_FEN);
    setTurn('w');
    setMoves([]);
    setResult(null);
    setShowResultModal(false);
    setFlipped(false);
    setWhiteMs(tcConfig.baseMs);
    setBlackMs(tcConfig.baseMs);
    setLastSyncAt(Date.now());
    setClockRunning(false); // Starts ticking after White's first move
    setPhase('playing');
  };

  const handleMove = ({ from, to, promotion }) => {
    if (phase !== 'playing') return false;

    const chess = chessRef.current;
    let applied;
    try {
      applied = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!applied) return false;

    const now = Date.now();
    if (isTimed) {
      if (clockRunning && lastSyncAt) {
        const elapsed = Math.max(0, now - lastSyncAt);
        if (applied.color === 'w') {
          const remaining = whiteMs - elapsed;
          if (remaining <= 0) {
            chess.undo();
            setWhiteMs(0);
            finishGame({ winner: 'black', reason: 'Time expired', score: '0 - 1' });
            return false;
          }
          setWhiteMs(remaining + tcConfig.incMs);
        } else {
          const remaining = blackMs - elapsed;
          if (remaining <= 0) {
            chess.undo();
            setBlackMs(0);
            finishGame({ winner: 'white', reason: 'Time expired', score: '1 - 0' });
            return false;
          }
          setBlackMs(remaining + tcConfig.incMs);
        }
      }
      setLastSyncAt(now);
      setClockRunning(true);
    }

    const nextFen = chess.fen();
    const moveObj = {
      ply: moves.length + 1,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion || ''}`,
      from: applied.from,
      to: applied.to,
      fen: nextFen,
      color: applied.color,
    };

    setFen(nextFen);
    setTurn(chess.turn());
    setMoves((prev) => [...prev, moveObj]);

    if (chess.inCheck()) {
      playChessSound('check', soundEnabled);
    } else if (applied.captured) {
      playChessSound('capture', soundEnabled);
    } else {
      playChessSound('move', soundEnabled);
    }

    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        const winner = chess.turn() === 'w' ? 'black' : 'white';
        finishGame({
          winner,
          reason: 'Checkmate',
          score: winner === 'white' ? '1 - 0' : '0 - 1',
        });
      } else if (chess.isStalemate()) {
        finishGame({ winner: 'draw', reason: 'Stalemate', score: '½ - ½' });
      } else if (chess.isThreefoldRepetition()) {
        finishGame({ winner: 'draw', reason: 'Threefold repetition', score: '½ - ½' });
      } else if (chess.isInsufficientMaterial()) {
        finishGame({ winner: 'draw', reason: 'Insufficient material', score: '½ - ½' });
      } else {
        finishGame({ winner: 'draw', reason: '50-move rule draw', score: '½ - ½' });
      }
    }

    return true;
  };

  const handleUndoMove = () => {
    if (phase !== 'playing' || moves.length === 0) return;
    const undone = chessRef.current.undo();
    if (!undone) return;

    setFen(chessRef.current.fen());
    setTurn(chessRef.current.turn());
    setMoves((prev) => prev.slice(0, -1));
    if (isTimed) {
      setLastSyncAt(Date.now());
    }
  };

  const handleResignCurrent = () => {
    if (phase !== 'playing') return;
    const winner = turn === 'w' ? 'black' : 'white';
    const loserLabel = turn === 'w' ? whiteName || 'White' : blackName || 'Black';
    finishGame({
      winner,
      reason: `${loserLabel} resigned`,
      score: winner === 'white' ? '1 - 0' : '0 - 1',
    });
  };

  const handleDrawAgreement = () => {
    if (phase !== 'playing') return;
    finishGame({
      winner: 'draw',
      reason: 'Draw agreed by both players',
      score: '½ - ½',
    });
  };

  const baseOrientation = autoFlip ? (turn === 'b' ? 'black' : 'white') : 'white';
  const orientation = flipped
    ? baseOrientation === 'white'
      ? 'black'
      : 'white'
    : baseOrientation;

  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';

  const whitePlayer = { username: whiteName.trim() || 'Player 1 (White)', isLocal: true };
  const blackPlayer = { username: blackName.trim() || 'Player 2 (Black)', isLocal: true };
  const topPlayer = topColor === 'white' ? whitePlayer : blackPlayer;
  const bottomPlayer = bottomColor === 'white' ? whitePlayer : blackPlayer;

  const lastMove = useMemo(() => getLastMoveSquares(moves), [moves]);

  return (
    <AppLayout showFooter={phase === 'setup'} compact={phase !== 'setup'}>
      {phase === 'setup' ? (
        <div className="mx-auto max-w-2xl space-y-6 py-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#769656]/25 text-[#769656]">
                <Users className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-[var(--text-primary)]">
                  2 Players — Pass &amp; Play
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Play chess together on the same device without AI or engine analysis.
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {/* Player Names */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="local-white-name" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    White Player Name
                  </label>
                  <input
                    id="local-white-name"
                    type="text"
                    maxLength={24}
                    value={whiteName}
                    onChange={(e) => setWhiteName(e.target.value)}
                    placeholder="Player 1"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="local-black-name" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Black Player Name
                  </label>
                  <input
                    id="local-black-name"
                    type="text"
                    maxLength={24}
                    value={blackName}
                    onChange={(e) => setBlackName(e.target.value)}
                    placeholder="Player 2"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
                  />
                </div>
              </div>

              {/* Time Control */}
              <div>
                <span className="mb-2 block text-sm font-medium text-[var(--text-primary)]">Time Control</span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  {LOCAL_TIME_CONTROLS.map((tc) => (
                    <button
                      key={tc.value}
                      type="button"
                      onClick={() => setSelectedTc(tc.value)}
                      className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        selectedTc === tc.value
                          ? 'border-[#F5A524] bg-[#F5A524]/15 text-[#F5A524]'
                          : 'border-[var(--border-subtle)] bg-[var(--background)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tc.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Auto-Flip Toggle */}
              <label className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] px-4 py-3 text-sm cursor-pointer">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">Auto-flip board each turn</span>
                  <p className="text-xs text-[var(--text-muted)]">
                    Rotates the board automatically when passing the device between moves.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoFlip}
                  onChange={(e) => setAutoFlip(e.target.checked)}
                  className="h-4 w-4 accent-[#F5A524]"
                />
              </label>

              <button
                type="button"
                onClick={handleStartGame}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#F5A524] py-3 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
              >
                <Play className="h-4 w-4" />
                Start 2-Player Match
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Board */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center">
            <div className="w-full max-w-[600px] space-y-2.5">
              <PlayerCard
                player={topPlayer}
                color={topColor}
                isTurn={phase === 'playing' && turn === (topColor === 'white' ? 'w' : 'b')}
                clockSlot={
                  isTimed ? (
                    <ChessClock
                      label={`${topColor} clock`}
                      timeMs={topColor === 'white' ? whiteMs : blackMs}
                      lastSyncAt={lastSyncAt}
                      isActive={phase === 'playing' && turn === (topColor === 'white' ? 'w' : 'b')}
                      running={clockRunning}
                    />
                  ) : null
                }
              />

              <ChessBoard
                fen={fen}
                orientation={orientation}
                interactive={phase === 'playing'}
                allowedColor={null}
                lastMove={lastMove}
                onMove={handleMove}
              />

              <PlayerCard
                player={bottomPlayer}
                color={bottomColor}
                isTurn={phase === 'playing' && turn === (bottomColor === 'white' ? 'w' : 'b')}
                clockSlot={
                  isTimed ? (
                    <ChessClock
                      label={`${bottomColor} clock`}
                      timeMs={bottomColor === 'white' ? whiteMs : blackMs}
                      lastSyncAt={lastSyncAt}
                      isActive={phase === 'playing' && turn === (bottomColor === 'white' ? 'w' : 'b')}
                      running={clockRunning}
                    />
                  ) : null
                }
              />
            </div>
          </div>

          {/* Right Panel */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-3.5">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  2 Players (Pass &amp; Play)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {phase === 'playing'
                    ? `${turn === 'w' ? whitePlayer.username : blackPlayer.username}'s turn`
                    : result?.reason || 'Match completed'}
                </p>
              </div>
              <span className="rounded-lg bg-[#769656]/20 px-2.5 py-1 text-xs font-semibold text-[#769656]">
                No AI
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-3">
              <BoardControls onFlip={() => setFlipped((v) => !v)} />

              <div className="flex flex-wrap items-center gap-2">
                {phase === 'playing' ? (
                  <>
                    <button
                      type="button"
                      disabled={moves.length === 0}
                      onClick={handleUndoMove}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Undo
                    </button>
                    <button
                      type="button"
                      onClick={handleDrawAgreement}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      Draw
                    </button>
                    <button
                      type="button"
                      onClick={handleResignCurrent}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5484D]/30 bg-[#E5484D]/10 px-2.5 py-1.5 text-xs font-medium text-[#E5484D] hover:bg-[#E5484D]/20 transition-colors"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Resign
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPhase('setup')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5A524] px-3 py-1.5 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    New Match
                  </button>
                )}
              </div>
            </div>

            <MoveList moves={moves} />
          </div>
        </div>
      )}

      <GameResultModal
        isOpen={showResultModal}
        onClose={() => setShowResultModal(false)}
        result={result}
        gameId={null}
        onRematch={handleStartGame}
      />
    </AppLayout>
  );
}
