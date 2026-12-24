import { Router } from 'express';
import { env } from '../config/env.js';
import { PushSubscription } from '../models/PushSubscription.js';

const router = Router();

router.get('/vapid-public-key', (_req, res) => {
  res.json({ publicKey: env.vapidPublicKey || null });
});

router.post('/subscribe', async (req, res) => {
  const sub = req.body?.subscription;
  const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId.trim() : 'demo';

  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
    return res.status(400).json({ error: 'Valid push subscription is required' });
  }

  await PushSubscription.findOneAndUpdate(
    { endpoint: sub.endpoint },
    {
      $set: {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        matchId: matchId || 'demo',
      },
    },
    { upsert: true, new: true }
  );

  return res.status(201).json({ ok: true });
});

export default router;
