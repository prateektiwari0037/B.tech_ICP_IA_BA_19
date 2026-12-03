import { Link } from 'react-router-dom';
import { Eye, Radio, RefreshCw } from 'lucide-react';
import { formatTimeControl } from '../../utils/formatters';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import Loader from '../common/Loader';

export default function LiveGames({ games, loading, error, onRefresh }) {
  return (
    <section aria-labelledby="live-games-heading" className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)]/60 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#46a758]" />
          <h2 id="live-games-heading" className="text-lg font-semibold text-[var(--text-primary)]">
            Live Games
          </h2>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="py-10">
          <Loader label="Loading active games..." />
        </div>
      ) : error ? (
        <ErrorState
          title="Unable to load live games"
          message={error}
          onRetry={onRefresh}
        />
      ) : !games || games.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No live games right now"
          description="Start a quick match or challenge a friend to kick off the arena."
        />
      ) : (
        <div className="divide-y divide-white/8 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
          {games.map((game) => {
            const gameId = game.id || game._id || game.gameId;
            const white = game.players?.white || game.white || {};
            const black = game.players?.black || game.black || {};
            const tc = formatTimeControl(game.timeControl);

            return (
              <div
                key={gameId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-elevated)]/70 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      {white.username || 'White'}
                    </span>
                    {white.rating !== undefined ? (
                      <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                        ({white.rating})
                      </span>
                    ) : null}
                    <span className="text-xs text-[var(--text-muted)]">vs</span>
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      {black.username || 'Black'}
                    </span>
                    {black.rating !== undefined ? (
                      <span className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                        ({black.rating})
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="font-mono-tabular rounded bg-[var(--surface-hover-subtle)] px-1.5 py-0.5 text-[#F5A524]">
                      {tc}
                    </span>
                    <span className="capitalize">{game.status || 'active'}</span>
                    {game.moveCount !== undefined ? (
                      <span>&bull; {game.moveCount} plies</span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      &bull; <Eye className="h-3 w-3" /> {game.spectatorCount ?? 0}
                    </span>
                  </div>
                </div>

                <Link
                  to={`/watch/${gameId}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[#F5A524]/50 hover:text-[#F5A524] transition-colors"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Watch
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
