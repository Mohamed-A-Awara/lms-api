import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { mineHandler, pdfHandler, verifyHandler } from './certificates.controller';

export const certificatesRouter = Router();

// `/me` and `/:id/pdf` are declared before `/:code`, so "me" is never read as a
// certificate code.
certificatesRouter.get('/me', requireAuth, mineHandler);
certificatesRouter.get('/:id/pdf', requireAuth, pdfHandler);
certificatesRouter.get('/:code', verifyHandler);
