import crypto from 'node:crypto';
import { env } from '../config/env.js';

const CHANNEL = 'krikbuzz:ws';
const LEADER_KEY = 'krikbuzz:sim:leader';
const LEADER_TTL_MS = 10000;

export const instanceId = crypto.randomUUID();

let pubClient = null;
let subClient = null;
let lockTimer = null;
let isLeaderFlag = false;

export function isRedisEnabled() {
  return Boolean(env.redisUrl);
}

export function isSimulatorLeader() {
  if (!isRedisEnabled() || !pubClient) {
    return true;
  }
  return isLeaderFlag;
}

async function refreshLeaderLock() {
  if (!pubClient) return;
  try {
    const acquired = await pubClient.set(LEADER_KEY, instanceId, 'PX', LEADER_TTL_MS, 'NX');
    if (acquired === 'OK') {
      isLeaderFlag = true;
      return;
    }
    const current = await pubClient.get(LEADER_KEY);
    if (current === instanceId) {
      await pubClient.pexpire(LEADER_KEY, LEADER_TTL_MS);
      isLeaderFlag = true;
    } else {
      isLeaderFlag = false;
    }
  } catch {
    isLeaderFlag = false;
  }
}

export async function initRedis(onRemoteMessage) {
  if (!env.redisUrl) {
    return false;
  }

  try {
    const mod = await import('ioredis');
    const Redis = mod.default || mod;

    pubClient = new Redis(env.redisUrl);
    subClient = new Redis(env.redisUrl);

    await subClient.subscribe(CHANNEL);
    subClient.on('message', (_channel, raw) => {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.origin === instanceId) {
          return;
        }
        onRemoteMessage?.(parsed.matchId, parsed.message);
      } catch {
        // Ignore malformed pub/sub message
      }
    });

    await refreshLeaderLock();
    lockTimer = setInterval(refreshLeaderLock, 4000);
    console.log(`Redis pub/sub connected (instance=${instanceId.slice(0, 8)}, leader=${isLeaderFlag})`);
    return true;
  } catch (err) {
    console.error('Redis init failed, running in single-instance mode:', err.message);
    pubClient = null;
    subClient = null;
    isLeaderFlag = true;
    return false;
  }
}

export function publishToRedis(matchId, message) {
  if (!pubClient) {
    return;
  }
  const payload = JSON.stringify({ origin: instanceId, matchId, message });
  void pubClient.publish(CHANNEL, payload).catch(() => {});
}

export async function checkRedisRateLimit(key, max, windowMs) {
  if (!pubClient) {
    return null;
  }
  const now = Date.now();
  const redisKey = `krikbuzz:rl:${key}`;
  const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
  const pipeline = pubClient.multi();
  pipeline.zremrangebyscore(redisKey, 0, now - windowMs);
  pipeline.zadd(redisKey, now, member);
  pipeline.zcard(redisKey);
  pipeline.pexpire(redisKey, windowMs);
  const results = await pipeline.exec();
  const count = Number(results?.[2]?.[1] || 0);
  return count <= max;
}

export async function closeRedis() {
  if (lockTimer) {
    clearInterval(lockTimer);
    lockTimer = null;
  }
  if (subClient) {
    await subClient.quit().catch(() => {});
    subClient = null;
  }
  if (pubClient) {
    await pubClient.quit().catch(() => {});
    pubClient = null;
  }
}
