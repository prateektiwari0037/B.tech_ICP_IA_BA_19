import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Flame, Timer, Trophy, Zap } from 'lucide-react';
import EmptyState from '../components/common/EmptyState';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import AppLayout from '../components/layout/AppLayout';
import { profileApi } from '../services/profile.api';
import { useAuthStore } from '../store/authStore';
import { getInitials } from '../utils/formatters';

const CATEGORIES = [
  { id: 'bullet', label: 'Bullet', icon: Flame },
  { id: 'blitz', label: 'Blitz', icon: Zap },
  { id: 'rapid', label: 'Rapid', icon: Timer },
];

export default function Leaderboard() {
  const currentUser = useAuthStore((s) => s.user);
  const [category, setCategory] = useState('blitz');
  const [page, setPage] = useState(1);
  const [players, setPlayers] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const limit = 25;

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await profileApi.getLeaderboard(category, page, limit);
      const list = Array.isArray(data) ? data : data?.players || data?.leaderboard || [];
      setPlayers(list);
      setTotalPages(data?.pagination?.totalPages || data?.totalPages || 1);
    } catch (err) {
      setError(err.message || 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [category, page]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5A524]/15 text-[#F5A524]">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[var(--text-primary)]">Arena Leaderboard</h1>
              <p className="text-xs text-[var(--text-secondary)]">Top rated players by time control category</p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-1">
            {CATEGORIES.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setCategory(id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  category === id
                    ? 'bg-[#F5A524] text-[#161512]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
          {loading ? (
            <div className="py-12">
              <Loader label="Loading rankings..." />
            </div>
          ) : error ? (
            <ErrorState title="Leaderboard error" message={error} onRetry={fetchLeaderboard} />
          ) : players.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No ranked players yet"
              description={`No players currently appear on the ${category} leaderboard.`}
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-xs uppercase text-[var(--text-muted)]">
                      <th className="w-16 sm:w-20 py-3 pr-3">Rank</th>
                      <th className="py-3 pr-3">Player</th>
                      <th className="py-3 pr-3 text-right">Rating</th>
                      <th className="py-3 pr-3 text-right hidden md:table-cell">W / L / D</th>
                      <th className="py-3 text-right hidden sm:table-cell">Games</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {players.map((entry, idx) => {
                      const rank = entry.rank ?? (page - 1) * limit + idx + 1;
                      const rating =
                        entry.rating ?? entry.ratings?.[category] ?? entry[`${category}Rating`];
                      const catStats = entry.categoryStats || entry.stats?.[category];
                      const gamesCount =
                        entry.gamesPlayed ??
                        entry.totalGames ??
                        (catStats
                          ? Number(catStats.wins || 0) +
                            Number(catStats.losses || 0) +
                            Number(catStats.draws || 0)
                          : null);
                      const isCurrentUser =
                        currentUser?.username &&
                        currentUser.username.toLowerCase() === String(entry.username || '').toLowerCase();

                      return (
                        <tr
                          key={entry.id || entry._id || entry.username}
                          className={`hover:bg-[var(--surface-hover-subtle)] ${
                            isCurrentUser ? 'bg-[#F5A524]/10' : ''
                          }`}
                        >
                          <td className="font-mono-tabular py-3 pr-3 font-bold text-[#F5A524]">
                            #{rank}
                          </td>
                          <td className="py-3 pr-3">
                            <Link
                              to={`/u/${entry.username}`}
                              className="inline-flex items-center gap-2.5 font-medium text-[var(--text-primary)] hover:text-[#F5A524]"
                            >
                              {entry.avatar ? (
                                <img
                                  src={entry.avatar}
                                  alt={entry.username}
                                  className="h-7 w-7 rounded-md object-cover"
                                />
                              ) : (
                                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#769656]/25 text-[11px] font-bold text-[#EEEED2]">
                                  {getInitials(entry.username)}
                                </span>
                              )}
                              <span>{entry.username}</span>
                              {isCurrentUser ? (
                                <span className="rounded bg-[#F5A524]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#F5A524]">
                                  You
                                </span>
                              ) : null}
                            </Link>
                          </td>
                          <td className="font-mono-tabular py-3 pr-3 text-right font-bold text-[var(--text-primary)]">
                            {rating ?? '—'}
                          </td>
                          <td className="font-mono-tabular py-3 pr-3 text-right text-xs text-[var(--text-secondary)] hidden md:table-cell">
                            {catStats
                              ? `${catStats.wins ?? 0} / ${catStats.losses ?? 0} / ${catStats.draws ?? 0}`
                              : '—'}
                          </td>
                          <td className="font-mono-tabular py-3 text-right text-[var(--text-secondary)] hidden sm:table-cell">
                            {gamesCount ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-secondary)]">
                <span>
                  Page <strong className="text-[var(--text-primary)]">{page}</strong> of{' '}
                  <strong className="text-[var(--text-primary)]">{totalPages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
