import WebSocket from 'ws';

const urlA = (process.argv[2] || 'http://localhost:4000').replace(/\/$/, '');
const urlB = (process.argv[3] || 'http://localhost:4001').replace(/\/$/, '');

const toWs = (u) => u.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getLatestSeq(httpUrl) {
  const res = await fetch(`${httpUrl}/api/matches`);
  if (!res.ok) throw new Error(`GET /api/matches on ${httpUrl} failed (${res.status})`);
  const data = await res.json();
  const demo = (data.matches || []).find((m) => m.matchId === 'demo');
  return demo ? demo.lastSeq || 0 : 0;
}

function connectWs(httpUrl, since) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${toWs(httpUrl)}/ws?matchId=demo&since=${since}`);
    const balls = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') balls.push({ seq: msg.seq, at: Date.now() });
    });
    ws.on('open', () => resolve({ ws, balls }));
    ws.on('error', reject);
  });
}

async function run() {
  const since = await getLatestSeq(urlA);
  const [clientA, clientB] = await Promise.all([
    connectWs(urlA, since),
    connectWs(urlB, since),
  ]);
  console.log(`Connected to ${urlA} and ${urlB} at since=${since}`);

  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (clientA.balls.length >= 2 && clientB.balls.length >= 2) break;
    await sleep(100);
  }

  if (clientA.balls.length < 2 || clientB.balls.length < 2) {
    throw new Error(`Expected >=2 balls on both instances (A=${clientA.balls.length}, B=${clientB.balls.length})`);
  }

  for (let i = 0; i < 2; i++) {
    if (clientA.balls[i].seq !== clientB.balls[i].seq) {
      throw new Error(`Seq mismatch: A=${clientA.balls[i].seq}, B=${clientB.balls[i].seq}`);
    }
    const spread = Math.abs(clientA.balls[i].at - clientB.balls[i].at);
    if (spread > 1000) {
      throw new Error(`Cross-instance spread ${spread}ms exceeded 1000ms`);
    }
  }

  console.log('Two-instance Redis pub/sub fan-out verified!');
  clientA.ws.close();
  clientB.ws.close();
  process.exit(0);
}

run().catch((err) => {
  console.error('Two-instance Redis test failed:', err);
  process.exit(1);
});
