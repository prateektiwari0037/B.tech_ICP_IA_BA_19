# Online Chess Arena (AI-Based)

A full-stack real-time multiplayer chess platform with **Stockfish 19 Lite WASM** analysis, **Groq-powered AI Chess Coach & Academy**, server-authoritative clocks, live game spectating, friend challenges, local pass-and-play, in-game chat, and a role-protected Admin Dashboard.

---

## Key Features

- **Real-Time Multiplayer & Matchmaking**: Quick matchmaking across Bullet (`1+0`), Blitz (`3+2`, `5+0`), and Rapid (`10+0`) time controls (Rated & Casual) via Socket.io, with server-authoritative clocks, draw offers, resignations, abort windows, disconnect recovery, and Elo rating updates.
- **Play vs Stockfish AI (`/ai`)**: Practice against **Stockfish 19 Lite WASM** running in a dedicated browser Web Worker across 8 difficulty levels (Skill Level 1–20), persisted in MongoDB for post-game review.
- **2 Players Local Pass & Play (`/local`)**: Play over-the-board with a friend on one device with optional time controls and zero AI or engine interference.
- **Challenge a Friend (`/challenge` & `/challenge/:code`)**: Create shareable invite links with custom time control, colour preference (`White`, `Black`, `Random`), and Rated/Casual mode, with automatic redirect on acceptance and duplicate/self-challenge/expiry guards.
- **Live Game Spectating (`/watch/:id`)**: Watch active multiplayer games in real time with synced board, move list, clocks, spectator count, and backend-enforced read-only permissions.
- **In-Game Chat**: Real-time Socket.io room chat persisted in MongoDB with XSS sanitization, profanity filtering, length/rate limits, mute toggle, and disable-chat controls.
- **Game Review & Cached Stockfish Analysis (`/review/:gameId`)**: Computes position evaluations, centipawn loss, move classifications (`best`, `excellent`, `good`, `inaccuracy`, `mistake`, `blunder`), player accuracy percentages, interactive eval graph, and board arrows—cached in MongoDB (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`) with deduplicated background jobs and retry support.
- **AI Chess Coach (`/review/:gameId` & `/learn`)**:
  - **Post-game Coach (`POST /api/v1/coach/explain`)**: Uses Groq (`openai/gpt-oss-20b` with fallback models and optional Gemini support) strictly grounded in Stockfish facts and `chess.js`-validated Principal Variations, cached in MongoDB with engine fallback when unavailable.
  - **AI Chess Academy (`/learn`, `POST /api/v1/coach/teach`)**: Interactive guided lessons + open multi-turn AI chess Q&A available to any user (guest or signed in), displaying verified legal move suggestions as board arrows.
- **Admin Dashboard (`/admin`)**: Live platform metrics, user search/filtering/pagination, ban/unban and fair-play flagging, report resolution, game inspection, transactional game voiding with Elo rating rollback, and audit logs.
- **Theme Toggle**: Persistent Dark / Light theme switch in the top navigation bar.

---

## Tech Stack

- **Frontend (`client/`)**: React 19, Vite, Tailwind CSS v4, React Router, Zustand, Axios, Socket.io Client, `react-chessboard`, `chess.js`, Recharts, Lucide Icons, Howler, Stockfish 19 Lite WASM Web Worker.
- **Backend (`server/`)**: Node.js (ES Modules), Express, Socket.io, MongoDB / Mongoose, JWT (`bcryptjs` + httpOnly cookie & Bearer auth), Zod validation, Helmet, CORS, `express-rate-limit`, `chess.js`, `stockfish` (`^19.0.1`), Groq Chat Completions API.
- **Testing**: Vitest (`server` & `client`), Testing Library, `mongodb-memory-server`.

---

## Project Structure

```text
├── client/
│   ├── public/
│   │   ├── stockfish/          # Stockfish 19 Lite WASM JS + .wasm binary
│   │   └── workers/            # stockfish.worker.js Web Worker bridge
│   └── src/
│       ├── components/         # Board, game controls, chat, lobby, review UI, layout
│       ├── data/               # Interactive chess academy lessons
│       ├── engine/             # UCI parser, game analyzer, eval math, runner
│       ├── pages/              # Home, Game, PlayAI, LocalGame, Learn, Challenge, Watch, Review, Admin, etc.
│       ├── services/           # Axios API clients & Stockfish adapter
│       ├── socket/             # Socket.io client & event constants
│       ├── store/              # Zustand stores (auth, game, matchmaking, analysis, ui)
│       └── test/               # Vitest + React Testing Library suites
└── server/
    ├── src/
    │   ├── config/             # Environment config (env.js) & DB connection
    │   ├── middleware/         # JWT auth, ADMIN RBAC, socket rate limiter
    │   ├── models/             # User, Game, Analysis, Challenge, Chat, Report, RatingHistory, AuditLog
    │   ├── realtime/           # Socket.io handlers (matchmaking, game, spectate, chat, clock ticker)
    │   ├── routes/             # REST endpoints (/api/v1/auth, games, challenges, coach, users, reports, admin)
    │   └── services/           # Stockfish process wrapper, analysis caching, Groq AI coach, ratings, clock
    └── tests/                  # Vitest integration & unit tests (using mongodb-memory-server)
```

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20`
- **MongoDB** (local instance or MongoDB Atlas URI)
- Optional **Groq API Key** (`gsk_...`) for LLM-powered AI Coach explanations and `/learn` tutoring (falls back to grounded engine/rule explanations when omitted)

### 1. Configure Environment Variables

**Backend (`server/.env`)** — copy `server/.env.example` to `server/.env`:

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/chess-arena
JWT_SECRET=change_me_to_a_strong_secret
CLIENT_URL=http://localhost:5173

# Optional Groq LLM configuration for AI Coach & Academy (never expose to client)
AI_PROVIDER=groq
AI_API_KEY=
AI_MODEL=openai/gpt-oss-20b

ANALYSIS_DEPTH=10
CHALLENGE_TTL_MS=86400000
ELO_K=32
ABORT_WINDOW_MS=20000
CLOCK_TICK_MS=250
CLOCK_START_MODE=AFTER_WHITE_FIRST_MOVE
```

**Frontend (`client/.env`)** (if overriding defaults):

```env
VITE_API_URL=http://localhost:5000/api/v1
VITE_SOCKET_URL=http://localhost:5000
VITE_STOCKFISH_WORKER_PATH=/workers/stockfish.worker.js
```

### 2. Install Dependencies

```bash
# Install backend dependencies
cd server
npm install

# Install frontend dependencies
cd ../client
npm install
```

### 3. Run in Development

Start MongoDB, then run both servers in separate terminals:

```bash
# Terminal 1: Backend (http://localhost:5000)
cd server
npm run dev

# Terminal 2: Frontend (http://localhost:5173)
cd client
npm run dev
```

---

## Testing & Production Build

```bash
# Run backend tests (Vitest + mongodb-memory-server)
cd server
npm test

# Run frontend tests (Vitest + Testing Library)
cd client
npm test

# Build frontend production bundle
cd client
npm run build
```

---

## Main REST Endpoints (`/api/v1`)

| Area | Endpoints |
| :--- | :--- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Games & AI** | `GET /games/live`, `GET /games/:id`, `GET /games/:id/pgn`, `POST /games/ai`, `POST /games/ai/:id/moves`, `POST /games/ai/:id/finish` |
| **Stockfish Analysis** | `GET /games/:id/analysis`, `POST /games/:id/analysis` |
| **AI Coach & Tutor** | `POST /coach/explain` (auth), `POST /coach/teach` (public, rate-limited) |
| **Challenges** | `POST /challenges`, `GET /challenges/:code`, `POST /challenges/:code/accept`, `POST /challenges/:code/cancel` |
| **Users & Leaderboard** | `GET /users/:username`, `GET /users/:username/games`, `GET /leaderboard` |
| **Reports & Admin** | `POST /reports`, `/admin/overview`, `/admin/users`, `/admin/reports`, `/admin/games/:id/void`, `/admin/audit-logs` |
