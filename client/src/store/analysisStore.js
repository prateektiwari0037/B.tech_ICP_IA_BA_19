import { create } from 'zustand';
import { analysisApi } from '../services/analysis.api';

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

  loadAnalysis: async (gameId, gameData = null) => {
    set({
      gameId,
      game: gameData || get().game,
      status: 'loading',
      error: null,
      progress: 0,
      coachExplanations: {},
      coachError: null,
    });

    try {
      const data = await analysisApi.getAnalysis(gameId);
      const analysis = data?.analysis || data;

      if (!analysis || analysis.status === 'pending' || analysis.status === 'processing') {
        set({
          status: 'pending',
          progress: analysis?.progress ?? 20,
          analysis: analysis || null,
        });
        return { status: 'pending', analysis };
      }

      set({
        analysis,
        status: 'complete',
        progress: 100,
        currentPly: 0,
      });
      return { status: 'complete', analysis };
    } catch (err) {
      // If analysis does not exist yet (404), trigger analysis request
      if (err.status === 404 || err.code === 'NOT_FOUND') {
        set({ status: 'pending', progress: 10 });
        try {
          const reqData = await analysisApi.requestAnalysis(gameId);
          const analysis = reqData?.analysis || reqData;
          if (analysis?.moves || analysis?.evaluations || analysis?.status === 'complete') {
            set({ analysis, status: 'complete', progress: 100, currentPly: 0 });
            return { status: 'complete', analysis };
          }
          set({
            status: 'pending',
            progress: analysis?.progress ?? 25,
          });
          return { status: 'pending', analysis };
        } catch (reqErr) {
          set({
            status: 'error',
            error: reqErr.message || 'Unable to generate game analysis.',
          });
          return { status: 'error' };
        }
      }

      set({
        status: 'error',
        error: err.message || 'Failed to load game analysis.',
      });
      return { status: 'error' };
    }
  },

  pollAnalysis: async (gameId) => {
    try {
      const data = await analysisApi.getAnalysis(gameId);
      const analysis = data?.analysis || data;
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

  requestCoachExplanation: async (gameId, ply) => {
    const cached = get().coachExplanations[ply];
    if (cached) return cached;

    set({ coachLoadingPly: ply, coachError: null });
    try {
      const data = await analysisApi.explainMove({ gameId, ply });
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
