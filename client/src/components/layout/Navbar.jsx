import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  Crown,
  GraduationCap,
  Home,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  Swords,
  Sun,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useUiStore } from '../../store/uiStore';
import { getInitials } from '../../utils/formatters';

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const soundEnabled = useUiStore((s) => s.soundEnabled);
  const toggleSound = useUiStore((s) => s.toggleSound);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/login');
  };

  const navItems = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/local', label: '2 Players', icon: Users },
    { to: '/ai', label: 'Play AI', icon: Bot },
    { to: '/learn', label: 'Learn', icon: GraduationCap },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    ...(isAuthenticated && user?.username
      ? [{ to: `/u/${user.username}`, label: 'Profile', icon: User }]
      : []),
    ...(isAuthenticated && user?.role === 'admin'
      ? [{ to: '/admin', label: 'Admin', icon: ShieldAlert }]
      : []),
  ];

  const linkClass = ({ isActive }) =>
    `inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#F5A524]/15 text-[#F5A524]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--background)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#769656] text-[#EEEED2] shadow-sm">
              <Crown className="h-4.5 w-4.5" />
            </div>
            <span className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              Chess<span className="text-[#F5A524]">Arena</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={linkClass}>
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Mute game sounds' : 'Enable game sounds'}
            title={soundEnabled ? 'Sound On' : 'Sound Muted'}
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={theme === 'light'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="rounded-lg p-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {isAuthenticated && user ? (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to={`/u/${user.username}`}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 hover:border-[var(--border-subtle)] transition-colors"
              >
                {user.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.username}
                    className="h-6 w-6 rounded-md object-cover"
                  />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#769656]/30 text-xs font-bold text-[#EEEED2]">
                    {getInitials(user.username)}
                  </div>
                )}
                <span className="text-sm font-medium text-[var(--text-primary)]">{user.username}</span>
                <span className="font-mono-tabular rounded bg-[var(--surface-hover-subtle)] px-1.5 py-0.5 text-xs text-[#F5A524]">
                  {user.ratings?.blitz ?? 1200}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                title="Log out"
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[#E5484D]/15 hover:text-[#E5484D] transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-subtle)] transition-colors"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-[#F5A524] px-3.5 py-1.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] transition-colors"
              >
                Sign up
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover-subtle)] hover:text-[var(--text-primary)]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <NavLink
              to="/"
              end
              onClick={() => setMobileOpen(false)}
              className={linkClass}
            >
              <Swords className="h-4 w-4" />
              <span>Play & Lobby</span>
            </NavLink>
            {navItems.slice(1).map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={linkClass}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            {isAuthenticated && user ? (
              <div className="flex items-center justify-between">
                <Link
                  to={`/u/${user.username}`}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#769656]/30 text-xs font-bold text-[#EEEED2]">
                    {getInitials(user.username)}
                  </div>
                  <span>{user.username}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5484D]/15 px-3 py-1.5 text-xs font-medium text-[#E5484D]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Log out
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] py-2 text-center text-sm font-medium text-[var(--text-primary)]"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-[#F5A524] py-2 text-center text-sm font-semibold text-[#161512]"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
