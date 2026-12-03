import { ERROR_CODES, GameError } from '../utils/socketErrors.js';

export const DEFAULT_RATE_LIMITS = Object.freeze({
  'game:move': { maxEvents: 10, windowMs: 1000 },
  'chat:message': { maxEvents: 2, windowMs: 1000 },
  'game:join': { maxEvents: 10, windowMs: 1000 },
  'game:resign': { maxEvents: 5, windowMs: 1000 },
  'game:draw-offer': { maxEvents: 5, windowMs: 1000 },
  'game:draw-accept': { maxEvents: 5, windowMs: 1000 },
  'game:abort': { maxEvents: 5, windowMs: 1000 },
  'queue:join': { maxEvents: 5, windowMs: 1000 },
  'queue:leave': { maxEvents: 5, windowMs: 1000 },
  'spectate:join': { maxEvents: 10, windowMs: 1000 },
  'spectate:leave': { maxEvents: 10, windowMs: 1000 },
});

/**
 * Per-connection sliding-window rate limiter for Socket.io events.
 * Stores timestamps on `socket.data._rateLimits` so state is automatically
 * cleaned up when the socket disconnects.
 */
export function createSocketRateLimiter(limits = DEFAULT_RATE_LIMITS) {
  function checkRateLimit(socket, eventName, nowMs = Date.now()) {
    const rule = limits[eventName];
    if (!rule) {
      return { allowed: true };
    }

    if (!socket.data) socket.data = {};
    if (!socket.data._rateLimits) {
      socket.data._rateLimits = new Map();
    }

    const bucket = socket.data._rateLimits.get(eventName) || [];
    const cutoff = nowMs - rule.windowMs;
    const recent = bucket.filter((ts) => ts > cutoff);

    if (recent.length >= rule.maxEvents) {
      socket.data._rateLimits.set(eventName, recent);
      const oldestInWindow = recent[0];
      return {
        allowed: false,
        retryAfterMs: Math.max(1, oldestInWindow + rule.windowMs - nowMs),
      };
    }

    recent.push(nowMs);
    socket.data._rateLimits.set(eventName, recent);
    return { allowed: true };
  }

  function enforceRateLimit(socket, eventName, nowMs = Date.now()) {
    const result = checkRateLimit(socket, eventName, nowMs);
    if (!result.allowed) {
      throw new GameError(
        ERROR_CODES.RATE_LIMITED,
        `Too many "${eventName}" events. Please slow down.`,
        { retryAfterMs: result.retryAfterMs }
      );
    }
  }

  return {
    checkRateLimit,
    enforceRateLimit,
  };
}

export const defaultSocketRateLimiter = createSocketRateLimiter();
