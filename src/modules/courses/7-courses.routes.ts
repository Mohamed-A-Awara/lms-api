import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth';
import {
  createHandler,
  deleteHandler,
  getHandler,
  listHandler,
  statusHandler,
  updateHandler,
} from './courses.controller';
import { addLessonHandler } from '../lessons/lessons.controller';

export const coursesRouter = Router();

coursesRouter.get('/', optionalAuth, listHandler);
coursesRouter.get('/:id', optionalAuth, getHandler);

coursesRouter.post('/', requireAuth, requireRole('instructor', 'admin'), createHandler);
coursesRouter.patch('/:id', requireAuth, updateHandler);
coursesRouter.delete('/:id', requireAuth, deleteHandler);
coursesRouter.patch('/:id/status', requireAuth, statusHandler);
coursesRouter.post(
  '/:courseId/lessons',
  requireAuth,
  requireRole('instructor', 'admin'),
  addLessonHandler,
);
