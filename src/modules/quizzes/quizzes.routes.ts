import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  deleteQuizHandler,
  getQuizHandler,
  myAttemptsHandler,
  quizAttemptsHandler,
  submitAttemptHandler,
} from './quizzes.controller';

export const quizzesRouter = Router();

quizzesRouter.get('/:quizId', requireAuth, getQuizHandler);
quizzesRouter.delete('/:quizId', requireAuth, deleteQuizHandler);
quizzesRouter.post('/:quizId/attempts', requireAuth, submitAttemptHandler);
quizzesRouter.get('/:quizId/attempts/me', requireAuth, myAttemptsHandler);
quizzesRouter.get('/:quizId/attempts', requireAuth, quizAttemptsHandler);
