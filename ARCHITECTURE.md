# Architecture — Krikbuzz Live

## System Diagram

```mermaid
flowchart LR
  Client["React Mobile-First Client (Vite)"] -->|REST + Bearer JWT| API["Express API Server"]
  Client <-->|"WebSocket /ws?matchId=demo&since=seq"| Hub["WS Hub (ws)"]
  Sim["Demo Ball Simulator (2.5s)"] -->|Save Ball + Update Match| DB[("MongoDB Atlas")]
  Sim -->|EventEmitter| Hub
  Sim -->|Async Non-Blocking| AI["Groq LLM Service"]
  API -->|Read/Write| DB
  API -->|Moderation & Intent| AI
  Hub -->|Replay missed balls| DB
```

## Data Model
- **User**: `email` (unique), `passwordHash`, `name`, `role` (`fan` | `admin`)
- **Match**: `matchId` (unique), `title`, `oversLimit`, `currentCycle`, `lastSeq`, `currentInnings`, `teams`, `scoreboard` (`innings1`, `innings2`, `target`, `result`)
- **Ball**: `matchId`, `seq` (unique per match, never resets), `cycle`, `innings`, `over`, `ballInOver`, `isLegal`, `runs`, `batterRuns`, `extraRuns`, `extraType`, `isWicket`, `wicketType`, `batter`, `bowler`, `totalRuns`, `totalWickets`, `legalBalls`, `overs`, `runRate`, `commentary`
- **Prediction**: `userId`, `matchId`, `cycle`, `innings`, `over` (unique compound index), `bucket` (`0-5` | `6-10` | `11+`), `scored`, `actualRuns`, `actualBucket`, `points`
- **ChatMessage**: `matchId`, `cycle`, `userId`, `userName`, `text`, `createdAt`

## Key Trade-offs
1. **Reconnect Replay (Zero Gaps / Duplicates)**: On `/ws` connect, the client is immediately registered in `replaying = true` mode with an in-memory buffer. Live balls arriving during the MongoDB `seq > since` query are buffered, then DB balls are sent in order, followed by buffered balls with `seq > lastSentSeq`.
2. **AI Grounding**: The LLM never computes or recalls cricket statistics. For "Ask the match", Groq only maps natural language to a fixed intent enum; MongoDB aggregations produce every number. For commentary, Groq receives only the single ball document and runs asynchronously after the ball is broadcast.
3. **Storage Efficiency**: When the demo match loops to a new cycle, balls, predictions, and chat messages older than `currentCycle - 1` are deleted to stay within MongoDB Atlas free-tier limits.
4. **Scale Bottleneck at 100,000 Fans**: A single Node.js process holding 100k WebSocket connections and running per-match in-memory fan-out will hit single-process CPU/memory and `JSON.stringify`/socket-write limits first, followed by MongoDB connection/query saturation on simultaneous reconnects. Scaling requires horizontal WS gateway instances behind a load balancer with Redis Pub/Sub for cross-instance fan-out and a read cache for recent balls.
