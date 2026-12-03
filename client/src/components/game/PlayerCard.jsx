import { Link } from 'react-router-dom';
import { Bot, WifiOff } from 'lucide-react';
import { getInitials } from '../../utils/formatters';

export default function PlayerCard({
  player,
  color = 'white',
  isTurn = false,
  connectionState = 'online', // 'online' | 'disconnected' | 'reconnecting'
  isAi = false,
  clockSlot = null,
}) {
  const username = player?.username || player?.name || (color === 'white' ? 'White' : 'Black');
  const rating = player?.rating ?? player?.elo;
  const avatar = player?.avatar || player?.avatarUrl;
  const isProfileLink = Boolean(player?.username) && !isAi && !player?.isGuest;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
        isTurn
          ? 'border-[#F5A524]/45 bg-[var(--surface)]'
          : 'border-[var(--border-subtle)] bg-[var(--surface)]/70'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative shrink-0">
          {isAi ? (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F5A524]/15 text-[#F5A524]">
              <Bot className="h-5 w-5" />
            </div>
          ) : avatar ? (
            <img
              src={avatar}
              alt={username}
              className="h-9 w-9 rounded-lg object-cover border border-[var(--border-subtle)]"
            />
          ) : (
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold border ${
                color === 'white'
                  ? 'border-[var(--border-subtle)] bg-[#EEEED2] text-[#161512]'
                  : 'border-[var(--border-subtle)] bg-[var(--background)] text-[#EEEED2]'
              }`}
            >
              {getInitials(username)}
            </div>
          )}

          {isTurn ? (
            <span
              title="Active turn"
              className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#262421] bg-[#F5A524]"
            />
          ) : null}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {isProfileLink ? (
              <Link
                to={`/u/${player.username}`}
                className="truncate text-sm font-semibold text-[var(--text-primary)] hover:text-[#F5A524] transition-colors"
              >
                {username}
              </Link>
            ) : (
              <span className="truncate text-sm font-semibold text-[var(--text-primary)]">{username}</span>
            )}

            {rating !== undefined && rating !== null && !isAi ? (
              <span className="font-mono-tabular rounded bg-[var(--surface-hover-subtle)] px-1.5 py-0.5 text-xs text-[var(--text-secondary)]">
                {rating}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="capitalize">{color}</span>
            {connectionState !== 'online' ? (
              <span className="inline-flex items-center gap-1 text-[#E5484D]">
                <WifiOff className="h-3 w-3" />
                {connectionState === 'reconnecting' ? 'Reconnecting...' : 'Disconnected'}
              </span>
            ) : isTurn ? (
              <span className="text-[#F5A524]">Turn to move</span>
            ) : null}
          </div>
        </div>
      </div>

      {clockSlot ? <div className="shrink-0">{clockSlot}</div> : null}
    </div>
  );
}
