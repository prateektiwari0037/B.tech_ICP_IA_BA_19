import { NavLink } from 'react-router-dom';
import { Bot, Home, ShieldAlert, Trophy, User, Users } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const items = [
    { to: '/', label: 'Play', icon: Home, end: true },
    { to: '/local', label: '2 Players', icon: Users },
    { to: '/ai', label: 'vs AI', icon: Bot },
    { to: '/leaderboard', label: 'Ranks', icon: Trophy },
    ...(isAuthenticated && user?.username
      ? [{ to: `/u/${user.username}`, label: 'Profile', icon: User }]
      : []),
    ...(isAuthenticated && user?.role === 'admin'
      ? [{ to: '/admin', label: 'Admin', icon: ShieldAlert }]
      : []),
  ];

  return (
    <aside
      aria-label="Quick rail"
      className="hidden lg:flex w-16 shrink-0 flex-col items-center gap-2 border-r border-[var(--border-subtle)] bg-[var(--surface)] py-4"
    >
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex w-12 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors ${
              isActive
                ? 'bg-[var(--surface)] text-[#F5A524] ring-1 ring-[#F5A524]/30'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface)]/60 hover:text-[var(--text-primary)]'
            }`
          }
        >
          <Icon className="h-4.5 w-4.5" />
          <span>{label}</span>
        </NavLink>
      ))}
    </aside>
  );
}
