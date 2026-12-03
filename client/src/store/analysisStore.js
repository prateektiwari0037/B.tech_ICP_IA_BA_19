import { create } from 'zustand';
import { runAndSaveGameAnalysis } from '../engine/runAndSaveAnalysis';
import { analysisApi } from '../services/analysis.api';

function mapCoachExplanations(list) {
  if (!Array.isArray(list)) return {};
  const map = {};
  for (const item of list) {
    if (item && Number.isFinite(Number(item.ply))) {
      map[Number(item.ply)] = item;
    }
  }
  return map;
}

export const useAnalysisStore = create((set, get) => ({
  gameId: null,
  game: null,
  analysis: null,
  status: 'idle', // 'idle' | 'loading' | 'pending' | 'complete' | 'error'
  progress: 0,
  error: null,
  currentPly: 0,
  coachExplanations: {}, // keyed by ply
  coachLoadingPly: null,
  coachError: null,

  setCurrentPly: (ply) => set({ currentPly: Math.max(0, ply), coachError: null }),

  loadAnalysis: async (gameId, gameData = null, { forceRetry = false } = {}) => {
    const rawGameStatus = String(gameData?.status || '').toLowerCase();
    if (rawGameStatus === 'active' || rawGameStatus === 'waiting') {
      set({
        gameId,
        game: gameData,
        status: 'error',
        progress: 0,
        error: 'Game review and AI analysis are disabled until the game is finished.',
      });
      return { status: 'error' };
    }

    set({
      gameId,
      game: gameData || get().game,
      status: 'loading',
      error: null,
      progress: 0,
      coachExplanations: {},
      coachError: null,
    });

    if (!forceRetry) {
      try {
        const data = await analysisApi.getAnalysis(gameId);
        const analysis = data?.analysis || data;

        if (analysis?.status === 'failed') {
          set({
            analysis,
            status: 'error',
            progress: 0,
            error: analysis.error || 'Engine analysis failed.',
          });
          return { status: 'error', analysis };
        }

        if (!analysis || analysis.status === 'pending' || analysis.status === 'processing') {
          set({
            status: 'pending',
            progress: analysis?.progress ?? 15,
            analysis: analysis || null,
          });
          return { status: 'pending', analysis };
        }

        set({
          analysis,
          status: 'complete',
          progress: 100,
          currentPly: 0,
          coachExplanations: mapCoachExplanations(analysis?.coachExplanations),
        });
        return { status: 'complete', analysis };
      } catch (err) {
        if (err.status !== 404 && err.code !== 'NOT_FOUND') {
          set({
            status: 'error',
            error: err.message || 'Failed to load game analysis.',
          });
          return { status: 'error' };
        }
      }
    }

    // No cached analysis yet (or retrying): try genuine client Stockfish Web Worker first,
    // and fall back to server-side Stockfish background worker if worker assets are unavailable.
    set({ status: 'pending', progress: 5 });

    const gameToAnalyze = gameData || get().game;
    if (typeof Worker !== 'undefined' && gameToAnalyze && Array.isArray(gameToAnalyze.moves)) {
      try {
        const saved = await runAndSaveGameAnalysis({
          game: {
            ...gameToAnalyze,
            id: gameId,
            status: String(gameToAnalyze.status || 'FINISHED').toUpperCase(),
          },
          saveAnalysis: (id, payload) => analysisApi.requestAnalysis(id, payload),
          onProgress: (pct) => {
            if (get().gameId === gameId) {
              set({ progress: pct });
            }
          },
        });
        const analysis = saved?.analysis || saved;
        if (get().gameId === gameId) {
          set({
            analysis,
            status: 'complete',
            progress: 100,
            currentPly: 0,
            coachExplanations: mapCoachExplanations(analysis?.coachExplanations),
          });
        }
        return { status: 'complete', analysis };
      } catch {
        // Fall through to server-side Stockfish worker job
      }
    }

    try {
      const reqData = await analysisApi.requestAnalysis(
        gameId,
        forceRetry ? { retry: true } : {}
      );
      const analysis = reqData?.analysis || reqData;
      if (
        analysis?.status === 'complete' ||
        analysis?.moves?.length > 0 ||
        analysis?.evaluations?.length > 0
      ) {
        set({ analysis, status: 'complete', progress: 100, currentPly: 0 });
        return { status: 'complete', analysis };
      }
      if (analysis?.status === 'failed') {
        set({
          status: 'error',
          error: analysis.error || 'Engine analysis failed.',
        });
        return { status: 'error' };
      }
      set({
        status: 'pending',
        progress: analysis?.progress ?? 15,
      });
      return { status: 'pending', analysis };
    } catch (reqErr) {
      set({
        status: 'error',
        error: reqErr.message || 'Unable to generate game analysis.',
      });
      return { status: 'error' };
    }
  },

  pollAnalysis: async (gameId) => {
    try {
      const data = await analysisApi.getAnalysis(gameId);
      const analysis = data?.analysis || data;
      if (analysis?.status === 'failed') {
        set({
          status: 'error',
          error: analysis.error || 'Engine analysis failed.',
        });
        return 'error';
      }
      if (analysis?.status === 'pending' || analysis?.status === 'processing') {
        set({
          status: 'pending',
          progress: analysis.progress ?? get().progress,
        });
        return 'pending';
      }
      if (analysis && (analysis.moves || analysis.evaluations || analysis.status === 'complete')) {
        set({
          analysis,
          status: 'complete',
          progress: 100,
          coachExplanations: mapCoachExplanations(analysis?.coachExplanations),
        });
        return 'complete';
      }
      return 'pending';
    } catch (err) {
      if (err.status !== 404) {
        set({ status: 'error', error: err.message || 'Analysis failed' });
        return 'error';
      }
      return 'pending';
    }
  },

  requestCoachExplanation: async (gameId, ply, { retry = false } = {}) => {
    const cached = get().coachExplanations[ply];
    if (cached && !retry) return cached;

    set({ coachLoadingPly: ply, coachError: null });
    try {
      const data = await analysisApi.explainMove({ gameId, ply, retry });
      const explanation = data?.explanation || data;
      set((state) => ({
        coachExplanations: {
          ...state.coachExplanations,
          [ply]: explanation,
        },
        coachLoadingPly: null,
        coachError: null,
      }));
      return explanation;
    } catch (err) {
      set({
        coachLoadingPly: null,
        coachError: err.message || 'AI Coach is currently unavailable for this move.',
      });
      throw err;
    }
  },

  resetAnalysis: () =>
    set({
      gameId: null,
      game: null,
      analysis: null,
      status: 'idle',
      progress: 0,
      error: null,
      currentPly: 0,
      coachExplanations: {},
      coachLoadingPly: null,
      coachError: null,
    }),
}));
