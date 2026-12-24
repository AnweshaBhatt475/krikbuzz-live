import { Router } from 'express';
import { answerMatchQuestion } from '../services/ask.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router({ mergeParams: true });
const askLimiter = createRateLimiter({
  windowMs: 60000,
  max: 15,
  message: 'Too many questions, please wait a moment',
});

router.post('/ask', askLimiter, async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question) {
    return res.status(400).json({ error: 'question is required' });
  }

  const answer = await answerMatchQuestion(req.params.id, question);
  return res.json({ answer });
});

export default router;
