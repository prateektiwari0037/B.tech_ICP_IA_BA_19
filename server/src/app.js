import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { createApiRouter } from './routes/index.js';

/**
 * Create and configure the Express HTTP application.
 * Mounts Member 2's `/api/v1` REST API by default while allowing custom
 * `apiRouter` or `apiOptions` injection for testing.
 */
export function resolveCorsOrigin(clientUrl) {
  if (typeof clientUrl !== 'string') {
    return clientUrl;
  }

  const trimmed = clientUrl.trim();
  if (!trimmed || trimmed === '*') {
    return '*';
  }

  const origins = trimmed
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (origins.length === 0) {
    return '*';
  }

  return origins.length === 1 ? origins[0] : origins;
}

export function createApp({
  apiRouter = null,
  apiOptions = {},
  mountApi = true,
  clientUrl = env.clientUrl,
} = {}) {
  const app = express();
  const corsOrigin = resolveCorsOrigin(clientUrl);

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: corsOrigin,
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
  } else if (mountApi) {
    app.use('/api/v1', createApiRouter({ clientUrl, ...apiOptions }));
  }

  app.use('/api/v1', (_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  // Central Express error middleware (PS-02 Section 10 error shape).
  app.use((err, _req, res, _next) => {
    const statusCode = err?.statusCode || 500;
    const code = err?.code || (statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
    const message =
      statusCode >= 500
        ? 'An unexpected internal server error occurred.'
        : err?.message || 'Request failed.';

    const errorBody = {
      code,
      message,
    };
    if (err?.details && statusCode < 500) {
      errorBody.details = err.details;
    }

    res.status(statusCode).json({
      success: false,
      error: errorBody,
    });
  });

  return app;
}
