# Socket.io & Real-Time Engine Documentation (Member 1)

## 1. Move Number (`moveNo`) Convention

- `moveNo` is a **1-based ply counter**:
  - `moveNo = 1`: White's 1st move (when `game.moves.length === 0`)
  - `moveNo = 2`: Black's 1st move (when `game.moves.length === 1`)
  - In general: `expectedMoveNo = game.moves.length + 1`
- In `game:state`, `moveNo` is the completed ply count (`game.moves.length`) and `nextMoveNo` is `game.moves.length + 1`.
- In `game:moved`, `moveNo` is the 1-based ply number of the move just accepted.

## 2. Clock Start Behavior & Timeout Rules

- Isolated in [clock.service.js](file:///d:/Chess%20arena/server/src/services/clock.service.js) via `CLOCK_START_MODE`:
  - `AFTER_WHITE_FIRST_MOVE` (default per PS-02): When both players join (`WAITING -> ACTIVE`), `clocks.lastMoveAt` stays `null` and `abortDeadlineAt` is set to `now + ABORT_WINDOW_MS` (20s). After White plays ply 1, `clocks.lastMoveAt` is initialized to server `now` and Black's clock begins ticking.
  - `ON_GAME_ACTIVE`: `clocks.lastMoveAt` is initialized immediately when transitioning to `ACTIVE`.
- On every move, the server checks `remainingTime - elapsed <= 0` **before** applying `incMs`. Expired players receive `TIMEOUT` without increment.
- Insufficient material vs timeout: If the player with time remaining has insufficient mating material (`K`, `K+B`, `K+N`), timeout ends in `½-½` (`DRAW`).
- Central ticker ([timeoutTicker.service.js](file:///d:/Chess%20arena/server/src/services/timeoutTicker.service.js)) scans `ACTIVE` games every `CLOCK_TICK_MS` (250ms) and processes timeouts/auto-aborts even when clients close their browser.

## 3. Per-Game Concurrency & Horizontal Scaling Note

- [gameLock.service.js](file:///d:/Chess%20arena/server/src/services/gameLock.service.js) serializes operations per `gameId` using an in-memory promise chain, backed by atomic conditional MongoDB updates (`status: 'ACTIVE'` and ply-count existence checks).
- **Single-instance limitation**: In-memory locks apply per Node.js process. When scaling to multiple backend instances, pair the Socket.io Redis adapter with a distributed lock (e.g. Redis Redlock) in `withGameLock()`.

## 4. Socket.io Authentication

- Middleware: [socketAuth.js](file:///d:/Chess%20arena/server/src/realtime/socketAuth.js)
- Reads JWT from (in priority order):
  1. `socket.handshake.auth.token`
  2. `Authorization: Bearer <token>` header
  3. `accessToken` / `token` / `jwt` cookie
- Rejects missing/invalid/expired tokens with `UNAUTHORIZED` and banned accounts with `FORBIDDEN`.
- Attaches `socket.data = { userId, username, role, ratings, isBanned }`. Event payloads never override `socket.data.userId`.

## 5. Socket.io Events

### Client → Server

| Event | Payload | Rate Limit | Notes |
|---|---|---|---|
| `queue:join` | `{ timeControl: "1+0" \| "3+2" \| "5+0" \| "10+0", rated?: boolean }` | 5/s | Delegates to Member 2 matchmaking service; rejects & disconnects banned users |
| `queue:leave` | `{}` | 5/s | Removes user from matchmaking queue |
| `game:join` | `{ gameId: string }` | 10/s | Players only; transitions `WAITING -> ACTIVE` once both join; restores full state |
| `game:move` | `{ gameId: string, uci: string, moveNo: number, promotion?: "q"\|"r"\|"b"\|"n" }` | 10/s | Validated via central `applyMove()` + `chess.js` |
| `game:resign` | `{ gameId: string }` | 5/s | Ends game (`RESIGN`) and triggers rating update |
| `game:draw-offer` | `{ gameId: string }` | 5/s | Relays offer to opponent |
| `game:draw-accept` | `{ gameId: string }` | 5/s | Accepts pending opponent draw offer (`AGREEMENT`) |
| `game:abort` | `{ gameId: string }` | 5/s | Allowed only while `moves.length < 2` (unrated) |
| `game:claim-disconnect-win` | `{ gameId: string }` | 5/s | Allowed if opponent disconnected ≥ `DISCONNECT_CLAIM_MS` (60s) |
| `spectate:join` | `{ gameId: string }` | 10/s | Read-only room join; updates viewer count |
| `spectate:leave` | `{ gameId: string }` | 10/s | Leaves room; updates viewer count |
| `chat:message` | `{ gameId: string, text: string }` | 2/s | Players only; HTML-escaped & profanity-filtered |

### Server → Client

| Event | Payload |
|---|---|
| `queue:joined` | `{ timeControl, rated, alreadyQueued }` |
| `queue:left` | `{ removed }` |
| `match:found` | `{ gameId, colour: "w" \| "b", timeControl, rated, opponent: { username, rating } }` |
| `game:state` | `{ gameId, status, mode, rated, aiLevel, fen, turn, moves, clocks: { w, b }, players, timeControl, result, endReason, ratingBefore, ratingDelta, drawOffer, chat, chatDisabled, moveNo, nextMoveNo, viewerCount, serverTs }` |
| `game:moved` | `{ gameId, san, uci, fen, clocks: { w, b }, turn, moveNo, by, serverTs }` |
| `game:draw-offer` | `{ gameId, by: "w" \| "b", at }` |
| `game:over` | `{ gameId, result, endReason, status, ratingDelta, clocks: { w, b }, serverTs }` |
| `game:error` | `{ code, message, details? }` |
| `opponent:status` | `{ gameId, connected: boolean, since: string \| null, userId }` |
| `spectator:count` | `{ gameId, viewerCount }` |
| `chat:message` | `{ gameId, id, userId, username, text, at }` |

## 6. Error Codes (`game:error`)

`UNAUTHORIZED`, `GAME_NOT_FOUND`, `NOT_A_PLAYER`, `FORBIDDEN`, `NOT_YOUR_TURN`, `ILLEGAL_MOVE`, `PROMOTION_REQUIRED`, `STALE_MOVE`, `GAME_OVER`, `TIMEOUT`, `INVALID_PAYLOAD`, `RATE_LIMITED`, `INTERNAL_ERROR`.

## 7. Team Integration Contracts

- **Member 2 (Models, Auth, REST, Matchmaking, Elo)**:
  - Shared schemas: [User.js](file:///d:/Chess%20arena/server/src/models/User.js), [Game.js](file:///d:/Chess%20arena/server/src/models/Game.js), [Chat.js](file:///d:/Chess%20arena/server/src/models/Chat.js), [RatingHistory.js](file:///d:/Chess%20arena/server/src/models/RatingHistory.js).
  - Mount REST router onto `createApp({ apiRouter })` in [app.js](file:///d:/Chess%20arena/server/src/app.js).
  - Rating & matchmaking contracts: [rating.service.js](file:///d:/Chess%20arena/server/src/services/rating.service.js) (`finalizeGameWithRatings`) and [matchmaking.service.js](file:///d:/Chess%20arena/server/src/services/matchmaking.service.js) (`joinQueue`, `leaveQueue`, `sweepMatches`).
- **Member 3 (React Frontend)**:
  - Connect Socket.io with `{ auth: { token: accessToken } }` to the server origin.
  - Render clocks locally from `clocks.w` / `clocks.b` using `serverTs` delta (`timeLeft - (Date.now() - Date.parse(serverTs))`).
  - Use `nextMoveNo` / `moves.length + 1` when emitting `game:move`.
- **Member 4 (AI Gameplay)**:
  - In `POST /api/v1/games/ai/:id/moves`, call `applyMove(gameId, userId, uci, moveNo, promotion)` for the human move and `applyMove(gameId, null, aiUci, nextMoveNo, aiPromo, { isAiMove: true })` for the AI move so all validation, FEN, clocks, and end-detection remain single-sourced.
