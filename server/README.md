# Online Chess Arena — Real-Time Backend Server (Member 1)

Server-authoritative multiplayer chess engine built with Node.js, Express, Socket.io, Mongoose, and `chess.js`.

## Setup

1. Install dependencies:
   ```bash
   cd server
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Fill in `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`.
3. Run development server:
   ```bash
   npm run dev
   ```
4. Run automated test suite:
   ```bash
   npm test
   ```

## Folder Layout

```
server/
├── .env.example
├── SOCKET_DOCS.md
├── package.json
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   ├── db.js
│   │   └── env.js
│   ├── middleware/
│   │   └── socketRateLimiter.js
│   ├── models/
│   │   ├── Chat.js
│   │   ├── Game.js
│   │   ├── RatingHistory.js
│   │   ├── User.js
│   │   └── index.js
│   ├── realtime/
│   │   ├── chat.handlers.js
│   │   ├── game.handlers.js
│   │   ├── index.js
│   │   ├── queue.handlers.js
│   │   ├── roomManager.js
│   │   ├── socketAuth.js
│   │   └── spectator.handlers.js
│   ├── services/
│   │   ├── clock.service.js
│   │   ├── game.service.js
│   │   ├── gameLock.service.js
│   │   ├── gameState.service.js
│   │   ├── matchmaking.service.js
│   │   ├── rating.service.js
│   │   └── timeoutTicker.service.js
│   └── utils/
│       ├── chessHelpers.js
│       └── socketErrors.js
└── tests/
    ├── auth.test.js
    ├── clock.test.js
    ├── concurrency.test.js
    ├── gameEngine.test.js
    ├── realtime.integration.test.js
    └── helpers/
        └── inMemoryStore.js
```
