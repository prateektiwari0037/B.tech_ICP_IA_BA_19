import api from './api';

export const profileApi = {
  getUserProfile(username) {
    return api.get(`/users/${encodeURIComponent(username)}`);
  },
  getUserGames(username, params = {}) {
    return api.get(`/users/${encodeURIComponent(username)}/games`, { params });
  },
  getLeaderboard(category = 'blitz', page = 1, limit = 25) {
    return api.get('/leaderboard', {
      params: { category, page, limit },
    });
  },
};
