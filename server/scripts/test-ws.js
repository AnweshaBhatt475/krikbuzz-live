import WebSocket from 'ws';

const rawArg = process.argv[2] || 'http://localhost:4000';
const httpBase = rawArg.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:').replace(/\/$/, '');
const wsBase = httpBase.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');

const CLIENT_COUNT = 50;
const MATCH_ID = 'demo';
const BALLS_TO_OBSERVE = 2;
const DISCONNECT_WAIT_MS = 6500;
const MAX_DELIVERY_SPREAD_MS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getLatestSeq() {
  const res = await fetch(`${httpBase}/api/matches`);
  if (!res.ok) {
    throw new Error(`GET /api/matches failed with ${res.status}`);
  }
  const data = await res.json();
  const demo = (data.matches || []).find((m) => m.matchId === MATCH_ID);
  return demo ? demo.lastSeq || 0 : 0;
}

function connectClient(since) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`);
    const received = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push({ seq: msg.seq, at: Date.now() });
      }
    });

    ws.on('open', () => resolve({ ws, received }));
    ws.on('error', (err) => reject(err));
  });
}

async function run() {
  const startSeq = await getLatestSeq();
  console.log(`Starting WS test against ${wsBase} (matchId=${MATCH_ID}, since=${startSeq})`);

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => connectClient(startSeq))
  );
  console.log(`Connected ${clients.length} clients`);

  const targetSeq = startSeq + BALLS_TO_OBSERVE;
  const deadline = Date.now() + 15000;

  while (Date.now() < deadline) {
    const allCaughtUp = clients.every(
      (c) => c.received.length > 0 && c.received[c.received.length - 1].seq >= targetSeq
    );
    if (allCaughtUp) {
      break;
    }
    await sleep(100);
  }

  const seqTimestamps = new Map();
  for (const client of clients) {
    if (client.received.length < BALLS_TO_OBSERVE) {
      throw new Error(`Client only received ${client.received.length} balls`);
    }
    for (let i = 0; i < client.received.length; i++) {
      const { seq, at } = client.received[i];
      if (i > 0 && seq !== client.received[i - 1].seq + 1) {
        throw new Error(`Gap or duplicate on initial stream: ${client.received[i - 1].seq} -> ${seq}`);
      }
      if (!seqTimestamps.has(seq)) {
        seqTimestamps.set(seq, []);
      }
      seqTimestamps.get(seq).push(at);
    }
  }

  for (const [seq, times] of seqTimestamps.entries()) {
    if (times.length < CLIENT_COUNT) {
      continue;
    }
    const spread = Math.max(...times) - Math.min(...times);
    if (spread > MAX_DELIVERY_SPREAD_MS) {
      throw new Error(`Ball seq=${seq} fan-out spread ${spread}ms exceeded ${MAX_DELIVERY_SPREAD_MS}ms`);
    }
  }
  console.log(`All ${CLIENT_COUNT} clients received live balls within 1s spread`);

  const testClient = clients[0];
  const lastSeqBeforeDisconnect = testClient.received[testClient.received.length - 1].seq;
  testClient.ws.close();
  console.log(`Disconnected client 0 at seq=${lastSeqBeforeDisconnect}, waiting ${DISCONNECT_WAIT_MS}ms...`);

  await sleep(DISCONNECT_WAIT_MS);

  const reconnected = await connectClient(lastSeqBeforeDisconnect);
  const reconnectDeadline = Date.now() + 8000;
  while (Date.now() < reconnectDeadline) {
    if (reconnected.received.length >= 3) {
      break;
    }
    await sleep(100);
  }

  if (reconnected.received.length < 2) {
    throw new Error(`Reconnected client received too few balls: ${reconnected.received.length}`);
  }

  if (reconnected.received[0].seq !== lastSeqBeforeDisconnect + 1) {
    throw new Error(
      `Expected first replayed seq=${lastSeqBeforeDisconnect + 1}, got ${reconnected.received[0].seq}`
    );
  }

  for (let i = 1; i < reconnected.received.length; i++) {
    const prev = reconnected.received[i - 1].seq;
    const curr = reconnected.received[i].seq;
    if (curr !== prev + 1) {
      throw new Error(`Gap or duplicate after reconnect: ${prev} -> ${curr}`);
    }
  }

  console.log(
    `Reconnect replay verified: seq ${reconnected.received[0].seq}..${reconnected.received[reconnected.received.length - 1].seq} with no gaps or duplicates`
  );

  reconnected.ws.close();
  for (let i = 1; i < clients.length; i++) {
    clients[i].ws.close();
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('WS test failed:', err);
  process.exit(1);
});
