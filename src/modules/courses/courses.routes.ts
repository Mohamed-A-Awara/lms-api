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
import {
  courseQuizStatsHandler,
  createQuizHandler,
  listCourseQuizzesHandler,
} from '../quizzes/quizzes.controller';
import {
  createHandler as createAssignmentHandler,
  listCourseHandler as listCourseAssignmentsHandler,
} from '../assignments/assignments.controller';
import { requestHandler as requestPurchaseHandler } from '../purchases/purchases.controller';
import {
  completeLessonHandler,
  courseStudentsHandler,
  enrollHandler,
  uncompleteLessonHandler,
} from '../enrollments/enrollments.controller';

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

coursesRouter.post(
  '/:id/quizzes',
  requireAuth,
  requireRole('instructor', 'admin'),
  createQuizHandler,
);
coursesRouter.get('/:id/quizzes', requireAuth, listCourseQuizzesHandler);
coursesRouter.get('/:id/quiz-stats', requireAuth, courseQuizStatsHandler);

coursesRouter.post('/:id/enroll', requireAuth, enrollHandler);
coursesRouter.post('/:id/purchase', requireAuth, requestPurchaseHandler);

coursesRouter.post(
  '/:courseId/assignments',
  requireAuth,
  requireRole('instructor', 'admin'),
  createAssignmentHandler,
);
coursesRouter.get('/:courseId/assignments', requireAuth, listCourseAssignmentsHandler);
coursesRouter.get('/:id/students', requireAuth, courseStudentsHandler);
coursesRouter.post('/:id/lessons/:lessonId/complete', requireAuth, completeLessonHandler);
coursesRouter.delete(
  '/:id/lessons/:lessonId/complete',
  requireAuth,
  uncompleteLessonHandler,
);
