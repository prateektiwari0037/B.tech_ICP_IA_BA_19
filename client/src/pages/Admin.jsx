import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Gamepad2,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import EmptyState from '../components/common/EmptyState';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import AppLayout from '../components/layout/AppLayout';
import { adminApi } from '../services/admin.api';
import { useUiStore } from '../store/uiStore';
import { formatRelativeDate } from '../utils/formatters';

export default function Admin() {
  const addToast = useUiStore((s) => s.addToast);

  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');
  const [voidGameId, setVoidGameId] = useState('');
  const [voidReason, setVoidReason] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadAdminData = useCallback(async (searchQuery = '') => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, usersRes, reportsRes] = await Promise.all([
        adminApi.getStats(),
        adminApi.getUsers({ search: searchQuery || undefined, limit: 30 }),
        adminApi.getReports({ status: 'pending', limit: 30 }),
      ]);
      setStats(statsRes?.stats || statsRes);
      setUsers(Array.isArray(usersRes) ? usersRes : usersRes?.users || []);
      setReports(Array.isArray(reportsRes) ? reportsRes : reportsRes?.reports || []);
    } catch (err) {
      setError(err.message || 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleSearchUsers = async (e) => {
    e.preventDefault();
    try {
      const usersRes = await adminApi.getUsers({ search: search.trim() || undefined, limit: 30 });
      setUsers(Array.isArray(usersRes) ? usersRes : usersRes?.users || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Search failed', message: err.message });
    }
  };

  const handleToggleBan = async (userObj) => {
    const id = userObj.id || userObj._id;
    const nextBanned = !(userObj.banned || userObj.isBanned);
    setActionBusy(true);
    try {
      await adminApi.setUserBan(id, nextBanned, 'Admin moderation action');
      setUsers((prev) =>
        prev.map((u) => ((u.id || u._id) === id ? { ...u, banned: nextBanned, isBanned: nextBanned } : u))
      );
      addToast({
        type: 'success',
        title: nextBanned ? 'User banned' : 'User unbanned',
        message: `${userObj.username} status updated.`,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Action failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleVoidGame = async (e) => {
    e.preventDefault();
    const id = voidGameId.trim();
    if (!id) return;
    setActionBusy(true);
    try {
      await adminApi.voidGame(id, voidReason.trim() || 'Voided by administrator');
      setVoidGameId('');
      setVoidReason('');
      addToast({
        type: 'success',
        title: 'Game voided',
        message: `Game ${id} has been voided.`,
      });
      loadAdminData(search);
    } catch (err) {
      addToast({ type: 'error', title: 'Void failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveReport = async (reportId, resolutionStatus) => {
    setActionBusy(true);
    try {
      await adminApi.resolveReport(reportId, resolutionStatus);
      setReports((prev) => prev.filter((r) => (r.id || r._id) !== reportId));
      addToast({
        type: 'success',
        title: 'Report updated',
        message: `Marked as ${resolutionStatus}.`,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Failed to update report', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E5484D]/15 text-[#E5484D]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)]">Admin Moderation Dashboard</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Real-time telemetry, player moderation, and game integrity tools
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="py-16">
            <Loader label="Loading admin telemetry..." size="lg" />
          </div>
        ) : error ? (
          <ErrorState title="Admin access error" message={error} onRetry={() => loadAdminData(search)} />
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Users className="h-4 w-4 text-[#46a758]" />
                  <span>Online Users</span>
                </div>
                <p className="font-mono-tabular mt-2 text-3xl font-bold text-[var(--text-primary)]">
                  {stats?.onlineUsers ?? '—'}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Activity className="h-4 w-4 text-[#F5A524]" />
                  <span>Live Games</span>
                </div>
                <p className="font-mono-tabular mt-2 text-3xl font-bold text-[var(--text-primary)]">
                  {stats?.liveGames ?? '—'}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Gamepad2 className="h-4 w-4 text-[#F5A524]" />
                  <span>Games Played Today</span>
                </div>
                <p className="font-mono-tabular mt-2 text-3xl font-bold text-[var(--text-primary)]">
                  {stats?.gamesToday ?? stats?.gamesPlayedToday ?? '—'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Reports Queue */}
              <section className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Reports Queue ({reports.length})
                </h2>

                {reports.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle2}
                    title="No pending reports"
                    description="All moderation reports have been reviewed."
                  />
                ) : (
                  <div className="space-y-3">
                    {reports.map((rep) => {
                      const repId = rep.id || rep._id;
                      const gId = rep.gameId || rep.game?._id || rep.game?.id;
                      return (
                        <div
                          key={repId}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3.5 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[var(--text-primary)]">
                              Target: {rep.reportedUser?.username || rep.reportedUsername || 'User'}
                            </span>
                            <span className="text-[var(--text-muted)]">
                              {formatRelativeDate(rep.createdAt)}
                            </span>
                          </div>
                          <p className="text-[var(--text-secondary)]">{rep.reason || 'Misconduct report'}</p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleResolveReport(repId, 'resolved')}
                              className="rounded-md bg-[#46a758] px-2.5 py-1 font-semibold text-white hover:opacity-90"
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleResolveReport(repId, 'dismissed')}
                              className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            >
                              Dismiss
                            </button>
                            {gId ? (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => setVoidGameId(gId)}
                                className="ml-auto text-[#E5484D] hover:underline"
                              >
                                Void Game #{String(gId).slice(-6)}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Void Game Form */}
                <form
                  onSubmit={handleVoidGame}
                  className="border-t border-[var(--border-subtle)] pt-4 space-y-2.5"
                >
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Void Game by ID
                  </h3>
                  <input
                    type="text"
                    value={voidGameId}
                    onChange={(e) => setVoidGameId(e.target.value)}
                    placeholder="Enter Game ID"
                    aria-label="Game ID to void"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={voidReason}
                    onChange={(e) => setVoidReason(e.target.value)}
                    placeholder="Reason (optional)"
                    aria-label="Reason for voiding game"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy || !voidGameId.trim()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#E5484D] py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-45"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Void Game &amp; Revert Ratings
                  </button>
                </form>
              </section>

              {/* Users Table */}
              <section className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">Users Management</h2>
                  <form onSubmit={handleSearchUsers} className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search username or email"
                        aria-label="Search users"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#F5A524] px-3 py-1.5 text-xs font-semibold text-[#161512]"
                    >
                      Search
                    </button>
                  </form>
                </div>

                {users.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No users found"
                    description="Try clearing or refining your search query."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                          <th className="py-2.5 pr-3">Username</th>
                          <th className="py-2.5 pr-3">Role</th>
                          <th className="py-2.5 pr-3">Status</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {users.map((u) => {
                          const uid = u.id || u._id;
                          const isBanned = Boolean(u.banned || u.isBanned);
                          return (
                            <tr key={uid} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-[var(--text-primary)]">{u.username}</p>
                                <p className="text-[11px] text-[var(--text-muted)]">{u.email}</p>
                              </td>
                              <td className="py-2.5 pr-3 capitalize text-[var(--text-secondary)]">
                                {u.role || 'user'}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`rounded px-2 py-0.5 font-semibold ${
                                    isBanned
                                      ? 'bg-[#E5484D]/15 text-[#E5484D]'
                                      : 'bg-[#46a758]/15 text-[#46a758]'
                                  }`}
                                >
                                  {isBanned ? 'Banned' : 'Active'}
                                </span>
                              </td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  disabled={actionBusy || u.role === 'admin'}
                                  onClick={() => handleToggleBan(u)}
                                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold disabled:opacity-40 ${
                                    isBanned
                                      ? 'border border-[var(--border-subtle)] bg-[var(--background)] text-[var(--text-primary)]'
                                      : 'bg-[#E5484D]/15 text-[#E5484D] hover:bg-[#E5484D]/25'
                                  }`}
                                >
                                  <Ban className="h-3 w-3" />
                                  {isBanned ? 'Unban' : 'Ban'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
