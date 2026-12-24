# Architecture — Krikbuzz Live

## System Diagram

```mermaid
flowchart LR
  Client["React PWA Client (Vite)"] -->|REST + Bearer JWT| API["Express API Server"]
  Client <-->|"WebSocket /ws?matchId=demo&since=seq"| Hub["WS Hub (ws)"]
  Sim["Demo Ball Simulator (2.5s)"] -->|Save Ball + Update Match| DB[("MongoDB Atlas")]
  Sim -->|EventEmitter| Hub
  Sim -->|Async Non-Blocking| AI["Groq LLM Service"]
  Sim -->|Wicket Push| Push["Web Push (VAPID)"]
  Hub <-->|"Optional Pub/Sub + Leader Lock"| Redis[("Redis")]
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
- **PushSubscription**: `endpoint` (unique), `keys` (`p256dh`, `auth`), `matchId`

## Key Trade-offs
1. **Reconnect Replay (Zero Gaps / Duplicates)**: On `/ws` connect, the client is immediately registered in `replaying = true` mode with an in-memory buffer. Live balls arriving during the MongoDB `seq > since` query are buffered, then DB balls are sent in order, followed by buffered balls with `seq > lastSentSeq`.
2. **AI Grounding**: The LLM never computes or recalls cricket statistics. For "Ask the match", Groq only maps natural language to a fixed intent enum; MongoDB aggregations produce every number. For commentary and innings summaries, Groq only receives pre-computed DB stats/ball fields and runs asynchronously with deterministic template fallbacks.
3. **Storage Efficiency**: When the demo match loops to a new cycle, balls, predictions, and chat messages older than `currentCycle - 1` are deleted to stay within MongoDB Atlas free-tier limits.
4. **Horizontal Scaling (`REDIS_URL`)**: When `REDIS_URL` is configured, instances coordinate via a Redis leader lock (`SET NX PX`) so only one instance runs the simulator, broadcast events across instances via Redis Pub/Sub, and share chat rate limits via Redis sorted sets.

## What Breaks First at 100,000 Fans
1. **Single-process WebSocket fan-out & event loop**: Holding 100,000 open TCP/TLS sockets on one Node.js process exhausts file descriptors, memory (~1–2 GB just for socket buffers), and CPU when iterating 100k clients every 2.5s. **Fix**: Shard WebSocket connections across multiple stateless WS gateway instances behind a load balancer, fanned out via Redis Pub/Sub or NATS.
2. **Thundering herd on reconnect / page load**: If 100,000 fans reconnect simultaneously after a network blip, 100,000 concurrent `Ball.find({ seq: { $gt: since } })` queries will saturate MongoDB Atlas connections and IOPS. **Fix**: Serve recent balls (`since` within last N minutes) from an in-memory/Redis ring buffer cache on each gateway, hitting MongoDB only for older history.
3. **Prediction scoring & leaderboard**: Aggregating `Prediction` documents on every over end across 100k fans is expensive. **Fix**: Maintain incremental leaderboard scores in a Redis Sorted Set (`ZINCRBY`) and persist asynchronously.
