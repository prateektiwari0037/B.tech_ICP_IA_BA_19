import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

/**
 * Parse a specific cookie value from a raw Cookie header string.
 */
function extractCookie(cookieHeader, names) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (names.includes(key)) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * Extract JWT from Socket.io handshake:
 * 1. `socket.handshake.auth.token` (standard Socket.io client auth)
 * 2. `Authorization: Bearer <token>` header
 * 3. `accessToken` / `token` cookie (if Member 2 uses httpOnly cookies)
 */
export function extractSocketToken(socket) {
  const authToken = socket?.handshake?.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }

  const authHeader = socket?.handshake?.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  const cookieToken = extractCookie(socket?.handshake?.headers?.cookie, [
    'accessToken',
    'token',
    'jwt',
  ]);
  if (cookieToken) {
    return cookieToken;
  }

  return null;
}

function createAuthError(message, code, detailsMessage) {
  const err = new Error(message);
  err.data = {
    code,
    message: detailsMessage,
  };
  return err;
}

/**
 * Create Socket.io authentication middleware (`io.use(...)`).
 * Accepts optional overrides for JWT verification or User lookup so Member 2's
 * auth service or unit tests can inject custom implementations without duplicating logic.
 */
export function createSocketAuthMiddleware({
  jwtSecret = env.jwtSecret,
  verifyToken = (token) => jwt.verify(token, jwtSecret),
  findUserById = (id) =>
    User.findById(id).select('_id username role ratings isBanned flagged').lean(),
} = {}) {
  return async function socketAuthMiddleware(socket, next) {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        if (socket?.handshake?.auth?.mode === 'spectate') {
          socket.data.userId = null;
          socket.data.username = 'Spectator';
          socket.data.role = 'SPECTATOR';
          socket.data.isGuestSpectator = true;
          socket.data.isBanned = false;
          return next();
        }
        return next(
          createAuthError('UNAUTHORIZED', 'UNAUTHORIZED', 'Authentication token is required.')
        );
      }

      const decoded = verifyToken(token);
      const userId = decoded?.userId || decoded?.id || decoded?.sub;
      if (!userId) {
        return next(
          createAuthError('UNAUTHORIZED', 'UNAUTHORIZED', 'Invalid token payload.')
        );
      }

      const user = await findUserById(userId);
      if (!user) {
        return next(
          createAuthError('UNAUTHORIZED', 'UNAUTHORIZED', 'Authenticated user not found.')
        );
      }

      if (user.isBanned) {
        return next(
          createAuthError('FORBIDDEN', 'FORBIDDEN', 'Your account has been banned.')
        );
      }

      socket.data.userId = String(user._id);
      socket.data.username = user.username;
      socket.data.role = user.role || 'PLAYER';
      socket.data.ratings = user.ratings || { bullet: 1200, blitz: 1200, rapid: 1200 };
      socket.data.isBanned = Boolean(user.isBanned);

      return next();
    } catch {
      return next(
        createAuthError('UNAUTHORIZED', 'UNAUTHORIZED', 'Invalid or expired token.')
      );
    }
  };
}
