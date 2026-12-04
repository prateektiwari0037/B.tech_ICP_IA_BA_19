import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  Calendar,
  Download,
  Flame,
  History,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import EmptyState from '../components/common/EmptyState';
import ErrorState from '../components/common/ErrorState';
import Loader from '../components/common/Loader';
import AppLayout from '../components/layout/AppLayout';
import { gameApi } from '../services/game.api';
import { profileApi } from '../services/profile.api';
import { useUiStore } from '../store/uiStore';
import {
  formatRelativeDate,
  formatTimeControl,
  getInitials,
} from '../utils/formatters';

export default function Profile() {
  const { username } = useParams();
  const addToast = useUiStore((s) => s.addToast);

  const [profile, setProfile] = useState(null);
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [historyCategory, setHistoryCategory] = useState('blitz');

  const fetchProfileData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [profileRes, gamesRes] = await Promise.all([
        profileApi.getUserProfile(username),
        profileApi.getUserGames(username, { limit: 20 }),
      ]);
      setProfile(profileRes?.user || profileRes);
      setGames(Array.isArray(gamesRes) ? gamesRes : gamesRes?.games || []);
    } catch (err) {
      setError(err.message || 'Unable to load player profile.');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    fetchProfileData();
  }, [fetchProfileData]);

  const handleDownloadPgn = async (gameId) => {
    if (downloadingId) return;
    setDownloadingId(gameId);
    try {
      const pgnText = await gameApi.getGamePgn(gameId);
      const blob = new Blob([pgnText], { type: 'application/x-chess-pgn;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chess-arena-${gameId}.pgn`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      addToast({ type: 'success', title: 'PGN downloaded', message: `Saved game ${gameId}.pgn` });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'PGN download failed',
        message: err.message || 'Unable to fetch PGN from server.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader label={`Loading ${username}'s profile...`} size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (error || !profile) {
    return (
      <AppLayout>
        <div className="mx-auto max-w-lg py-12">
          <ErrorState
            title="Profile unavailable"
            message={error || 'Player not found.'}
            onRetry={fetchProfileData}
          />
        </div>
      </AppLayout>
    );
  }

  const ratings = profile.ratings || { bullet: 1200, blitz: 1200, rapid: 1200 };
  const stats = profile.stats || {};
  const wins = stats.wins ?? 0;
  const losses = stats.losses ?? 0;
  const draws = stats.draws ?? 0;
  const totalGames = stats.total ?? wins + losses + draws;
  const winPct = totalGames > 0 ? ((wins / totalGames) * 100).toFixed(1) : '0.0';

  const aiStats = profile.aiStats || stats.ai || {};
  const aiTotal =
    aiStats.total ?? (aiStats.wins ?? 0) + (aiStats.losses ?? 0) + (aiStats.draws ?? 0);

  const rawHistory = profile.ratingHistory?.[historyCategory] || profile.ratingHistory || [];
  const chartData = Array.isArray(rawHistory)
    ? rawHistory
        .filter((pt) => !pt.category || pt.category === historyCategory)
        .map((pt, idx) => ({
          label: pt.date ? formatRelativeDate(pt.date) : `#${idx + 1}`,
          rating: pt.rating ?? pt.elo ?? pt.value,
        }))
    : [];

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header Card */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {profile.avatar || profile.avatarUrl ? (
                <img
                  src={profile.avatar || profile.avatarUrl}
                  alt={profile.username}
                  className="h-16 w-16 rounded-2xl object-cover border border-[var(--border-subtle)]"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#769656]/30 text-xl font-bold text-[#EEEED2]">
                  {getInitials(profile.username)}
                </div>
              )}

              <div>
                <h1 className="text-2xl font-bold text-[var(--text-primary)]">{profile.username}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                  {profile.createdAt ? (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      Joined {formatRelativeDate(profile.createdAt)}
                    </span>
                  ) : null}
                  <span>{totalGames} rated games</span>
                </div>
              </div>
            </div>
          </div>

          {/* Rating Cards */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { key: 'bullet', label: 'Bullet', icon: Flame, val: ratings.bullet },
              { key: 'blitz', label: 'Blitz', icon: Zap, val: ratings.blitz },
              { key: 'rapid', label: 'Rapid', icon: Timer, val: ratings.rapid },
            ].map(({ key, label, icon: Icon, val }) => (
              <div key={key} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--background)] p-4">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Icon className="h-4 w-4 text-[#F5A524]" />
                  <span>{label}</span>
                </div>
                <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
                  {val ?? 1200}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Stats + Rating Chart */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
              <div className="mb-4 flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#F5A524]" />
                <h2 className="text-base font-semibold text-[var(--text-primary)]">Multiplayer Statistics</h2>
              </div>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-[var(--background)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Wins</p>
                  <p className="font-mono-tabular mt-1 text-xl font-bold text-[#46a758]">{wins}</p>
                </div>
                <div className="rounded-xl bg-[var(--background)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Losses</p>
                  <p className="font-mono-tabular mt-1 text-xl font-bold text-[#E5484D]">
                    {losses}
                  </p>
                </div>
                <div className="rounded-xl bg-[var(--background)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Draws</p>
                  <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--text-primary)]">{draws}</p>
                </div>
                <div className="rounded-xl bg-[var(--background)] p-3">
                  <p className="text-xs text-[var(--text-secondary)]">Win Rate</p>
                  <p className="font-mono-tabular mt-1 text-xl font-bold text-[#F5A524]">
                    {winPct}%
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#F5A524]" />
                <h2 className="text-base font-semibold text-[var(--text-primary)]">AI Match Statistics</h2>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-lg bg-[var(--background)] p-2.5">
                  <p className="text-[var(--text-muted)]">Played</p>
                  <p className="font-mono-tabular mt-1 text-sm font-bold text-[var(--text-primary)]">
                    {aiTotal}
                  </p>
                </div>
                <div className="rounded-lg bg-[var(--background)] p-2.5">
                  <p className="text-[var(--text-muted)]">Wins</p>
                  <p className="font-mono-tabular mt-1 text-sm font-bold text-[#46a758]">
                    {aiStats.wins ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-[var(--background)] p-2.5">
                  <p className="text-[var(--text-muted)]">Losses</p>
                  <p className="font-mono-tabular mt-1 text-sm font-bold text-[#E5484D]">
                    {aiStats.losses ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-[var(--background)] p-2.5">
                  <p className="text-[var(--text-muted)]">Draws</p>
                  <p className="font-mono-tabular mt-1 text-sm font-bold text-[var(--text-primary)]">
                    {aiStats.draws ?? 0}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Rating History</h2>
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] p-0.5 text-xs">
                {['bullet', 'blitz', 'rapid'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setHistoryCategory(cat)}
                    className={`rounded-md px-3 py-1 capitalize font-medium transition-colors ${
                      historyCategory === cat
                        ? 'bg-[#F5A524] text-[#161512]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {chartData.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No rating history yet"
                description={`Play rated ${historyCategory} games to chart your Elo progression.`}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#78746c' }} stroke="#78746c" />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11, fill: '#78746c' }}
                      stroke="#78746c"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#161512',
                        borderColor: 'rgba(255,255,255,0.15)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#eceae4',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="rating"
                      stroke="#F5A524"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#F5A524' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Recent Games */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
          <div className="mb-4 flex items-center gap-2">
            <History className="h-4 w-4 text-[#F5A524]" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Recent Games</h2>
          </div>

          {games.length === 0 ? (
            <EmptyState
              icon={History}
              title="No completed games"
              description="Completed games will appear here with PGN export and AI review."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase text-[var(--text-muted)]">
                    <th className="py-2.5 pr-3">Opponent</th>
                    <th className="py-2.5 pr-3">Result</th>
                    <th className="py-2.5 pr-3">Time Control</th>
                    <th className="py-2.5 pr-3">Rating</th>
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {games.map((g) => {
                    const id = g.id || g._id || g.gameId;
                    const opponent = g.opponent?.username || g.opponentName || 'Opponent';
                    const outcome = g.userOutcome || g.result?.outcome || g.status;
                    const delta = g.ratingChange;

                    return (
                      <tr key={id} className="hover:bg-[var(--surface-hover-subtle)]">
                        <td className="py-3 pr-3 font-semibold text-[var(--text-primary)]">
                          {g.isAi ? `AI (${opponent})` : opponent}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`rounded px-2 py-0.5 font-semibold uppercase ${
                              outcome === 'win'
                                ? 'bg-[#46a758]/15 text-[#46a758]'
                                : outcome === 'loss'
                                  ? 'bg-[#E5484D]/15 text-[#E5484D]'
                                  : 'bg-[var(--surface-hover-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {outcome || 'Done'}
                          </span>
                        </td>
                        <td className="font-mono-tabular py-3 pr-3 text-[var(--text-secondary)]">
                          {formatTimeControl(g.timeControl)}
                        </td>
                        <td className="font-mono-tabular py-3 pr-3">
                          {delta !== undefined && delta !== null ? (
                            <span
                              className={
                                Number(delta) > 0
                                  ? 'text-[#46a758]'
                                  : Number(delta) < 0
                                    ? 'text-[#E5484D]'
                                    : 'text-[var(--text-secondary)]'
                              }
                            >
                              {Number(delta) > 0 ? `+${delta}` : delta}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">Unrated</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-[var(--text-muted)]">
                          {formatRelativeDate(g.createdAt)}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Link
                              to={`/review/${id}`}
                              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 font-medium text-[var(--text-primary)] hover:border-[#F5A524]/50 hover:text-[#F5A524]"
                            >
                              Review
                            </Link>
                            <button
                              type="button"
                              disabled={downloadingId === id}
                              onClick={() => handleDownloadPgn(id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PGN
                            </button>
                          </div>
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
    </AppLayout>
  );
}
