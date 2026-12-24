import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import matchesRouter from './routes/matches.js';
import predictionsRouter from './routes/predictions.js';
import chatRouter from './routes/chat.js';
import askRouter from './routes/ask.js';
import pushRouter from './routes/push.js';

export function createApp() {
  const app = express();

  app.use(cors({ origin: env.clientOrigin }));
  app.use(express.json());

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/matches/:id', predictionsRouter);
  app.use('/api/matches/:id', chatRouter);
  app.use('/api/matches/:id', askRouter);
  app.use('/api/push', pushRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    const message = status >= 500 ? 'Internal server error' : err.message;
    if (status >= 500) {
      console.error(err);
    }
    res.status(status).json({ error: message });
  });

  return app;
}
