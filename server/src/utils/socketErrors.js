/**
 * Standardised Socket.io and Game Engine error codes (Member 1 contract).
 */
export const ERROR_CODES = Object.freeze({
  UNAUTHORIZED: 'UNAUTHORIZED',
  GAME_NOT_FOUND: 'GAME_NOT_FOUND',
  NOT_A_PLAYER: 'NOT_A_PLAYER',
  FORBIDDEN: 'FORBIDDEN',
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  ILLEGAL_MOVE: 'ILLEGAL_MOVE',
  PROMOTION_REQUIRED: 'PROMOTION_REQUIRED',
  STALE_MOVE: 'STALE_MOVE',
  GAME_OVER: 'GAME_OVER',
  TIMEOUT: 'TIMEOUT',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

/**
 * Domain error thrown inside services and caught by socket handlers
 * to emit sanitized `game:error` payloads without leaking internals.
 */
export class GameError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = 'GameError';
    this.code = code;
    this.details = details;
  }

  toClientPayload() {
    const payload = {
      code: this.code,
      message: this.message,
    };
    if (this.details && typeof this.details === 'object') {
      payload.details = this.details;
    }
    return payload;
  }
}

/**
 * Emit a safe `game:error` event to a single requesting socket.
 * Never exposes stack traces, secrets, or internal server errors.
 */
export function emitSocketError(socket, error) {
  if (!socket || typeof socket.emit !== 'function') return;

  if (error instanceof GameError) {
    socket.emit('game:error', error.toClientPayload());
    return;
  }

  socket.emit('game:error', {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: 'An unexpected error occurred while processing your request.',
  });
}
