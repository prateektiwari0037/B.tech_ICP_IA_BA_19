import api from './api';

export const adminApi = {
  getStats() {
    return api.get('/admin/stats');
  },
  getUsers(params = {}) {
    return api.get('/admin/users', { params });
  },
  setUserBan(userId, banned, reason = '') {
    return api.patch(`/admin/users/${encodeURIComponent(userId)}/ban`, { banned, reason });
  },
  voidGame(gameId, reason = '') {
    return api.post(`/admin/games/${encodeURIComponent(gameId)}/void`, { reason });
  },
  getReports(params = {}) {
    return api.get('/admin/reports', { params });
  },
  resolveReport(reportId, status, resolutionNote = '') {
    return api.patch(`/admin/reports/${encodeURIComponent(reportId)}`, {
      status,
      resolutionNote,
    });
  },
};
