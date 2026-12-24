import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { Match } from '../models/Match.js';
import { moderateChatText } from '../services/moderation.js';
import { broadcastToMatch } from '../ws/hub.js';
import { checkRedisRateLimit } from '../services/redis.js';

const router = Router({ mergeParams: true });

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10000;
const userTimestamps = new Map();

export function resetChatRateLimits() {
  userTimestamps.clear();
}

async function checkRateLimit(userId) {
  const redisResult = await checkRedisRateLimit(`chat:${userId}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (redisResult !== null) {
    return redisResult;
  }
  const now = Date.now();
  const prev = userTimestamps.get(userId) || [];
  const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    userTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  userTimestamps.set(userId, recent);
  return true;
}

function formatMessage(doc) {
  return {
    id: doc._id.toString(),
    matchId: doc.matchId,
    userId: doc.userId.toString(),
    userName: doc.userName,
    text: doc.text,
    createdAt: doc.createdAt,
  };
}

router.get('/chat', async (req, res) => {
  const exists = await Match.exists({ matchId: req.params.id });
  if (!exists) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const messages = await ChatMessage.find({ matchId: req.params.id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return res.json({ messages: messages.reverse().map(formatMessage) });
});

router.post('/chat', requireAuth, async (req, res) => {
  const match = await Match.findOne({ matchId: req.params.id }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'text is required' });
  }
  if (text.length > 500) {
    return res.status(400).json({ error: 'text must be at most 500 characters' });
  }

  if (!(await checkRateLimit(req.user.id))) {
    return res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds' });
  }

  const mod = await moderateChatText(text);
  if (!mod.allowed) {
    return res.status(422).json({ error: 'Message blocked by moderation' });
  }

  const doc = await ChatMessage.create({
    matchId: req.params.id,
    cycle: match.currentCycle || 1,
    userId: req.user.id,
    userName: req.user.name,
    text,
  });

  const formatted = formatMessage(doc);
  broadcastToMatch(req.params.id, { type: 'chat', message: formatted });

  return res.status(201).json({ message: formatted });
});

export default router;
