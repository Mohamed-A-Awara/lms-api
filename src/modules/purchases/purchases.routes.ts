import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  cancelHandler,
  confirmHandler,
  getHandler,
  listAllHandler,
  methodsHandler,
  myPurchasesHandler,
} from './purchases.controller';

export const purchasesRouter = Router();

purchasesRouter.get('/methods', methodsHandler);
purchasesRouter.get('/me', requireAuth, myPurchasesHandler);
purchasesRouter.get('/', requireAuth, requireRole('admin'), listAllHandler);
purchasesRouter.get('/:id', requireAuth, getHandler);
purchasesRouter.post('/:id/cancel', requireAuth, cancelHandler);
purchasesRouter.post('/:id/confirm', requireAuth, requireRole('admin'), confirmHandler);
