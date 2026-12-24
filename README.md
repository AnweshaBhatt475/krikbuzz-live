# Krikbuzz Live

A real-time live cricket match centre with WebSocket replay, over predictions, moderated fan chat, AI ball commentary, and grounded Q&A ("Ask the match").

## Setup

### 1. Environment Variables
Copy `.env.example` values into `server/.env` and `client/.env`:
- `server/.env`: `PORT`, `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `GROQ_API_KEY`, `GROQ_MODEL`
- `client/.env`: `VITE_API_URL`

### 2. Install & Run
```bash
# Server
cd server
npm install
npm run dev

# Client
cd client
npm install
npm run dev
```

### 3. Tests
```bash
cd server
npm test
node scripts/test-ws.js http://localhost:4000
```

## Test Logins
Sign up via `POST /api/auth/signup` (creates a `fan` user). To test admin-only `POST /api/matches/:id/simulate`, update a user's `role` to `"admin"` in MongoDB.

- Fan: sign up in the UI or via `POST /api/auth/signup`
- Admin: promote a signed-up user in MongoDB (`{ role: "admin" }`)

## Feature Status
- **M1 Auth & Roles:** Implemented (`fan`, `admin` enforced on server)
- **M2 Live Feed & Simulator:** Implemented (`demo` match, 2.5s delivery loop, monotonic `seq`, legal balls only for overs/RR, old cycle cleanup)
- **M3 Realtime WebSocket:** Implemented (`/ws?matchId=<id>&since=<seq>`, replay from DB + live buffer flush, ping/pong heartbeat)
- **M4 Predictions & Leaderboard:** Implemented (next-over window, locked at first delivery, unique per user/match/cycle/innings/over, 10/3/0 scoring, WS push)
- **M5 Fan Chat:** Implemented (5 msg / 10s rate limit -> 429, Groq + word-list moderation -> 422, WS broadcast)
- **M6 AI Features:** Implemented (non-blocking Groq commentary with template fallback; Ask the match with LLM intent classification + DB-only numbers)
- **M7 Mobile-first React UI:** Implemented (tabs, `aria-live` scoreboard, keyboard nav, loading/empty/error states)

## AI Usage Log
- **Groq (`llama-3.1-8b-instant`)** is used for:
  1. **Chat moderation**: classifies messages as `ALLOW` or `BLOCK` (falls back to word-list filter on error/missing key).
  2. **Ball commentary**: generates one-line commentary from ball JSON only when WebSocket clients are connected (falls back to deterministic templates on error/rate limit).
  3. **Ask the match**: classifies user questions into fixed intents (`top_scorer`, `best_bowler`, `score`, `wickets`, `player_runs`, `last_over`, `unsupported`); all statistics and numbers are queried directly from MongoDB.
