import axios from 'axios';

const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

function normalizeBaseUrl(url) {
  const trimmed = url.replace(/\/+$/, '');
  return trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
}

export const API_BASE_URL = normalizeBaseUrl(RAW_API_URL);

const TOKEN_STORAGE_KEY = 'chess_arena_token';

let inMemoryToken = null;
let onUnauthorizedCallback = null;

export function setAuthToken(token) {
  inMemoryToken = token || null;
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export function getAuthToken() {
  if (inMemoryToken) return inMemoryToken;
  try {
    const stored = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) {
      inMemoryToken = stored;
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function clearAuthToken() {
  setAuthToken(null);
}

export function registerUnauthorizedHandler(cb) {
  onUnauthorizedCallback = cb;
}

export class ApiError extends Error {
  constructor({ code = 'UNKNOWN_ERROR', message = 'Request failed', status = 0, details = null }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = getAuthToken();
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    const payload = response.data;
    if (payload && typeof payload === 'object' && 'success' in payload) {
      if (payload.success === false) {
        throw new ApiError({
          code: payload.error?.code || 'API_ERROR',
          message: payload.error?.message || payload.message || 'Request failed',
          status: response.status,
          details: payload.error?.details || null,
        });
      }
      return payload.data !== undefined ? payload.data : payload;
    }
    return payload;
  },
  (error) => {
    if (!error.response) {
      return Promise.reject(
        new ApiError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach server. Please check your connection.',
          status: 0,
        })
      );
    }

    const { status, data } = error.response;
    const code = data?.error?.code || (status === 401 ? 'UNAUTHORIZED' : 'HTTP_ERROR');
    const message =
      data?.error?.message ||
      data?.message ||
      (status === 401
        ? 'Your session has expired. Please sign in again.'
        : status === 403
          ? 'You do not have permission to perform this action.'
          : status === 404
            ? 'Requested resource was not found.'
            : 'An unexpected server error occurred.');

    if (status === 401 && typeof onUnauthorizedCallback === 'function') {
      const requestUrl = error.config?.url || '';
      const isAuthCheck = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');
      if (!isAuthCheck) {
        onUnauthorizedCallback();
      }
    }

    return Promise.reject(
      new ApiError({
        code,
        message,
        status,
        details: data?.error?.details || null,
      })
    );
  }
);

export default api;
