import { Router } from 'express';
import { answerMatchQuestion } from '../services/ask.js';

const router = Router({ mergeParams: true });

router.post('/ask', async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question) {
    return res.status(400).json({ error: 'question is required' });
  }

  const answer = await answerMatchQuestion(req.params.id, question);
  return res.json({ answer });
});

export default router;
