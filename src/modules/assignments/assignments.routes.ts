import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  deleteHandler,
  getHandler,
  gradeHandler,
  mineHandler,
  submissionsHandler,
  submitHandler,
  updateHandler,
  fileHandler,
} from './assignments.controller';
import { uploadSubmission } from './upload';

export const assignmentsRouter = Router();
export const submissionsRouter = Router();

assignmentsRouter.get('/mine', requireAuth, mineHandler);
assignmentsRouter.get('/:id', requireAuth, getHandler);
assignmentsRouter.patch(
  '/:id',
  requireAuth,
  requireRole('instructor', 'admin'),
  updateHandler,
);
assignmentsRouter.delete(
  '/:id',
  requireAuth,
  requireRole('instructor', 'admin'),
  deleteHandler,
);
assignmentsRouter.post('/:id/submissions', requireAuth, uploadSubmission, submitHandler);
assignmentsRouter.get(
  '/:id/submissions',
  requireAuth,
  requireRole('instructor', 'admin'),
  submissionsHandler,
);

submissionsRouter.get('/:id/file', requireAuth, fileHandler);
submissionsRouter.patch(
  '/:id/grade',
  requireAuth,
  requireRole('instructor', 'admin'),
  gradeHandler,
);
