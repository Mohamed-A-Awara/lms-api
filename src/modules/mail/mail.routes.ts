import { Router } from 'express';
import { getOutbox } from './mail.service';

/**
 * Development only: app.ts mounts this router only when NODE_ENV is not
 * production, and the outbox is empty whenever real SMTP is configured.
 */
export const devRouter = Router();

devRouter.get('/outbox', (_req, res) => {
  res.json(getOutbox());
});
