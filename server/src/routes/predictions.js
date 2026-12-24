import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Match } from '../models/Match.js';
import { Prediction } from '../models/Prediction.js';
import { getLeaderboard, placePrediction } from '../services/predictions.js';

const router = Router({ mergeParams: true });

router.post('/predictions', requireAuth, async (req, res) => {
  const { innings, over, bucket } = req.body || {};
  const prediction = await placePrediction({
    matchId: req.params.id,
    userId: req.user.id,
    userName: req.user.name,
    innings,
    over,
    bucket,
  });
  res.status(201).json({ prediction });
});

router.get('/predictions', requireAuth, async (req, res) => {
  const predictions = await Prediction.find({
    matchId: req.params.id,
    userId: req.user.id,
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  res.json({ predictions });
});

router.get('/leaderboard', async (req, res) => {
  const exists = await Match.exists({ matchId: req.params.id });
  if (!exists) {
    return res.status(404).json({ error: 'Match not found' });
  }
  const leaderboard = await getLeaderboard(req.params.id);
  return res.json({ leaderboard });
});

export default router;
