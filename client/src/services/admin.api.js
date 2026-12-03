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
  setUserFlag(userId, flagged, reason = '') {
    return api.patch(`/admin/users/${encodeURIComponent(userId)}/flag`, { flagged, reason });
  },
  getGames(params = {}) {
    return api.get('/admin/games', { params });
  },
  getGameDetails(gameId) {
    return api.get(`/admin/games/${encodeURIComponent(gameId)}`);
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
  getAuditLogs(params = {}) {
    return api.get('/admin/audit-logs', { params });
  },
};
