import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { listHandler, readAllHandler, readHandler } from './notifications.controller';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', listHandler);
notificationsRouter.post('/read-all', readAllHandler);
notificationsRouter.post('/:id/read', readHandler);
