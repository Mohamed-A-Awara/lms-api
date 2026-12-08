import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { deleteLessonHandler, updateLessonHandler } from './lessons.controller';

export const lessonsRouter = Router();

lessonsRouter.patch('/:lessonId', requireAuth, updateLessonHandler);
lessonsRouter.delete('/:lessonId', requireAuth, deleteLessonHandler);
