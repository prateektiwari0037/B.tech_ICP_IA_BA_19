import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { assertRequiredEnv, env } from './config/env.js';
import { initSocketServer } from './realtime/index.js';

export async function startServer() {
  assertRequiredEnv();
  await connectDatabase(env.mongoUri);

  let realtime = null;
  const app = createApp({
    apiOptions: {
      getOnlineCount: () => (realtime ? realtime.getOnlineCount() : 0),
      getViewerCount: (gameId) =>
        realtime ? realtime.roomManager.getViewerCount(gameId) : 0,
      getIo: () => (realtime ? realtime.io : null),
    },
  });
  const httpServer = http.createServer(app);
  realtime = initSocketServer(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(env.port, resolve);
  });

  console.log(`[ChessArena] Server listening on port ${env.port}`);

  const shutdown = async () => {
    await realtime.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await disconnectDatabase();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return { app, httpServer, realtime };
}

// Start server when executed directly via `node src/server.js`
const currentFilePath = path.resolve(fileURLToPath(import.meta.url));
const entryFilePath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectRun =
  Boolean(entryFilePath) &&
  (process.platform === 'win32'
    ? currentFilePath.toLowerCase() === entryFilePath.toLowerCase()
    : currentFilePath === entryFilePath);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('[ChessArena] Failed to start server:', err);
    process.exit(1);
  });
}
