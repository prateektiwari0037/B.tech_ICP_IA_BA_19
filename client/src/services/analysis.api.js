import api from './api';

export const analysisApi = {
  getAnalysis(gameId) {
    return api.get(`/games/${encodeURIComponent(gameId)}/analysis`);
  },
  requestAnalysis(gameId, payload = {}) {
    return api.post(`/games/${encodeURIComponent(gameId)}/analysis`, payload);
  },
  explainMove({ gameId, ply, retry = false }) {
    return api.post('/coach/explain', { gameId, ply, retry });
  },
  askCoachTutor({ question, fen, topic = 'general', skillLevel = 'beginner', history = [] }) {
    return api.post('/coach/teach', { question, fen, topic, skillLevel, history });
  },
};
