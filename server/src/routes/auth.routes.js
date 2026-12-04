import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  AUTH_COOKIE_NAME,
  authRateLimiter,
  createRequireAuth,
} from '../middleware/auth.middleware.js';
import { User } from '../models/User.js';
import { HttpError, asyncHandler, parseWithZod, sendSuccess } from '../utils/httpErrors.js';
import { serializeUser } from '../utils/serializers.js';

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(24, 'Username must be at most 24 characters.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, _ and -.'),
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Password is required.'),
});

function getAuthCookieOptions() {
  const isProduction = env.nodeEnv === 'production';
  return {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/',
  };
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getAuthCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function signAccessToken(user, jwtSecret) {
  return jwt.sign(
    {
      userId: String(user._id),
      role: user.role || 'PLAYER',
    },
    jwtSecret || env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function createAuthRouter({
  UserModel = User,
  jwtSecret = env.jwtSecret,
  enableRateLimit = true,
} = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth({ jwtSecret, UserModel });

  if (enableRateLimit) {
    router.use(authRateLimiter);
  }

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const { username, email, password } = parseWithZod(registerSchema, req.body);

      const existingEmail = await UserModel.findOne({ email }).lean();
      if (existingEmail) {
        throw new HttpError(409, 'CONFLICT', 'Email is already registered.');
      }

      const existingUsername = await UserModel.findOne({ username }).lean();
      if (existingUsername) {
        throw new HttpError(409, 'CONFLICT', 'Username is already taken.');
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await UserModel.create({
        username,
        email,
        passwordHash,
        role: 'PLAYER',
      });

      const token = signAccessToken(user, jwtSecret);
      setAuthCookie(res, token);

      return sendSuccess(
        res,
        {
          token,
          user: serializeUser(user, { includeEmail: true }),
        },
        201,
        'Account created successfully.'
      );
    })
  );

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const { email, password } = parseWithZod(loginSchema, req.body);

      const user = await UserModel.findOne({ email }).select('+passwordHash').lean();
      if (!user || !user.passwordHash) {
        throw new HttpError(401, 'UNAUTHORIZED', 'Invalid email or password.');
      }

      const passwordOk = await bcrypt.compare(password, user.passwordHash);
      if (!passwordOk) {
        throw new HttpError(401, 'UNAUTHORIZED', 'Invalid email or password.');
      }

      if (user.isBanned) {
        throw new HttpError(403, 'FORBIDDEN', 'Your account has been banned.');
      }

      const token = signAccessToken(user, jwtSecret);
      setAuthCookie(res, token);

      return sendSuccess(
        res,
        {
          token,
          user: serializeUser(user, { includeEmail: true }),
        },
        200,
        'Signed in successfully.'
      );
    })
  );

  router.post('/logout', (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions());
    return sendSuccess(res, { loggedOut: true }, 200, 'Logged out.');
  });

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      return sendSuccess(res, {
        user: serializeUser(req.user, { includeEmail: true }),
      });
    })
  );

  return router;
}
