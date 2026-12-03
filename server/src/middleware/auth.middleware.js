import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpErrors.js';

export const AUTH_COOKIE_NAME = 'accessToken';

function extractCookie(cookieHeader, names) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (names.includes(key)) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractHttpToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return extractCookie(req.headers?.cookie, [AUTH_COOKIE_NAME, 'token', 'jwt']);
}

export function createRequireAuth({
  jwtSecret = env.jwtSecret,
  UserModel = User,
} = {}) {
  return async function requireAuth(req, _res, next) {
    try {
      const token = extractHttpToken(req);
      if (!token) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required.'));
      }

      let decoded;
      try {
        decoded = jwt.verify(token, jwtSecret || env.jwtSecret);
      } catch {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired token.'));
      }

      const userId = decoded?.userId || decoded?.id || decoded?.sub;
      if (!userId) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Invalid token payload.'));
      }

      const user = await UserModel.findById(userId).lean();
      if (!user) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'User not found.'));
      }

      if (user.isBanned) {
        return next(new HttpError(403, 'FORBIDDEN', 'Your account has been banned.'));
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required.'));
  }
  if (String(req.user.role || '').toUpperCase() !== 'ADMIN') {
    return next(
      new HttpError(403, 'FORBIDDEN', 'Administrator privileges are required.')
    );
  }
  return next();
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    });
  },
});
