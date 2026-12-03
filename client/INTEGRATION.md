# Online Chess Arena — Frontend Integration Contract (Member 3)

## Environment Variables (`client/.env`)

```env
VITE_API_URL=http://localhost:5000/api/v1
VITE_SOCKET_URL=http://localhost:5000
VITE_STOCKFISH_WORKER_PATH=/workers/stockfish.worker.js
```

---

## Routes Implemented

| Route | Page | Protection |
| --- | --- | --- |
| `/` | Home / Lobby | Public (Matchmaking & Challenge prompt login) |
| `/login` | Login | Public |
| `/signup` | Signup | Public |
| `/game/:id` | Main Chess Game Room | `ProtectedRoute` |
| `/ai` | Play Against AI | `ProtectedRoute` |
| `/review/:gameId` | Game Review & AI Coach | Public |
| `/watch/:id` | Spectator Mode (Read-only) | Public |
| `/u/:username` | User Profile & PGN Export | Public |
| `/leaderboard` | Bullet / Blitz / Rapid Leaderboard | Public |
| `/admin` | Moderation & Telemetry Dashboard | `AdminRoute` (`role === 'admin'`) |

---

## Member 1 — Socket.io Real-Time Contract (`client/src/socket/`)

**Auth Handshake:** Sends `withCredentials: true` (cookies) and `auth: { token }` (if bearer token is present).

### Outgoing Events
- `queue:join` `{ timeControl: "1+0" | "3+2" | "5+0" | "10+0", rated: boolean }`
- `queue:leave`
- `game:join` `{ gameId }`
- `game:leave` `{ gameId }`
- `game:move` `{ gameId, uci, moveNo }`
- `game:resign` `{ gameId }`
- `game:draw-offer` `{ gameId }`
- `game:draw-accept` `{ gameId }`
- `game:draw-decline` `{ gameId }`
- `game:abort` `{ gameId }`
- `game:rematch` `{ gameId }`
- `game:spectate` `{ gameId }`
- `game:spectate-leave` `{ gameId }`
- `chat:message` `{ gameId, text }`

### Incoming Events
- `match:found` `{ gameId }`
- `game:state` `{ game: { id, fen, turn, moveNo, timeControl, rated, status, players, moves, clocks: { whiteMs, blackMs, running }, result, drawOfferFrom, chatMessages }, serverTime }`
- `game:moved` `{ fen, turn, moveNo, move: { ply, san, uci, from, to }, clocks: { whiteMs, blackMs }, serverTime }`
- `game:error` `{ code, message }`
- `game:over` `{ winner: "white" | "black" | "draw", reason, score, ratingChanges?: { white, black }, newRatings?: { white, black } }`
- `opponent:status` `{ status: "online" | "disconnected" | "reconnecting" }`
- `game:draw-offered` `{ by: "white" | "black" }`
- `game:draw-declined`
- `game:rematch-offered` `{ by }`
- `game:rematch-accepted` `{ newGameId }`
- `spectator:count` `{ count }`
- `lobby:online-count` `{ count }`
- `chat:message` `{ id, senderId, username, text, timestamp }`

---

## Member 2 — REST API Contract (`client/src/services/`)

All responses follow `{ success: true, data, message }` or `{ success: false, error: { code, message } }`.

### Auth (`auth.api.js`)
- `POST /api/v1/auth/register` `{ username, email, password }`
- `POST /api/v1/auth/login` `{ email, password }`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`

### Games & Challenges (`game.api.js`)
- `GET /api/v1/games/:id`
- `GET /api/v1/games/live`
- `GET /api/v1/games/:id/pgn`
- `POST /api/v1/games/ai` `{ difficulty, color, timeControl, rated: false }`
- `POST /api/v1/games/ai/:id/moves` `{ uci, san, fen, moveNo, by }` (optionally returns `{ aiMove }`)
- `POST /api/v1/games/ai/:id/finish` `{ winner, reason, score, rated: false }`
- `POST /api/v1/challenges` `{ timeControl, color, rated }`
- `POST /api/v1/reports` `{ gameId, reportedUserId, reason }`

### Profiles & Leaderboard (`profile.api.js`)
- `GET /api/v1/users/:username`
- `GET /api/v1/users/:username/games`
- `GET /api/v1/leaderboard?category=blitz&page=1&limit=25`

### Admin (`admin.api.js`)
- `GET /api/v1/admin/stats`
- `GET /api/v1/admin/users?search=&limit=30`
- `PATCH /api/v1/admin/users/:userId/ban` `{ banned, reason }`
- `POST /api/v1/admin/games/:gameId/void` `{ reason }`
- `GET /api/v1/admin/reports?status=pending`
- `PATCH /api/v1/admin/reports/:reportId` `{ status, resolutionNote }`

---

## Member 4 — AI, Analysis & Coach Contract

### Stockfish Worker (`client/src/services/stockfishAdapter.js`)
- Worker mounted at `VITE_STOCKFISH_WORKER_PATH` (`/workers/stockfish.worker.js`) or `window.__STOCKFISH_WORKER_FACTORY__`.
- Supports structured JSON worker messages (`{ type: 'init' }`, `{ type: 'bestmove', payload: { fen, skillLevel, depth, movetimeMs } }`) as well as raw UCI strings.

### Analysis & AI Coach (`analysis.api.js`)
- `GET /api/v1/games/:id/analysis` -> `{ status, progress?, accuracy: { white, black }, moves: [{ ply, san, evalCp, mate, classification, bestMoveUci, bestMoveSan }] }`
- `POST /api/v1/games/:id/analysis`
- `POST /api/v1/coach/explain` `{ gameId, ply }` -> `{ whyBad, bestMove, missedThreat, takeaway }`
