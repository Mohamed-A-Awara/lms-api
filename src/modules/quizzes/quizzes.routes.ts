import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  deleteQuizHandler,
  getQuizHandler,
  myAttemptsHandler,
  quizAttemptsHandler,
  startAttemptHandler,
  submitAttemptHandler,
  updateQuizHandler,
} from './quizzes.controller';

export const quizzesRouter = Router();

quizzesRouter.get('/:quizId', requireAuth, getQuizHandler);
quizzesRouter.patch(
  '/:quizId',
  requireAuth,
  requireRole('instructor', 'admin'),
  updateQuizHandler,
);
quizzesRouter.delete(
  '/:quizId',
  requireAuth,
  requireRole('instructor', 'admin'),
  deleteQuizHandler,
);

quizzesRouter.post('/:quizId/attempts', requireAuth, startAttemptHandler);
quizzesRouter.get('/:quizId/attempts/me', requireAuth, myAttemptsHandler);
quizzesRouter.get('/:quizId/attempts', requireAuth, quizAttemptsHandler);
quizzesRouter.post(
  '/:quizId/attempts/:attemptId/submit',
  requireAuth,
  submitAttemptHandler,
);
