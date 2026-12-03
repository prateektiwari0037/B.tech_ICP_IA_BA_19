import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Gamepad2,
  History,
  Search,
  ShieldAlert,
  Trash2,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import EmptyState from '../components/common/EmptyState';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import Modal from '../components/common/Modal';
import AppLayout from '../components/layout/AppLayout';
import { adminApi } from '../services/admin.api';
import { useUiStore } from '../store/uiStore';
import { formatRelativeDate, formatTimeControl } from '../utils/formatters';

export default function Admin() {
  const addToast = useUiStore((s) => s.addToast);

  const [stats, setStats] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'games' | 'audit'

  // Users state
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);

  // Reports state
  const [reports, setReports] = useState([]);
  const [reportFilter, setReportFilter] = useState('pending');

  // Games state
  const [games, setGames] = useState([]);
  const [gameFilter, setGameFilter] = useState('all');
  const [gamePage, setGamePage] = useState(1);
  const [gameTotalPages, setGameTotalPages] = useState(1);
  const [voidGameId, setVoidGameId] = useState('');
  const [voidReason, setVoidReason] = useState('');

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState([]);

  // Inspection modals
  const [inspectedUser, setInspectedUser] = useState(null);
  const [inspectedGame, setInspectedGame] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadAdminData = useCallback(
    async ({
      searchQuery = search,
      uFilter = userFilter,
      uPage = userPage,
      rFilter = reportFilter,
    } = {}) => {
      setLoading(true);
      setError('');
      try {
        const [statsRes, usersRes, reportsRes] = await Promise.all([
          adminApi.getStats(),
          adminApi.getUsers({
            search: searchQuery || undefined,
            filter: uFilter,
            page: uPage,
            limit: 15,
          }),
          adminApi.getReports({ status: rFilter, limit: 30 }),
        ]);
        setStats(statsRes?.stats || statsRes);
        setUsers(Array.isArray(usersRes) ? usersRes : usersRes?.users || []);
        setUserTotalPages(usersRes?.totalPages || 1);
        setReports(Array.isArray(reportsRes) ? reportsRes : reportsRes?.reports || []);
      } catch (err) {
        setError(err.message || 'Unable to load admin dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [search, userFilter, userPage, reportFilter]
  );

  const loadGames = useCallback(async (status = gameFilter, page = gamePage) => {
    try {
      const res = await adminApi.getGames({ status, page, limit: 15 });
      setGames(res?.games || []);
      setGameTotalPages(res?.totalPages || 1);
    } catch (err) {
      addToast({ type: 'error', title: 'Games load failed', message: err.message });
    }
  }, [gameFilter, gamePage, addToast]);

  const loadAuditLogs = useCallback(async () => {
    try {
      const res = await adminApi.getAuditLogs({ limit: 30 });
      setAuditLogs(res?.logs || []);
    } catch (err) {
      addToast({ type: 'error', title: 'Audit logs failed', message: err.message });
    }
  }, [addToast]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (activeTab === 'games') loadGames(gameFilter, gamePage);
    if (activeTab === 'audit') loadAuditLogs();
  }, [activeTab, gameFilter, gamePage, loadGames, loadAuditLogs]);

  const handleSearchUsers = async (e) => {
    e.preventDefault();
    setUserPage(1);
    loadAdminData({ searchQuery: search.trim(), uFilter: userFilter, uPage: 1 });
  };

  const handleToggleBan = async (userObj) => {
    const id = userObj.id || userObj._id;
    const nextBanned = !(userObj.banned || userObj.isBanned);
    setActionBusy(true);
    try {
      await adminApi.setUserBan(id, nextBanned, 'Admin moderation action');
      setUsers((prev) =>
        prev.map((u) =>
          (u.id || u._id) === id ? { ...u, banned: nextBanned, isBanned: nextBanned } : u
        )
      );
      addToast({
        type: 'success',
        title: nextBanned ? 'User banned' : 'User unbanned',
        message: `${userObj.username} status updated.`,
      });
      loadAdminData();
    } catch (err) {
      addToast({ type: 'error', title: 'Action failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleFlag = async (userObj) => {
    const id = userObj.id || userObj._id;
    const nextFlagged = !userObj.flagged;
    setActionBusy(true);
    try {
      await adminApi.setUserFlag(id, nextFlagged, 'Manual cheat/fair-play review flag');
      setUsers((prev) =>
        prev.map((u) => ((u.id || u._id) === id ? { ...u, flagged: nextFlagged } : u))
      );
      addToast({
        type: 'info',
        title: nextFlagged ? 'Account flagged' : 'Flag removed',
        message: `${userObj.username} updated.`,
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Flag failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleInspectGame = async (gameId) => {
    setInspectLoading(true);
    try {
      const data = await adminApi.getGameDetails(gameId);
      setInspectedGame(data);
    } catch (err) {
      addToast({ type: 'error', title: 'Inspection failed', message: err.message });
    } finally {
      setInspectLoading(false);
    }
  };

  const handleVoidGameById = async (targetId, reasonText) => {
    const id = String(targetId || '').trim();
    if (!id) return;
    setActionBusy(true);
    try {
      await adminApi.voidGame(id, reasonText || 'Voided by administrator');
      setVoidGameId('');
      setVoidReason('');
      setInspectedGame(null);
      addToast({
        type: 'success',
        title: 'Game voided',
        message: `Game ${id} voided and rating deltas reverted.`,
      });
      loadAdminData();
      if (activeTab === 'games') loadGames(gameFilter, gamePage);
    } catch (err) {
      addToast({ type: 'error', title: 'Void failed', message: err.message });
    } finally {
      setActionBusy(false);
    }
  };

  const handleVoidGame = async (e) => {
    e.preventDefault();
    await handleVoidGameById(voidGameId, voidReason.trim());
  };

  const handleResolveReport = async (reportId, resolutionStatus) => {
    setActionBusy(true);
    try {
      await adminApi.resolveReport(reportId, resolutionStatus);
      addToast({
        type: 'success',
        title: 'Report updated',
        message: `Marked as ${resolutionStatus}.`,
      });
      loadAdminData();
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
              <h1 className="text-xl font-bold text-[var(--text-primary)]">
                Admin Moderation Dashboard
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Database-driven telemetry, player moderation, game inspection, and audit logs
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-1 text-xs">
            {[
              { id: 'overview', label: 'Users & Reports' },
              { id: 'games', label: 'Games' },
              { id: 'audit', label: 'Audit Logs' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#F5A524] text-[#161512]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading && !stats ? (
          <div className="py-16">
            <Loader label="Loading admin telemetry..." size="lg" />
          </div>
        ) : error ? (
          <ErrorState
            title="Admin access error"
            message={error}
            onRetry={() => loadAdminData()}
          />
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {[
                { label: 'Total Users', value: stats?.totalUsers, icon: Users, color: 'text-[#F5A524]' },
                { label: 'Online Users', value: stats?.onlineUsers, icon: UserCheck, color: 'text-[#46a758]' },
                { label: 'Live Games', value: stats?.liveGames, icon: Activity, color: 'text-[#46a758]' },
                { label: 'Completed', value: stats?.completedGames, icon: Trophy, color: 'text-[#F5A524]' },
                { label: 'Played Today', value: stats?.gamesToday, icon: Gamepad2, color: 'text-[#F5A524]' },
                { label: 'Pending Reports', value: stats?.pendingReports, icon: ShieldAlert, color: 'text-[#E5484D]' },
                { label: 'Banned Users', value: stats?.bannedUsers, icon: Ban, color: 'text-[#E5484D]' },
              ].map(({ label, value, icon: Icon, color }) => (
                <div
                  key={label}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <Icon className={`h-3.5 w-3.5 ${color}`} />
                    <span className="truncate">{label}</span>
                  </div>
                  <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
                    {value ?? '—'}
                  </p>
                </div>
              ))}
            </div>

            {activeTab === 'overview' ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Reports Queue */}
                <section className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Reports Queue ({reports.length})
                    </h2>
                    <select
                      aria-label="Filter reports by status"
                      value={reportFilter}
                      onChange={(e) => setReportFilter(e.target.value)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                    >
                      <option value="pending">Pending</option>
                      <option value="reviewed">Reviewed</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                      <option value="all">All</option>
                    </select>
                  </div>

                  {reports.length === 0 ? (
                    <EmptyState
                      icon={CheckCircle2}
                      title={`No ${reportFilter} reports`}
                      description="All moderation reports matching this filter are cleared."
                    />
                  ) : (
                    <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                      {reports.map((rep) => {
                        const repId = rep.id || rep._id;
                        const gId = rep.gameId || rep.game?._id || rep.game?.id;
                        return (
                          <div
                            key={repId}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3.5 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[var(--text-primary)]">
                                Target: {rep.reportedUsername || 'User'}
                              </span>
                              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] capitalize text-[var(--text-secondary)]">
                                {rep.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              Reported by {rep.reporterUsername || 'Player'} &bull;{' '}
                              {formatRelativeDate(rep.createdAt)}
                            </p>
                            <p className="text-[var(--text-secondary)]">
                              {rep.reason || 'Misconduct report'}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => handleResolveReport(repId, 'reviewed')}
                                className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                Mark Reviewed
                              </button>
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
                                className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                Dismiss
                              </button>
                              {gId ? (
                                <button
                                  type="button"
                                  disabled={inspectLoading}
                                  onClick={() => handleInspectGame(gId)}
                                  className="ml-auto inline-flex items-center gap-1 text-[#F5A524] hover:underline"
                                >
                                  <Eye className="h-3 w-3" />
                                  Inspect Game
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
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Users Management
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Filter users"
                        value={userFilter}
                        onChange={(e) => {
                          setUserFilter(e.target.value);
                          setUserPage(1);
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="all">All</option>
                        <option value="active">Active</option>
                        <option value="banned">Banned</option>
                        <option value="flagged">Flagged</option>
                      </select>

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
                  </div>

                  {users.length === 0 ? (
                    <EmptyState
                      icon={Users}
                      title="No users found"
                      description="Try clearing or refining your search or filter."
                    />
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                              <th className="py-2.5 pr-3">User</th>
                              <th className="py-2.5 pr-3">Blitz</th>
                              <th className="py-2.5 pr-3">Status</th>
                              <th className="py-2.5 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {users.map((u) => {
                              const uid = u.id || u._id;
                              const isBanned = Boolean(u.banned || u.isBanned);
                              return (
                                <tr key={uid} className="hover:bg-white/[0.02]">
                                  <td className="py-2.5 pr-3">
                                    <button
                                      type="button"
                                      onClick={() => setInspectedUser(u)}
                                      className="text-left hover:underline"
                                    >
                                      <p className="font-semibold text-[var(--text-primary)]">
                                        {u.username}{' '}
                                        {u.flagged ? (
                                          <span className="ml-1 rounded bg-[#F5A524]/20 px-1.5 py-0.5 text-[10px] text-[#F5A524]">
                                            Flagged
                                          </span>
                                        ) : null}
                                      </p>
                                      <p className="text-[11px] text-[var(--text-muted)]">
                                        {u.email}
                                      </p>
                                    </button>
                                  </td>
                                  <td className="font-mono-tabular py-2.5 pr-3 text-[var(--text-secondary)]">
                                    {u.ratings?.blitz ?? 1200}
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
                                  <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => handleToggleFlag(u)}
                                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold ${
                                        u.flagged
                                          ? 'bg-[#F5A524]/20 text-[#F5A524]'
                                          : 'border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <Flag className="h-3 w-3" />
                                      {u.flagged ? 'Unflag' : 'Flag'}
                                    </button>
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

                      {userTotalPages > 1 ? (
                        <div className="flex items-center justify-end gap-2 text-xs">
                          <button
                            type="button"
                            disabled={userPage <= 1}
                            onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                            className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                          <span className="font-mono-tabular text-[var(--text-secondary)]">
                            {userPage} / {userTotalPages}
                          </span>
                          <button
                            type="button"
                            disabled={userPage >= userTotalPages}
                            onClick={() => setUserPage((p) => p + 1)}
                            className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </>
                  )}
                </section>
              </div>
            ) : activeTab === 'games' ? (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Games Management
                  </h2>
                  <select
                    aria-label="Filter games by status"
                    value={gameFilter}
                    onChange={(e) => {
                      setGameFilter(e.target.value);
                      setGamePage(1);
                    }}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="ACTIVE">Active</option>
                    <option value="FINISHED">Finished</option>
                    <option value="VOIDED">Voided</option>
                    <option value="ABORTED">Aborted</option>
                  </select>
                </div>

                {games.length === 0 ? (
                  <EmptyState
                    icon={Gamepad2}
                    title="No games found"
                    description="No games match this status filter."
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                            <th className="py-2.5 pr-3">Players</th>
                            <th className="py-2.5 pr-3">Time</th>
                            <th className="py-2.5 pr-3">Status</th>
                            <th className="py-2.5 pr-3">Result</th>
                            <th className="py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {games.map((g) => (
                            <tr key={g.id}>
                              <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                                {g.white?.username || 'White'} vs {g.black?.username || 'Black'}
                              </td>
                              <td className="font-mono-tabular py-2.5 pr-3 text-[#F5A524]">
                                {formatTimeControl(g.timeControl)}
                              </td>
                              <td className="py-2.5 pr-3 capitalize text-[var(--text-secondary)]">
                                {g.status}
                              </td>
                              <td className="font-mono-tabular py-2.5 pr-3 text-[var(--text-primary)]">
                                {g.result || '—'}
                              </td>
                              <td className="py-2.5 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => handleInspectGame(g.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-primary)] hover:border-[#F5A524]/50"
                                >
                                  <Eye className="h-3 w-3" />
                                  Inspect
                                </button>
                                {g.status === 'finished' ? (
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() =>
                                      handleVoidGameById(g.id, 'Voided from Games tab')
                                    }
                                    className="inline-flex items-center gap-1 rounded-md bg-[#E5484D]/15 px-2.5 py-1 font-semibold text-[#E5484D] hover:bg-[#E5484D]/25"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Void
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {gameTotalPages > 1 ? (
                      <div className="flex items-center justify-end gap-2 text-xs">
                        <button
                          type="button"
                          disabled={gamePage <= 1}
                          onClick={() => setGamePage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span className="font-mono-tabular text-[var(--text-secondary)]">
                          {gamePage} / {gameTotalPages}
                        </span>
                        <button
                          type="button"
                          disabled={gamePage >= gameTotalPages}
                          onClick={() => setGamePage((p) => p + 1)}
                          className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            ) : (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#F5A524]" />
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Moderation Audit Logs
                  </h2>
                </div>

                {auditLogs.length === 0 ? (
                  <EmptyState
                    icon={History}
                    title="No audit events yet"
                    description="Bans, flags, report decisions, and voided games will appear here."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                          <th className="py-2.5 pr-3">Action</th>
                          <th className="py-2.5 pr-3">Admin</th>
                          <th className="py-2.5 pr-3">Reason</th>
                          <th className="py-2.5 text-right">When</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-[#F5A524]">
                              {log.action}
                            </td>
                            <td className="py-2.5 pr-3 text-[var(--text-primary)]">
                              {log.adminUsername}
                            </td>
                            <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                              {log.reason || '—'}
                            </td>
                            <td className="py-2.5 text-right text-[var(--text-muted)]">
                              {formatRelativeDate(log.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {/* Player Inspection Modal */}
      <Modal
        isOpen={Boolean(inspectedUser)}
        onClose={() => setInspectedUser(null)}
        title={`Player: ${inspectedUser?.username || ''}`}
      >
        {inspectedUser ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {['bullet', 'blitz', 'rapid'].map((cat) => (
                <div
                  key={cat}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3"
                >
                  <p className="capitalize text-[var(--text-muted)]">{cat}</p>
                  <p className="font-mono-tabular mt-1 text-lg font-bold text-[var(--text-primary)]">
                    {inspectedUser.ratings?.[cat] ?? 1200}
                  </p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3 space-y-1">
              <p className="text-[var(--text-secondary)]">
                W / L / D:{' '}
                <strong className="text-[var(--text-primary)]">
                  {inspectedUser.stats?.wins ?? 0} / {inspectedUser.stats?.losses ?? 0} /{' '}
                  {inspectedUser.stats?.draws ?? 0}
                </strong>
              </p>
              <p className="text-[var(--text-secondary)]">
                Email: <strong className="text-[var(--text-primary)]">{inspectedUser.email}</strong>
              </p>
            </div>
            <Link
              to={`/u/${inspectedUser.username}`}
              className="block w-full rounded-lg bg-[#F5A524] py-2 text-center font-semibold text-[#161512]"
            >
              Open Full Profile &amp; Game History
            </Link>
          </div>
        ) : null}
      </Modal>

      {/* Game Inspection Modal */}
      <Modal
        isOpen={Boolean(inspectedGame)}
        onClose={() => setInspectedGame(null)}
        title="Game Integrity Inspection"
      >
        {inspectedGame?.game ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3 space-y-1">
              <p className="font-semibold text-[var(--text-primary)]">
                {inspectedGame.game.white?.username || 'White'} vs{' '}
                {inspectedGame.game.black?.username || 'Black'}
              </p>
              <p className="text-[var(--text-secondary)]">
                Status: <strong className="capitalize">{inspectedGame.game.status}</strong> &bull;
                Result: <strong className="font-mono-tabular">{inspectedGame.game.result || '—'}</strong>{' '}
                &bull; Reason: {inspectedGame.game.endReason || '—'}
              </p>
              {inspectedGame.game.ratingDelta ? (
                <p className="font-mono-tabular text-[var(--text-secondary)]">
                  Rating Delta: W {inspectedGame.game.ratingDelta.w ?? 0} / B{' '}
                  {inspectedGame.game.ratingDelta.b ?? 0}
                </p>
              ) : null}
            </div>

            {inspectedGame.analysis ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3">
                <p className="font-semibold text-[#F5A524]">Cached Engine Accuracy</p>
                <p className="font-mono-tabular mt-1 text-[var(--text-primary)]">
                  White: {inspectedGame.analysis.accuracy?.w ?? 0}% &bull; Black:{' '}
                  {inspectedGame.analysis.accuracy?.b ?? 0}%
                </p>
              </div>
            ) : null}

            <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-3 font-mono-tabular text-[11px] text-[var(--text-secondary)]">
              {(inspectedGame.game.moves || []).length === 0
                ? 'No moves recorded.'
                : inspectedGame.game.moves.map((m, i) => `${i + 1}. ${m.san}`).join('  ')}
            </div>

            <div className="flex gap-2">
              <Link
                to={`/review/${inspectedGame.game.id}`}
                className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2 text-center font-semibold text-[var(--text-primary)]"
              >
                Open Review
              </Link>
              {inspectedGame.game.status === 'finished' ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    handleVoidGameById(inspectedGame.game.id, 'Voided after game inspection')
                  }
                  className="flex-1 rounded-lg bg-[#E5484D] py-2 font-semibold text-white"
                >
                  Void Game
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </AppLayout>
  );
}
