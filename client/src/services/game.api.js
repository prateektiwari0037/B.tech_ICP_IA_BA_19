import api, { API_BASE_URL, getAuthToken } from './api';

export const gameApi = {
  getGame(gameId) {
    return api.get(`/games/${encodeURIComponent(gameId)}`);
  },
  getLiveGames(params = {}) {
    return api.get('/games/live', { params });
  },
  async getGamePgn(gameId) {
    const token = getAuthToken();
    const response = await fetch(`${API_BASE_URL}/games/${encodeURIComponent(gameId)}/pgn`, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) {
      throw new Error('Failed to download PGN');
    }
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await response.json();
      return json?.data?.pgn || json?.pgn || '';
    }
    return response.text();
  },
  createAiGame(payload) {
    return api.post('/games/ai', payload);
  },
  saveAiMove(gameId, payload) {
    return api.post(`/games/ai/${encodeURIComponent(gameId)}/moves`, payload);
  },
  finishAiGame(gameId, payload) {
    return api.post(`/games/ai/${encodeURIComponent(gameId)}/finish`, payload);
  },
  createChallenge(payload) {
    return api.post('/challenges', payload);
  },
  getChallenge(code) {
    return api.get(`/challenges/${encodeURIComponent(code)}`);
  },
  acceptChallenge(code) {
    return api.post(`/challenges/${encodeURIComponent(code)}/accept`);
  },
  cancelChallenge(code) {
    return api.post(`/challenges/${encodeURIComponent(code)}/cancel`);
  },
  submitReport(payload) {
    return api.post('/reports', payload);
  },
};
