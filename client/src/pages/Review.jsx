import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
} from 'lucide-react';
import ChessBoard from '../components/board/ChessBoard';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import MoveList from '../components/game/MoveList';
import PlayerCard from '../components/game/PlayerCard';
import AppLayout from '../components/layout/AppLayout';
import AccuracyCard from '../components/review/AccuracyCard';
import CoachPanel from '../components/review/CoachPanel';
import EvalBar from '../components/review/EvalBar';
import EvalGraph from '../components/review/EvalGraph';
import MoveClassification from '../components/review/MoveClassification';
import { getClassificationMeta } from '../utils/classificationMeta';
import { gameApi } from '../services/game.api';
import { useAnalysisStore } from '../store/analysisStore';
import { createChessInstance, INITIAL_FEN } from '../utils/chessHelpers';

export default function Review() {
  const { gameId } = useParams();

  const analysis = useAnalysisStore((s) => s.analysis);
  const analysisStatus = useAnalysisStore((s) => s.status);
  const progress = useAnalysisStore((s) => s.progress);
  const analysisError = useAnalysisStore((s) => s.error);
  const currentPly = useAnalysisStore((s) => s.currentPly);
  const coachExplanations = useAnalysisStore((s) => s.coachExplanations);
  const coachLoadingPly = useAnalysisStore((s) => s.coachLoadingPly);
  const coachError = useAnalysisStore((s) => s.coachError);

  const loadAnalysis = useAnalysisStore((s) => s.loadAnalysis);
  const pollAnalysis = useAnalysisStore((s) => s.pollAnalysis);
  const setCurrentPly = useAnalysisStore((s) => s.setCurrentPly);
  const requestCoachExplanation = useAnalysisStore((s) => s.requestCoachExplanation);
  const resetAnalysis = useAnalysisStore((s) => s.resetAnalysis);

  const [game, setGame] = useState(null);
  const [gameLoading, setGameLoading] = useState(true);
  const [gameError, setGameError] = useState('');
  const [orientation, setOrientation] = useState('white');

  const initReview = useCallback(async () => {
    setGameLoading(true);
    setGameError('');
    try {
      const data = await gameApi.getGame(gameId);
      const gameObj = data?.game || data;
      setGame(gameObj);
      setGameLoading(false);
      await loadAnalysis(gameId, gameObj);
    } catch (err) {
      setGameError(err.message || 'Could not load game for review.');
      setGameLoading(false);
    }
  }, [gameId, loadAnalysis]);

  useEffect(() => {
    initReview();
    return () => resetAnalysis();
  }, [initReview, resetAnalysis]);

  // Poll while analysis is pending
  useEffect(() => {
    if (analysisStatus !== 'pending') return undefined;
    const timer = setInterval(() => {
      pollAnalysis(gameId);
    }, 2500);
    return () => clearInterval(timer);
  }, [analysisStatus, gameId, pollAnalysis]);

  // Build ply-by-ply timeline from game moves + analysis evaluations
  const timeline = useMemo(() => {
    const rawMoves = analysis?.moves || game?.moves || [];
    const evalList = analysis?.evaluations || [];
    const chess = createChessInstance(game?.initialFen || INITIAL_FEN);
    const positions = [{ ply: 0, fen: chess.fen(), evalCp: 20, mate: null }];
    const enrichedMoves = [];

    rawMoves.forEach((m, idx) => {
      const ply = m.ply ?? idx + 1;
      let moveInfo = null;
      if (m.fen) {
        moveInfo = {
          from: m.from || (m.uci ? m.uci.slice(0, 2) : undefined),
          to: m.to || (m.uci ? m.uci.slice(2, 4) : undefined),
          san: m.san || '',
          fen: m.fen,
        };
        try {
          chess.load(m.fen);
        } catch {
          // Ignore malformed fen
        }
      } else {
        try {
          const played = m.uci
            ? chess.move({
              from: m.uci.slice(0, 2),
              to: m.uci.slice(2, 4),
              promotion: m.uci[4],
            })
            : chess.move(m.san || m);
          if (played) {
            moveInfo = {
              from: played.from,
              to: played.to,
              san: played.san,
              fen: chess.fen(),
            };
          }
        } catch {
          moveInfo = { san: m.san || '', fen: chess.fen() };
        }
      }

      const evalEntry = evalList[idx] || m;
      const classification = m.classification || evalEntry?.classification || null;
      const meta = getClassificationMeta(classification);

      const moveObj = {
        ply,
        san: moveInfo?.san || m.san || '',
        from: moveInfo?.from,
        to: moveInfo?.to,
        fen: moveInfo?.fen || chess.fen(),
        evalCp: evalEntry?.evalCp ?? evalEntry?.cp ?? evalEntry?.evaluation ?? 0,
        mate: evalEntry?.mate ?? null,
        classification,
        badge: meta?.symbol || '',
        bestMoveUci: m.bestMoveUci || evalEntry?.bestMoveUci || null,
        bestMoveSan: m.bestMoveSan || evalEntry?.bestMoveSan || null,
      };

      enrichedMoves.push(moveObj);
      positions.push(moveObj);
    });

    return { positions, enrichedMoves };
  }, [game, analysis]);

  const maxPly = timeline.enrichedMoves.length;
  const clampedPly = Math.max(0, Math.min(currentPly, maxPly));
  const currentSnapshot = timeline.positions[clampedPly] || timeline.positions[0];
  const prevSnapshot = clampedPly > 0 ? timeline.positions[clampedPly - 1] : null;

  // Keyboard navigation (Left / Right / Home / End)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPly(Math.max(0, clampedPly - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPly(Math.min(maxPly, clampedPly + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCurrentPly(maxPly);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clampedPly, maxPly, setCurrentPly]);

  // Show both the played move arrow (amber/red) and recommended engine best move arrow (green)
  const arrows = useMemo(() => {
    if (clampedPly === 0 || !currentSnapshot) return [];
    const list = [];
    if (currentSnapshot.from && currentSnapshot.to) {
      const cls = currentSnapshot.classification;
      const playedColor =
        cls === 'blunder' || cls === 'mistake'
          ? 'rgba(229, 72, 77, 0.78)'
          : 'rgba(245, 165, 36, 0.75)';
      list.push({
        startSquare: currentSnapshot.from,
        endSquare: currentSnapshot.to,
        color: playedColor,
      });
    }
    const uci = currentSnapshot.bestMoveUci;
    if (uci && uci.length >= 4) {
      const bestFrom = uci.slice(0, 2);
      const bestTo = uci.slice(2, 4);
      if (bestFrom !== currentSnapshot.from || bestTo !== currentSnapshot.to) {
        list.push({
          startSquare: bestFrom,
          endSquare: bestTo,
          color: 'rgba(70, 167, 88, 0.88)',
        });
      }
    }
    return list;
  }, [currentSnapshot, clampedPly]);

  if (gameLoading) {
    return (
      <AppLayout showFooter={false}>
        <div className="flex min-h-[70vh] items-center justify-center">
          <Loader label="Loading game review..." size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (gameError) {
    return (
      <AppLayout showFooter={false}>
        <div className="mx-auto max-w-lg py-12">
          <ErrorState title="Review unavailable" message={gameError} onRetry={initReview} />
        </div>
      </AppLayout>
    );
  }

  const whitePlayer = game?.players?.white || game?.white || { username: 'White' };
  const blackPlayer = game?.players?.black || game?.black || { username: 'Black' };
  const topPlayer = orientation === 'white' ? blackPlayer : whitePlayer;
  const bottomPlayer = orientation === 'white' ? whitePlayer : blackPlayer;
  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';

  return (
    <AppLayout showFooter={false} compact>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Board + EvalBar Column */}
        <div className="lg:col-span-7 xl:col-span-7 flex flex-col items-center">
          <div className="w-full max-w-[630px] space-y-2.5">
            <PlayerCard player={topPlayer} color={topColor} />

            <div className="flex items-stretch gap-2.5">
              <EvalBar
                cp={currentSnapshot?.evalCp ?? 0}
                mate={currentSnapshot?.mate ?? null}
                orientation={orientation}
              />

              <div className="min-w-0 flex-1">
                <ChessBoard
                  fen={currentSnapshot?.fen || INITIAL_FEN}
                  orientation={orientation}
                  interactive={false}
                  lastMove={
                    currentSnapshot?.from && currentSnapshot?.to
                      ? { from: currentSnapshot.from, to: currentSnapshot.to }
                      : null
                  }
                  arrows={arrows}
                />
              </div>
            </div>

            <PlayerCard player={bottomPlayer} color={bottomColor} />

            {/* Replay Navigation Bar */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="First move"
                  disabled={clampedPly === 0}
                  onClick={() => setCurrentPly(0)}
                  className="rounded-lg p-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)] disabled:opacity-35"
                >
                  <ChevronFirst className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Previous move"
                  disabled={clampedPly === 0}
                  onClick={() => setCurrentPly(clampedPly - 1)}
                  className="rounded-lg p-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono-tabular px-2 text-xs text-[var(--text-secondary)]">
                  {clampedPly} / {maxPly}
                </span>
                <button
                  type="button"
                  aria-label="Next move"
                  disabled={clampedPly >= maxPly}
                  onClick={() => setCurrentPly(clampedPly + 1)}
                  className="rounded-lg p-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)] disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Last move"
                  disabled={clampedPly >= maxPly}
                  onClick={() => setCurrentPly(maxPly)}
                  className="rounded-lg p-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)] disabled:opacity-35"
                >
                  <ChevronLast className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>
        </div>

        {/* Right Analysis Column */}
        <div className="lg:col-span-5 xl:col-span-5 space-y-4">
          {analysisStatus === 'loading' || analysisStatus === 'pending' ? (
            <div className="rounded-xl border border-[#F5A524]/30 bg-[var(--surface)] p-6 text-center space-y-3">
              <Loader
                label={
                  analysisStatus === 'pending'
                    ? `Running Stockfish game analysis (${progress}%)...`
                    : 'Loading analysis...'
                }
              />
              <div className="mx-auto h-2 max-w-xs overflow-hidden rounded-full bg-[var(--background)]">
                <div
                  style={{ width: `${Math.max(10, progress)}%` }}
                  className="h-full bg-[#F5A524] transition-all duration-300"
                />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                You can browse moves while Stockfish completes the full evaluation.
              </p>
            </div>
          ) : analysisStatus === 'error' ? (
            <ErrorState
              title="Analysis failed"
              message={analysisError || 'Unable to compute engine evaluation.'}
              onRetry={() => loadAnalysis(gameId, game, { forceRetry: true })}
            />
          ) : null}

          {analysisStatus === 'complete' ? (
            <>
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2 text-[11px] text-[var(--text-secondary)]">
                <span>
                  Engine: <strong className="text-[var(--text-primary)]">{analysis?.engineVersion || 'Stockfish WASM'}</strong>
                </span>
                <span className="font-mono-tabular">
                  Depth {analysis?.depth || 10} &bull; {analysis?.localOnly ? 'Browser Worker' : 'Cached'}
                </span>
              </div>
              <AccuracyCard
                whiteAccuracy={analysis?.accuracy?.white ?? analysis?.whiteAccuracy}
                blackAccuracy={analysis?.accuracy?.black ?? analysis?.blackAccuracy}
                whiteName={whitePlayer.username || 'White'}
                blackName={blackPlayer.username || 'Black'}
              />

              <EvalGraph
                moves={timeline.enrichedMoves}
                currentPly={clampedPly}
                onSelectPly={setCurrentPly}
              />
            </>
          ) : null}

          {clampedPly > 0 && currentSnapshot?.classification ? (
            <MoveClassification
              classification={currentSnapshot.classification}
              san={currentSnapshot.san}
              bestMoveSan={currentSnapshot.bestMoveSan || prevSnapshot?.bestMoveSan}
            />
          ) : null}

          <MoveList
            moves={timeline.enrichedMoves}
            activePly={clampedPly}
            onSelectPly={setCurrentPly}
            collapsibleOnMobile={false}
          />

          <CoachPanel
            currentPly={clampedPly}
            moveSan={currentSnapshot?.san}
            explanation={coachExplanations[clampedPly] || null}
            loading={coachLoadingPly === clampedPly}
            error={coachError}
            disabled={analysisStatus !== 'complete'}
            disabledReason={
              analysisStatus === 'error'
                ? 'Analysis must complete before AI Coach can explain moves.'
                : 'Waiting for Stockfish analysis to finish...'
            }
            onExplain={() => {
              if (clampedPly > 0) {
                requestCoachExplanation(gameId, clampedPly).catch(() => { });
              }
            }}
            onRetry={() => {
              if (clampedPly > 0) {
                requestCoachExplanation(gameId, clampedPly, { retry: true }).catch(() => { });
              }
            }}
          />
        </div>
      </div>
    </AppLayout>
  );
}
