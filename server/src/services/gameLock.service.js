/**
 * Per-game in-memory asynchronous mutex / queue keyed by gameId.
 *
 * Ensures that concurrent events targeting the same game (e.g. simultaneous moves
 * from White and Black, duplicate moves across two tabs, or a timeout ticker firing
 * while a move arrives) execute strictly sequentially.
 *
 * LIMITATION (documented per PS-02 & architecture spec):
 * This lock is in-memory for a single Node.js backend process. If horizontally scaled
 * across multiple backend instances behind a load balancer, replace this queue with
 * a distributed lock (e.g. Redis Redlock) alongside the existing atomic MongoDB
 * conditional updates.
 */
const activeChains = new Map();

export async function withGameLock(gameId, task) {
  const key = String(gameId);
  const previous = activeChains.get(key) || Promise.resolve();

  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });

  // Chain the next task onto the tail even if the previous task rejected.
  const chained = previous.then(() => current);
  activeChains.set(key, chained);

  try {
    await previous;
    return await task();
  } finally {
    releaseCurrent();
    if (activeChains.get(key) === chained) {
      activeChains.delete(key);
    }
  }
}

export function getActiveLockCount() {
  return activeChains.size;
}
