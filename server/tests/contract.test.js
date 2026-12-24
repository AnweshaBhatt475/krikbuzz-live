import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { ensureDemoMatch } from '../src/services/simulator.js';
import { resetChatRateLimits } from '../src/routes/chat.js';
import { resetAllRateLimits } from '../src/middleware/rateLimit.js';

let server;
let baseUrl;
let dbReady = false;

before(async () => {
  if (!env.mongoUri || !env.jwtSecret) {
    return;
  }
  await connectDB();
  await ensureDemoMatch();
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
  dbReady = true;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (dbReady) {
    await mongoose.disconnect();
  }
});

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('API contract tests', async (t) => {
  if (!dbReady) {
    t.skip('MONGODB_URI and JWT_SECRET are required for contract tests');
    return;
  }

  const uniqueEmail = `fan_${Date.now()}@example.com`;
  let token = '';

  await t.test('GET /api/health returns ok', async () => {
    const res = await api('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.data, { status: 'ok' });
  });

  await t.test('POST /api/auth/signup and login return token and user', async () => {
    const signup = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: uniqueEmail, password: 'password123', name: 'Test Fan' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: { email: uniqueEmail, password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);
    token = login.data.token;
  });

  await t.test('GET /api/matches and balls?since=0', async () => {
    const matches = await api('/api/matches');
    assert.equal(matches.status, 200);
    assert.ok(Array.isArray(matches.data.matches));

    const balls = await api('/api/matches/demo/balls?since=0');
    assert.equal(balls.status, 200);
    assert.ok(Array.isArray(balls.data.balls));
  });

  await t.test('POST /api/matches/demo/simulate enforces admin role', async () => {
    const res = await api('/api/matches/demo/simulate', {
      method: 'POST',
      token,
      body: {},
    });
    assert.equal(res.status, 403);
  });

  await t.test('GET /api/matches/demo/leaderboard returns array', async () => {
    const res = await api('/api/matches/demo/leaderboard');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data.leaderboard));
  });

  await t.test('POST /api/matches/demo/chat enforces moderation (422) and rate limit (429)', async () => {
    resetChatRateLimits();
    const abuse = await api('/api/matches/demo/chat', {
      method: 'POST',
      token,
      body: { text: 'You are an idiot' },
    });
    assert.equal(abuse.status, 422);
    resetChatRateLimits();

    for (let i = 0; i < 5; i++) {
      const ok = await api('/api/matches/demo/chat', {
        method: 'POST',
        token,
        body: { text: `Go team ${i}` },
      });
      assert.equal(ok.status, 201);
    }

    const limited = await api('/api/matches/demo/chat', {
      method: 'POST',
      token,
      body: { text: 'One too many' },
    });
    assert.equal(limited.status, 429);
  });

  await t.test('POST /api/matches/demo/ask handles rephrased and refuses unsupported questions', async () => {
    resetAllRateLimits();
    const res = await api('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the score?' },
    });
    assert.equal(res.status, 200);
    assert.equal(typeof res.data.answer, 'string');
    assert.ok(res.data.answer.length > 0);

    const rephrased = await api('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who has scored the most runs so far?' },
    });
    assert.equal(rephrased.status, 200);
    assert.equal(typeof rephrased.data.answer, 'string');

    const unsupported = await api('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the weather forecast tomorrow?' },
    });
    assert.equal(unsupported.status, 200);
    assert.match(unsupported.data.answer, /only answer questions/i);
  });

  await t.test('Unknown match id returns 404 and invalid input returns 400', async () => {
    const balls404 = await api('/api/matches/nonexistent-match/balls?since=0');
    assert.equal(balls404.status, 404);

    const lb404 = await api('/api/matches/nonexistent-match/leaderboard');
    assert.equal(lb404.status, 404);

    const chat404 = await api('/api/matches/nonexistent-match/chat');
    assert.equal(chat404.status, 404);

    const ask404 = await api('/api/matches/nonexistent-match/ask', {
      method: 'POST',
      body: { question: 'What is the score?' },
    });
    assert.equal(ask404.status, 404);

    const badSince = await api('/api/matches/demo/balls?since=-1');
    assert.equal(badSince.status, 400);

    const badSignup = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'not-an-email', password: '123', name: '' },
    });
    assert.equal(badSignup.status, 400);
  });

  await t.test('Push endpoints return VAPID config and accept subscription', async () => {
    const keyRes = await api('/api/push/vapid-public-key');
    assert.equal(keyRes.status, 200);
    assert.ok('publicKey' in keyRes.data);

    const subRes = await api('/api/push/subscribe', {
      method: 'POST',
      body: {
        matchId: 'demo',
        subscription: {
          endpoint: `https://push.example.com/sub/${Date.now()}`,
          keys: { p256dh: 'test-p256dh', auth: 'test-auth' },
        },
      },
    });
    assert.equal(subRes.status, 201);
    assert.deepEqual(subRes.data, { ok: true });
  });
});
