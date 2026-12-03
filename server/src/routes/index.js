import express from 'express';
import { createAdminRouter } from './admin.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createChallengesRouter } from './challenges.routes.js';
import { createCoachRouter } from './coach.routes.js';
import { createGamesRouter } from './games.routes.js';
import { createReportsRouter } from './reports.routes.js';
import { createLeaderboardRouter, createUsersRouter } from './users.routes.js';

/**
 * Mount all /api/v1 REST routers (PS-02 Section 10).
 */
export function createApiRouter(options = {}) {
  const router = express.Router();

  router.use('/auth', createAuthRouter(options));
  router.use('/games', createGamesRouter(options));
  router.use('/challenges', createChallengesRouter(options));
  router.use('/coach', createCoachRouter(options));
  router.use('/users', createUsersRouter(options));
  router.use('/leaderboard', createLeaderboardRouter(options));
  router.use('/reports', createReportsRouter(options));
  router.use('/admin', createAdminRouter(options));

  return router;
}
