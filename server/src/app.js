import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';

/**
 * Create and configure the Express HTTP application.
 * Member 2's REST routes (`/api/v1/*`) can be mounted via `apiRouter` or directly
 * onto the returned app without modifying Socket.io initialization.
 */
export function createApp({ apiRouter = null, clientUrl = env.clientUrl } = {}) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: clientUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  });

  if (apiRouter) {
    app.use('/api/v1', apiRouter);
  }

  // Central Express error middleware (PS-02 Section 10 error shape).
  app.use((err, _req, res, _next) => {
    const statusCode = err?.statusCode || 500;
    const code = err?.code || (statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
    const message =
      statusCode >= 500
        ? 'An unexpected internal server error occurred.'
        : err?.message || 'Request failed.';

    res.status(statusCode).json({
      success: false,
      error: {
        code,
        message,
      },
    });
  });

  return app;
}
