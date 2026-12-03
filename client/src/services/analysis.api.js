import api from './api';

export const analysisApi = {
  getAnalysis(gameId) {
    return api.get(`/games/${encodeURIComponent(gameId)}/analysis`);
  },
  requestAnalysis(gameId) {
    return api.post(`/games/${encodeURIComponent(gameId)}/analysis`);
  },
  explainMove({ gameId, ply }) {
    return api.post('/coach/explain', { gameId, ply });
  },
};
