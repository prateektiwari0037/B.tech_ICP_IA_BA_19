import { NavLink, useLocation } from 'react-router-dom';
import { Bot, GraduationCap, Home, LogIn, User, Users } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Hide mobile bottom dock during active fullscreen matches or spectating
  if (/^\/(game|watch)\/[^/]+/.test(pathname)) {
    return null;
  }

  const items = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/ai', label: 'vs AI', icon: Bot },
    { to: '/local', label: '2 Players', icon: Users },
    { to: '/learn', label: 'Learn', icon: GraduationCap },
    isAuthenticated && user?.username
      ? { to: `/u/${user.username}`, label: 'Profile', icon: User }
      : { to: '/login', label: 'Sign in', icon: LogIn },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--surface)]/95 backdrop-blur-lg md:hidden"
      style={{ paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5 px-1 pt-1">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition-all active:scale-95 ${
                isActive
                  ? 'text-[#F5A524]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-0.5 h-0.5 w-7 rounded-full bg-[#F5A524]"
                  />
                ) : null}
                <Icon className={`h-4.5 w-4.5 ${isActive ? 'scale-110' : ''} transition-transform`} />
                <span className="truncate max-w-full">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
