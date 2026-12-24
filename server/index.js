import http from 'node:http';
import { env } from './src/config/env.js';
import { connectDB } from './src/config/db.js';
import { createApp } from './src/app.js';
import { startDemoSimulator } from './src/services/simulator.js';
import { initPredictionScoring } from './src/services/predictions.js';
import { initCommentary } from './src/services/commentary.js';
import { initWicketPush } from './src/services/push.js';
import { initInningsSummary } from './src/services/summary.js';
import { initRedis } from './src/services/redis.js';
import { attachWebSocketHub, broadcastLocalToMatch } from './src/ws/hub.js';

async function start() {
  await connectDB();
  await initRedis((matchId, msg) => broadcastLocalToMatch(matchId, msg));
  initPredictionScoring();
  initCommentary();
  initWicketPush();
  initInningsSummary();
  await startDemoSimulator();
  const app = createApp();
  const server = http.createServer(app);
  attachWebSocketHub(server);

  server.listen(env.port, () => {
    console.log(`Krikbuzz Live server listening on port ${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
