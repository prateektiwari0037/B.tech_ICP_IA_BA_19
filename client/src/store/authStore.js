import { create } from 'zustand';
import { authApi } from '../services/auth.api';
import {
  clearAuthToken,
  getAuthToken,
  registerUnauthorizedHandler,
  setAuthToken,
} from '../services/api';
import { connectSocket, disconnectSocket, reconnectSocketWithAuth } from '../socket/socket';

function normalizeUser(raw) {
  if (!raw) return null;
  const userObj = raw.user || raw;
  return {
    id: userObj.id || userObj._id,
    username: userObj.username,
    email: userObj.email,
    role: userObj.role || 'user',
    avatar: userObj.avatar || userObj.avatarUrl || null,
    banned: Boolean(userObj.banned || userObj.isBanned),
    createdAt: userObj.createdAt,
    ratings: {
      bullet: userObj.ratings?.bullet ?? userObj.bulletRating ?? 1200,
      blitz: userObj.ratings?.blitz ?? userObj.blitzRating ?? 1200,
      rapid: userObj.ratings?.rapid ?? userObj.rapidRating ?? 1200,
    },
    stats: userObj.stats || null,
  };
}

export const useAuthStore = create((set, get) => ({
  user: null,
  isAuthenticated: false,
  isInitialized: false,
  isLoading: false,
  error: null,

  setUser: (rawUser) => {
    const user = normalizeUser(rawUser);
    set({
      user,
      isAuthenticated: Boolean(user),
      isInitialized: true,
      error: null,
    });
  },

  clearAuth: () => {
    clearAuthToken();
    disconnectSocket();
    set({
      user: null,
      isAuthenticated: false,
      isInitialized: true,
      error: null,
    });
  },

  fetchMe: async () => {
    set({ isLoading: true, error: null });
    try {
      const data = await authApi.getMe();
      const user = normalizeUser(data);
      set({
        user,
        isAuthenticated: Boolean(user),
        isInitialized: true,
        isLoading: false,
      });
      if (user) {
        connectSocket();
      }
      return user;
    } catch {
      clearAuthToken();
      set({
        user: null,
        isAuthenticated: false,
        isInitialized: true,
        isLoading: false,
      });
      return null;
    }
  },

  login: async (credentials) => {
    set({ isLoading: true, error: null });
    try {
      const data = await authApi.login(credentials);
      const token = data?.token || data?.accessToken;
      if (token) {
        setAuthToken(token);
      }

      // Fetch authoritative profile from /auth/me after login as required
      let user = normalizeUser(data?.user ? data.user : data);
      try {
        const meData = await authApi.getMe();
        user = normalizeUser(meData);
      } catch {
        // Use login response user if /auth/me isn't separately populated
      }

      set({
        user,
        isAuthenticated: Boolean(user),
        isInitialized: true,
        isLoading: false,
        error: null,
      });

      reconnectSocketWithAuth();
      return user;
    } catch (err) {
      set({
        isLoading: false,
        error: err.message || 'Login failed',
      });
      throw err;
    }
  },

  register: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const data = await authApi.register(payload);
      const token = data?.token || data?.accessToken;
      if (token) {
        setAuthToken(token);
      }

      let user = normalizeUser(data?.user ? data.user : data);
      if (token || user) {
        try {
          const meData = await authApi.getMe();
          user = normalizeUser(meData);
        } catch {
          // Keep user from register response if /auth/me fails
        }
      }

      set({
        user,
        isAuthenticated: Boolean(user),
        isInitialized: true,
        isLoading: false,
        error: null,
      });

      if (user) {
        reconnectSocketWithAuth();
      }
      return user;
    } catch (err) {
      set({
        isLoading: false,
        error: err.message || 'Registration failed',
      });
      throw err;
    }
  },

  logout: async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless of backend logout status
    } finally {
      get().clearAuth();
    }
  },

  updateRatings: (ratings) => {
    const current = get().user;
    if (!current || !ratings) return;
    set({
      user: {
        ...current,
        ratings: {
          ...current.ratings,
          ...ratings,
        },
      },
    });
  },
}));

// Register 401 handler once to expire session cleanly
registerUnauthorizedHandler(() => {
  const { isAuthenticated, clearAuth } = useAuthStore.getState();
  if (isAuthenticated || getAuthToken()) {
    clearAuth();
  }
});
