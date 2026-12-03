import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Crown, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export default function Signup() {
  const navigate = useNavigate();

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const register = useAuthStore((s) => s.register);
  const isLoading = useAuthStore((s) => s.isLoading);
  const addToast = useUiStore((s) => s.addToast);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const validate = () => {
    const errors = {};
    const trimmedUser = username.trim();
    const trimmedEmail = email.trim();

    if (!trimmedUser) {
      errors.username = 'Username is required.';
    } else if (!USERNAME_REGEX.test(trimmedUser)) {
      errors.username = 'Use 3–24 characters (letters, numbers, underscores).';
    }

    if (!trimmedEmail) {
      errors.email = 'Email is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;
    setServerError('');

    if (!validate()) return;

    try {
      const user = await register({
        username: username.trim(),
        email: email.trim(),
        password,
      });

      addToast({
        type: 'success',
        title: 'Account created',
        message: user ? `Welcome to ChessArena, ${user.username}!` : 'Please sign in to continue.',
      });

      navigate(user ? '/' : '/login', { replace: true });
    } catch (err) {
      const msg = err.message || 'Could not create account.';
      setServerError(msg);
      if (err.details && typeof err.details === 'object') {
        setFieldErrors((prev) => ({ ...prev, ...err.details }));
      }
      addToast({
        type: 'error',
        title: 'Registration failed',
        message: msg,
      });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 sm:p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#769656] text-[#EEEED2]">
              <Crown className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Chess<span className="text-[#F5A524]">Arena</span>
            </span>
          </Link>
          <h1 className="mt-4 text-xl font-semibold text-[var(--text-primary)]">Create your account</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track your Bullet, Blitz, and Rapid ratings with AI review.
          </p>
        </div>

        {serverError ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-[#E5484D]/40 bg-[#E5484D]/10 px-3.5 py-2.5 text-sm text-[#f28b8e]"
          >
            {serverError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="signup-username"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="signup-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (fieldErrors.username) setFieldErrors((p) => ({ ...p, username: '' }));
                }}
                placeholder="grandmaster_99"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 pl-10 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
              />
            </div>
            {fieldErrors.username ? (
              <p className="mt-1 text-xs text-[#E5484D]">{fieldErrors.username}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor="signup-email" className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                }}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 pl-10 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
              />
            </div>
            {fieldErrors.email ? (
              <p className="mt-1 text-xs text-[#E5484D]">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
                placeholder="Minimum 8 characters"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-[#E5484D]">{fieldErrors.password}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="signup-confirm"
              className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
            >
              Confirm password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                id="signup-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                  }
                }}
                placeholder="Re-enter your password"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--background)] py-2.5 pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#F5A524] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p className="mt-1 text-xs text-[#E5484D]">{fieldErrors.confirmPassword}</p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="mt-2 flex w-full items-center justify-center rounded-lg bg-[#F5A524] py-2.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b] disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
          >
            {isLoading ? 'Creating account...' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[#F5A524] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
