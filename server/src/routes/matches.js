import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { simulateBall } from '../services/simulator.js';

const router = Router();

router.get('/', async (_req, res) => {
  const matches = await Match.find().sort({ updatedAt: -1 }).lean();
  res.json({ matches });
});

router.get('/:id', async (req, res) => {
  const match = await Match.findOne({ matchId: req.params.id }).lean();
  if (!match) {
    return res.status(404).json({ error: 'Match not found' });
  }
  return res.json({ match });
});

router.get('/:id/balls', async (req, res) => {
  const exists = await Match.exists({ matchId: req.params.id });
  if (!exists) {
    return res.status(404).json({ error: 'Match not found' });
  }

  let sinceSeq = 0;
  if (req.query.since !== undefined) {
    const parsed = Number(req.query.since);
    if (!Number.isInteger(parsed) || parsed < 0) {
      return res.status(400).json({ error: 'since must be a non-negative integer' });
    }
    sinceSeq = parsed;
  }

  const balls = await Ball.find({
    matchId: req.params.id,
    seq: { $gt: sinceSeq },
  })
    .sort({ seq: 1 })
    .lean();

  return res.json({ balls });
});

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const result = await simulateBall(req.params.id, req.body || {});
  res.status(201).json(result);
});

export default router;
