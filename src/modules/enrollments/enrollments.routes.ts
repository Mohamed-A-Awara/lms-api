import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  myEnrollmentHandler,
  myEnrollmentsHandler,
  unenrollHandler,
} from './enrollments.controller';

export const enrollmentsRouter = Router();

enrollmentsRouter.get('/me', requireAuth, myEnrollmentsHandler);
enrollmentsRouter.get('/me/:courseId', requireAuth, myEnrollmentHandler);
enrollmentsRouter.delete('/me/:courseId', requireAuth, unenrollHandler);
