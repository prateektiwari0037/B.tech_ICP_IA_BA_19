# Online Chess Arena

A full-stack real-time multiplayer chess platform featuring server-authoritative clocks, **Stockfish 19 Lite WASM** game analysis, an **AI Chess Coach & Academy**, Elo-rated leaderboards, friend challenges, live spectating, local pass-and-play, and a role-protected Admin Dashboard.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Scripts & Verification](#scripts--verification)
- [REST API Overview](#rest-api-overview)
- [Deployment Notes](#deployment-notes)

---

## Features

- **Real-Time Multiplayer & Matchmaking**: Quick pairing across **Bullet (`1+0`)**, **Blitz (`3+2`, `5+0`)**, and **Rapid (`10+0`)** time controls (Rated & Casual) powered by Socket.io with server-authoritative clocks, draw offers, resignations, abort windows, disconnect recovery, and Elo updates.
- **Play vs Stockfish AI (`/ai`)**: Practice against **Stockfish 19 Lite WASM** running in a browser Web Worker across multiple difficulty levels, saved to MongoDB for full post-game review.
- **2 Players Local Pass & Play (`/local`)**: Over-the-board play on a single device with optional time controls and zero engine assistance.
- **Friend Challenges (`/challenge`, `/challenge/:code`)**: Generate shareable invite links with custom time control, colour preference (`White`, `Black`, `Random`), and Rated/Casual rules, with automatic redirect on acceptance and expiry/self-challenge guards.
- **Live Spectating & In-Game Chat (`/watch/:id`)**: Spectate active games in real time with synced boards, move history, live clocks, and persisted Socket.io chat featuring sanitization, profanity filtering, mute toggles, and moderation controls.
- **Game Review & Cached Stockfish Analysis (`/review/:gameId`)**: Server-side Stockfish evaluation calculating centipawn loss, move classifications (`best`, `excellent`, `good`, `inaccuracy`, `mistake`, `blunder`), player accuracy percentages, interactive evaluation charts, and best-move arrows—cached in MongoDB (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`) with deduplication and retry support.
- **AI Chess Coach & Academy (`/review/:gameId`, `/learn`)**:
  - **Post-Game Coach**: Grounded move explanations backed by Stockfish evaluations and `chess.js`-validated Principal Variations, with automatic engine fallback if an external LLM is unavailable.
  - **Interactive Chess Academy**: Guided chess lessons alongside multi-turn chess Q&A with verified legal move arrows directly on the board.
- **Profiles & Leaderboards (`/u/:username`, `/leaderboard`)**: Time-control ratings across Bullet, Blitz, and Rapid, recent match history, rating progression, and ranked leaderboards.
- **Responsive Mobile-First UI**: Adaptive navigation bar, mobile bottom navigation, responsive board sizing, and persistent Dark / Light theme switching.
- **Admin Dashboard (`/admin`)**: Platform statistics, user management (ban/unban, fair-play flags), report resolution, game inspection, transactional game voiding with Elo rollback, and audit logs.

---

## Tech Stack

### Frontend (`client/`)
- **Framework**: React 19, Vite 8, React Router v7
- **Styling & UI**: Tailwind CSS v4, Lucide Icons, custom responsive components
- **State & Networking**: Zustand, Axios, Socket.io Client
- **Chess & Visualizations**: `react-chessboard`, `chess.js`, Recharts, Howler, Stockfish 19 Lite WASM Web Worker

### Backend (`server/`)
- **Runtime & Framework**: Node.js (`>= 20.0.0`, ES Modules), Express 4, Socket.io 4
- **Database & Auth**: MongoDB / Mongoose 8, JWT (`httpOnly` cookies + Bearer token auth), `bcryptjs`, Zod
- **Security & Engine**: Helmet, CORS, `express-rate-limit`, `chess.js`, `stockfish` (`^19.0.1`)

### Testing & Linting
- **Server**: Vitest, `mongodb-memory-server`, `socket.io-client`
- **Client**: Vitest, React Testing Library, `jsdom`, Oxlint

---

## Project Structure

```text
├── client/
│   ├── public/
│   │   ├── _redirects            # SPA rewrite rules for static hosts (Netlify / Render)
│   │   ├── favicon.ico
│   │   ├── stockfish/            # Stockfish 19 Lite WASM JS + .wasm binary
│   │   └── workers/              # Web Worker bridge for client-side Stockfish
│   ├── src/
│   │   ├── components/           # Board, game controls, chat, lobby, review UI, layout, mobile nav
│   │   ├── context/              # Authentication context provider
│   │   ├── data/                 # Guided AI Chess Academy lessons
│   │   ├── engine/               # UCI parser, game analyzer, eval math, worker runner
│   │   ├── pages/                # Home, Game, PlayAI, LocalGame, Learn, Challenge, Watch, Review, Leaderboard, Profile, Admin
│   │   ├── routes/               # Protected & admin route guards
│   │   ├── services/             # Axios API modules & Stockfish adapter
│   │   ├── socket/               # Socket.io client setup & event constants
│   │   ├── store/                # Zustand state stores (auth, game, matchmaking, analysis, ui)
│   │   └── test/                 # Vitest + React Testing Library test suites
│   └── vercel.json               # SPA rewrite rules for Vercel
└── server/
    ├── src/
    │   ├── config/               # Application configuration & MongoDB connection management
    │   ├── middleware/           # Auth middleware, RBAC guards, HTTP & socket rate limiters
    │   ├── models/               # Mongoose schemas (User, Game, Analysis, Challenge, Chat, Report, RatingHistory, AuditLog)
    │   ├── realtime/             # Socket.io handlers (matchmaking, game rooms, spectating, chat, clock ticker)
    │   ├── routes/               # REST API routes under /api/v1
    │   ├── services/             # Game lifecycle, ratings, clocks, Stockfish analysis, AI coach, moderation
    │   └── utils/                # Response helpers, validators, serializers
    └── tests/                    # Vitest unit & integration test suites
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 20.0.0`
- **npm**
- **MongoDB** (local MongoDB instance or MongoDB Atlas cluster)

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/prateektiwari0037/B.tech_ICP_IA_BA_19.git
cd "B.tech_ICP_IA_BA_19"

# 2. Install backend dependencies
cd server
npm install

# 3. Install frontend dependencies
cd ../client
npm install
```

### Running Locally

Start both services in separate terminals after configuring your runtime settings:

```bash
# Terminal 1 — Backend API & Socket.io server
cd server
npm run dev

# Terminal 2 — Frontend Vite dev server
cd client
npm run dev
```

---

## Scripts & Verification

### Backend (`server/`)

| Command | Description |
| :--- | :--- |
| `npm start` | Start the production Express + Socket.io server |
| `npm run dev` | Start the backend in watch mode for development |
| `npm test` | Run all server unit and integration tests via Vitest |
| `npm run test:watch` | Run server tests in interactive watch mode |

### Frontend (`client/`)

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the production bundle into `client/dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run Oxlint across the frontend codebase |
| `npm test` | Run frontend unit and component tests via Vitest |

---

## REST API Overview

All REST routes are mounted under `/api/v1`, with a health check available at `/health`.

| Domain | Endpoints |
| :--- | :--- |
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Games & AI** | `GET /games/live`, `GET /games/:id`, `GET /games/:id/pgn`, `POST /games/ai`, `POST /games/ai/:id/moves`, `POST /games/ai/:id/finish` |
| **Analysis** | `GET /games/:id/analysis`, `POST /games/:id/analysis` |
| **AI Coach** | `POST /coach/explain`, `POST /coach/teach` |
| **Challenges** | `POST /challenges`, `GET /challenges/:code`, `POST /challenges/:code/accept`, `POST /challenges/:code/cancel` |
| **Users & Rankings** | `GET /users/:username`, `GET /users/:username/games`, `GET /leaderboard` |
| **Moderation & Admin** | `POST /reports`, `/admin/stats`, `/admin/users`, `/admin/reports`, `/admin/games/:id`, `/admin/games/:id/void`, `/admin/audit-logs` |

---

## Deployment Notes

- **Backend**: Designed for Node.js (`>= 20.0.0`) hosts behind reverse proxies (`trust proxy` enabled), with cross-origin cookie support, multi-origin CORS normalization for HTTP and WebSockets, and MongoDB Atlas SRV DNS resilience.
- **Frontend**: Builds to static assets via `npm run build` (`client/dist/`), including preconfigured SPA fallback routing for Vercel ([`client/vercel.json`](client/vercel.json)) and Netlify/Render ([`client/public/_redirects`](client/public/_redirects)), plus bundled Stockfish WASM and Web Worker assets.
