import { WebSocketServer, WebSocket } from 'ws';
import { Ball } from '../models/Ball.js';
import { matchEvents } from '../services/simulator.js';
import { publishToRedis } from '../services/redis.js';

const HEARTBEAT_INTERVAL_MS = 30000;
const MAX_BUFFERED_BYTES = 1024 * 1024;

// Map<matchId, Set<clientState>>
const matchClients = new Map();

function getClientsForMatch(matchId) {
  let clients = matchClients.get(matchId);
  if (!clients) {
    clients = new Set();
    matchClients.set(matchId, clients);
  }
  return clients;
}

function removeClient(client) {
  const clients = matchClients.get(client.matchId);
  if (clients) {
    clients.delete(client);
    if (clients.size === 0) {
      matchClients.delete(client.matchId);
    }
  }
}

function safeSend(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    return false;
  }
  try {
    ws.send(payload);
    return true;
  } catch {
    return false;
  }
}

export function hasConnectedClients(matchId) {
  const clients = matchClients.get(matchId);
  return Boolean(clients && clients.size > 0);
}

export function broadcastLocalToMatch(matchId, messageObj) {
  if (messageObj?.type === 'ball') {
    broadcastLocalBall(messageObj);
    return;
  }
  const clients = matchClients.get(matchId);
  if (!clients || clients.size === 0) {
    return;
  }
  const payload = JSON.stringify(messageObj);
  for (const client of clients) {
    if (!client.replaying) {
      safeSend(client.ws, payload);
    }
  }
}

export function broadcastToMatch(matchId, messageObj) {
  broadcastLocalToMatch(matchId, messageObj);
  publishToRedis(matchId, messageObj);
}

function broadcastLocalBall(ball) {
  const clients = matchClients.get(ball.matchId);
  if (!clients || clients.size === 0) {
    return;
  }

  const payload = JSON.stringify({ type: 'ball', ...ball });

  for (const client of clients) {
    if (client.replaying) {
      client.buffer.push({ seq: ball.seq, payload });
      continue;
    }
    if (ball.seq > client.lastSentSeq) {
      if (safeSend(client.ws, payload)) {
        client.lastSentSeq = ball.seq;
      }
    }
  }
}

function broadcastBall(ball) {
  broadcastLocalBall(ball);
  publishToRedis(ball.matchId, { type: 'ball', ...ball });
}

let eventsRegistered = false;

export function attachWebSocketHub(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  if (!eventsRegistered) {
    matchEvents.on('ball', ({ ball }) => {
      broadcastBall(ball);
    });
    eventsRegistered = true;
  }

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim() || 'demo';
    const rawSince = Number(url.searchParams.get('since'));
    const since = Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

    const client = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const clients = getClientsForMatch(matchId);
    clients.add(client);

    ws.on('close', () => {
      removeClient(client);
    });

    ws.on('error', () => {
      removeClient(client);
    });

    try {
      const missedBalls = await Ball.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean();

      if (ws.readyState !== WebSocket.OPEN) {
        removeClient(client);
        return;
      }

      for (const ball of missedBalls) {
        if (ball.seq > client.lastSentSeq) {
          const payload = JSON.stringify({ type: 'ball', ...ball });
          if (!safeSend(ws, payload)) {
            break;
          }
          client.lastSentSeq = ball.seq;
        }
      }

      for (const item of client.buffer) {
        if (item.seq > client.lastSentSeq) {
          if (!safeSend(ws, item.payload)) {
            break;
          }
          client.lastSentSeq = item.seq;
        }
      }

      client.buffer = [];
      client.replaying = false;
    } catch (err) {
      console.error('WebSocket replay error:', err);
      removeClient(client);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Replay failed');
      }
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}
