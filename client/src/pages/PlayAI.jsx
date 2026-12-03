import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Bot, Cpu, Flag, Play, RefreshCw } from 'lucide-react';
import BoardControls from '../components/board/BoardControls';
import ChessBoard from '../components/board/ChessBoard';
import ErrorState from '../components/common/ErrorState';
import GameResultModal from '../components/game/GameResultModal';
import MoveList from '../components/game/MoveList';
import PlayerCard from '../components/game/PlayerCard';
import AppLayout from '../components/layout/AppLayout';
import { gameApi } from '../services/game.api';
import { AI_DIFFICULTY_LEVELS, stockfishAdapter } from '../services/stockfishAdapter';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import {
  applyUciMove,
  createChessInstance,
  getLastMoveSquares,
  INITIAL_FEN,
  validateLocalMove,
} from '../utils/chessHelpers';
import { playChessSound } from '../utils/sound';

const AI_TIME_CONTROLS = [
  { value: 'untimed', label: 'Untimed' },
  { value: '3+2', label: '3+2 Blitz' },
  { value: '5+0', label: '5+0 Blitz' },
  { value: '10+0', label: '10+0 Rapid' },
];

export default function PlayAI() {
  const user = useAuthStore((s) => s.user);
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const addToast = useUiStore((s) => s.addToast);

  // Configuration state
  const [selectedLevel, setSelectedLevel] = useState(3);
  const [selectedColor, setSelectedColor] = useState('white'); // 'white' | 'black' | 'random'
  const [selectedTc, setSelectedTc] = useState('untimed');
  const [starting, setStarting] = useState(false);

  // Active game state
  const [gameId, setGameId] = useState(null);
  const [playerColor, setPlayerColor] = useState('white');
  const [fen, setFen] = useState(INITIAL_FEN);
  const [moves, setMoves] = useState([]);
  const [phase, setPhase] = useState('setup'); // 'setup' | 'playing' | 'finished'
  const [aiThinking, setAiThinking] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [result, setResult] = useState(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const [flipped, setFlipped] = useState(false);

  const activeGameRef = useRef({ gameId: null, phase: 'setup', playerColor: 'white' });

  useEffect(() => {
    activeGameRef.current = { gameId, phase, playerColor };
  }, [gameId, phase, playerColor]);

  useEffect(() => {
    return () => {
      stockfishAdapter.terminate();
    };
  }, []);

  const difficultyConfig = useMemo(
    () => AI_DIFFICULTY_LEVELS.find((d) => d.level === selectedLevel) || AI_DIFFICULTY_LEVELS[2],
    [selectedLevel]
  );

  const evaluateGameEnd = useCallback(
    async (nextFen, currentGameId) => {
      const chess = createChessInstance(nextFen);
      if (!chess.isGameOver()) return false;

      let winner = 'draw';
      let reason = 'Draw';
      let score = '½ - ½';

      if (chess.isCheckmate()) {
        winner = chess.turn() === 'w' ? 'black' : 'white';
        reason = 'Checkmate';
        score = winner === 'white' ? '1 - 0' : '0 - 1';
      } else if (chess.isStalemate()) {
        reason = 'Stalemate';
      } else if (chess.isThreefoldRepetition()) {
        reason = 'Threefold repetition';
      } else if (chess.isInsufficientMaterial()) {
        reason = 'Insufficient material';
      }

      const finalResult = { winner, reason, score, rated: false };
      setResult(finalResult);
      setPhase('finished');
      playChessSound('gameEnd', soundEnabled);

      if (currentGameId) {
        try {
          await gameApi.finishAiGame(currentGameId, finalResult);
        } catch {
          // Backend may already auto-finalize on checkmate move
        }
      }
      setShowResultModal(true);
      return true;
    },
    [soundEnabled]
  );

  const triggerAiMove = useCallback(
    async (targetFen, currentGameId, currentMoves) => {
      setAiThinking(true);
      setEngineError('');

      try {
        const engineResponse = await stockfishAdapter.getBestMove({
          fen: targetFen,
          skillLevel: difficultyConfig.skillLevel,
          depth: difficultyConfig.depth,
          movetimeMs: difficultyConfig.movetimeMs,
        });

        // Guard against stale async completion after reset/new game
        if (
          activeGameRef.current.gameId !== currentGameId ||
          activeGameRef.current.phase !== 'playing'
        ) {
          return;
        }

        const uci = engineResponse?.uci;
        const applied = applyUciMove(targetFen, uci);
        if (!applied) {
          throw new Error(`Engine returned invalid move (${uci || 'empty'}).`);
        }

        const aiMoveObj = {
          ply: currentMoves.length + 1,
          san: applied.san,
          uci: applied.uci,
          from: applied.move.from,
          to: applied.move.to,
          fen: applied.fen,
        };

        const updatedMoves = [...currentMoves, aiMoveObj];
        setFen(applied.fen);
        setMoves(updatedMoves);

        if (applied.isCheck) {
          playChessSound('check', soundEnabled);
        } else if (applied.isCapture) {
          playChessSound('capture', soundEnabled);
        } else {
          playChessSound('move', soundEnabled);
        }

        try {
          await gameApi.saveAiMove(currentGameId, {
            uci: applied.uci,
            san: applied.san,
            fen: applied.fen,
            moveNo: aiMoveObj.ply,
            by: 'ai',
          });
        } catch (saveErr) {
          addToast({
            type: 'error',
            title: 'Sync warning',
            message: saveErr.message || 'Could not save AI move to server.',
          });
        }

        await evaluateGameEnd(applied.fen, currentGameId);
      } catch (err) {
        setEngineError(
          err.message || 'AI engine is currently unavailable. Please check Member 4 Stockfish worker.'
        );
      } finally {
        setAiThinking(false);
      }
    },
    [difficultyConfig, soundEnabled, evaluateGameEnd, addToast]
  );

  const handleStartAiGame = async () => {
    if (starting) return;
    setStarting(true);
    setEngineError('');
    setResult(null);

    try {
      const resolvedColor =
        selectedColor === 'random'
          ? Math.random() < 0.5
            ? 'white'
            : 'black'
          : selectedColor;

      const data = await gameApi.createAiGame({
        difficulty: selectedLevel,
        color: resolvedColor,
        timeControl: selectedTc,
        rated: false,
      });

      const created = data?.game || data;
      const newGameId = created?.id || created?._id || created?.gameId;
      if (!newGameId) {
        throw new Error('Server did not return a valid AI game ID.');
      }

      const assignedColor = created?.playerColor || resolvedColor;
      const startFen = created?.fen || INITIAL_FEN;

      setGameId(newGameId);
      setPlayerColor(assignedColor);
      setFen(startFen);
      setMoves([]);
      setPhase('playing');
      setFlipped(false);

      if (assignedColor === 'black') {
        // AI plays first move as White
        await triggerAiMove(startFen, newGameId, []);
      }
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Could not start AI match',
        message: err.message || 'Failed to create AI game on server.',
      });
    } finally {
      setStarting(false);
    }
  };

  const handleUserMove = ({ from, to, promotion }) => {
    if (phase !== 'playing' || aiThinking) return false;
    const chess = createChessInstance(fen);
    const expectedTurn = playerColor === 'white' ? 'w' : 'b';
    if (chess.turn() !== expectedTurn) return false;

    const applied = validateLocalMove(fen, { from, to, promotion });
    if (!applied) return false;

    const userMoveObj = {
      ply: moves.length + 1,
      san: applied.san,
      uci: applied.uci,
      from,
      to,
      fen: applied.fen,
    };

    const updatedMoves = [...moves, userMoveObj];
    setFen(applied.fen);
    setMoves(updatedMoves);

    if (applied.isCheck) {
      playChessSound('check', soundEnabled);
    } else if (applied.isCapture) {
      playChessSound('capture', soundEnabled);
    } else {
      playChessSound('move', soundEnabled);
    }

    // Persist user move to Member 2 API, and check if backend returned an AI move
    (async () => {
      let serverAiMove = null;
      try {
        const res = await gameApi.saveAiMove(gameId, {
          uci: applied.uci,
          san: applied.san,
          fen: applied.fen,
          moveNo: userMoveObj.ply,
          by: 'player',
        });
        serverAiMove = res?.aiMove || null;
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Move sync issue',
          message: err.message || 'Could not save move to backend.',
        });
      }

      const ended = await evaluateGameEnd(applied.fen, gameId);
      if (ended) return;

      if (serverAiMove?.uci) {
        const aiApplied = applyUciMove(applied.fen, serverAiMove.uci);
        if (aiApplied) {
          const aiMoveObj = {
            ply: updatedMoves.length + 1,
            san: aiApplied.san,
            uci: aiApplied.uci,
            from: aiApplied.move.from,
            to: aiApplied.move.to,
            fen: aiApplied.fen,
          };
          const afterAi = [...updatedMoves, aiMoveObj];
          setFen(aiApplied.fen);
          setMoves(afterAi);
          playChessSound(aiApplied.isCapture ? 'capture' : 'move', soundEnabled);
          await evaluateGameEnd(aiApplied.fen, gameId);
          return;
        }
      }

      await triggerAiMove(applied.fen, gameId, updatedMoves);
    })();

    return true;
  };

  const handleResignAi = async () => {
    if (phase !== 'playing') return;
    const winner = playerColor === 'white' ? 'black' : 'white';
    const finalResult = {
      winner,
      reason: 'Resignation',
      score: winner === 'white' ? '1 - 0' : '0 - 1',
      rated: false,
    };
    setResult(finalResult);
    setPhase('finished');
    playChessSound('gameEnd', soundEnabled);

    if (gameId) {
      try {
        await gameApi.finishAiGame(gameId, finalResult);
      } catch {
        // Ignore if backend handles separately
      }
    }
    setShowResultModal(true);
  };

  const orientation = useMemo(() => {
    const base = playerColor === 'black' ? 'black' : 'white';
    return flipped ? (base === 'white' ? 'black' : 'white') : base;
  }, [playerColor, flipped]);

  const chess = useMemo(() => createChessInstance(fen), [fen]);
  const turn = chess.turn();
  const lastMove = useMemo(() => getLastMoveSquares(moves), [moves]);

  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';

  const aiPlayer = {
    username: `Stockfish Lv.${difficultyConfig.level} (${difficultyConfig.label})`,
  };
  const humanPlayer = {
    username: user?.username || 'You',
    rating: user?.ratings?.rapid,
  };

  const topIsAi = topColor !== playerColor;
  const bottomIsAi = bottomColor !== playerColor;

  return (
    <AppLayout showFooter={false} compact>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Chessboard column */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col items-center">
          <div className="w-full max-w-[600px] space-y-2.5">
            <PlayerCard
              player={topIsAi ? aiPlayer : humanPlayer}
              color={topColor}
              isAi={topIsAi}
              isTurn={
                phase === 'playing' &&
                ((topColor === 'white' && turn === 'w') ||
                  (topColor === 'black' && turn === 'b'))
              }
            />

            <div className="relative">
              <ChessBoard
                fen={fen}
                orientation={orientation}
                interactive={phase === 'playing' && !aiThinking && !engineError}
                allowedColor={playerColor === 'white' ? 'w' : 'b'}
                lastMove={lastMove}
                onMove={handleUserMove}
              />

              {aiThinking ? (
                <div
                  role="status"
                  className="mt-2.5 flex items-center justify-center gap-2 rounded-lg border border-[#F5A524]/40 bg-[#F5A524]/10 px-3 py-2 text-xs font-semibold text-[#F5A524]"
                >
                  <Cpu className="h-4 w-4 animate-pulse" />
                  <span>AI is thinking...</span>
                </div>
              ) : null}
            </div>

            <PlayerCard
              player={bottomIsAi ? aiPlayer : humanPlayer}
              color={bottomColor}
              isAi={bottomIsAi}
              isTurn={
                phase === 'playing' &&
                ((bottomColor === 'white' && turn === 'w') ||
                  (bottomColor === 'black' && turn === 'b'))
              }
            />
          </div>
        </div>

        {/* Right setup / game panel */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {phase === 'setup' ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5A524]/15 text-[#F5A524]">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-[var(--text-primary)]">Play vs Stockfish AI</h1>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Unrated practice &bull; 8 difficulty levels
                  </p>
                </div>
              </div>

              {/* 8 Difficulty levels */}
              <div>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Difficulty Level</span>
                  <span className="font-semibold text-[#F5A524]">
                    Lv.{difficultyConfig.level} &bull; {difficultyConfig.label} ({difficultyConfig.elo})
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {AI_DIFFICULTY_LEVELS.map((lvl) => (
                    <button
                      key={lvl.level}
                      type="button"
                      onClick={() => setSelectedLevel(lvl.level)}
                      className={`rounded-lg border py-2 text-center transition-colors ${selectedLevel === lvl.level
                        ? 'border-[#F5A524] bg-[#F5A524]/15 text-[#F5A524]'
                        : 'border-[var(--border-subtle)] bg-[var(--background)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                    >
                      <div className="font-mono-tabular text-sm font-bold">{lvl.level}</div>
                      <div className="text-[10px] truncate px-1">{lvl.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Colour selection */}
              <div>
                <span className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">Play as</span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'white', label: 'White' },
                    { id: 'random', label: 'Random' },
                    { id: 'black', label: 'Black' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedColor(opt.id)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${selectedColor === opt.id
                        ? 'border-[#F5A524] bg-[#F5A524] text-[#161512]'
                        : 'border-[var(--border-subtle)] bg-[var(--background)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
                        }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Time control */}
              <div>
                <label htmlFor="ai-tc" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Time Control
                </label>
                <select
                  id="ai-tc"
                  value={selectedTc}
                  onChange={(e) => setSelectedTc(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[#F5A524] focus:outline-none"
                >
                  {AI_TIME_CONTROLS.map((tc) => (
                    <option key={tc.value} value={tc.value}>
                      {tc.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={starting}
                onClick={handleStartAiGame}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5A524] py-2.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] disabled:opacity-60 transition-colors"
              >
                <Play className="h-4 w-4" />
                {starting ? 'Starting match...' : 'Start AI Game'}
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      vs Stockfish Lv.{difficultyConfig.level}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Unrated &bull; {selectedTc}
                    </p>
                  </div>
                  <BoardControls onFlip={() => setFlipped((v) => !v)} />
                </div>

                <div className="flex gap-2">
                  {phase === 'playing' ? (
                    <button
                      type="button"
                      onClick={handleResignAi}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5484D]/30 bg-[#E5484D]/10 py-2 text-xs font-semibold text-[#E5484D] hover:bg-[#E5484D]/20"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Resign
                    </button>
                  ) : gameId ? (
                    <Link
                      to={`/review/${gameId}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F5A524] py-2 text-xs font-semibold text-[#161512] hover:bg-[#ffb43b]"
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Review &amp; AI Coach
                    </Link>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      stockfishAdapter.terminate();
                      setPhase('setup');
                      setGameId(null);
                      setFen(INITIAL_FEN);
                      setMoves([]);
                      setResult(null);
                      setEngineError('');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    New Setup
                  </button>
                </div>
              </div>

              {engineError ? (
                <ErrorState
                  title="AI Engine Unavailable"
                  message={engineError}
                  onRetry={() => triggerAiMove(fen, gameId, moves)}
                  actionLabel="Retry AI Move"
                />
              ) : null}

              <MoveList moves={moves} />
            </div>
          )}
        </div>
      </div>

      <GameResultModal
        isOpen={showResultModal}
        onClose={() => setShowResultModal(false)}
        result={result}
        gameId={gameId}
        playerColor={playerColor}
        isAiGame
        onRematch={() => {
          setShowResultModal(false);
          handleStartAiGame();
        }}
      />
    </AppLayout>
  );
}
