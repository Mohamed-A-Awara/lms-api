import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { coursesRouter } from './modules/courses/courses.routes';
import { lessonsRouter } from './modules/lessons/lessons.routes';
import { enrollmentsRouter } from './modules/enrollments/enrollments.routes';
import { quizzesRouter } from './modules/quizzes/quizzes.routes';
import { purchasesRouter } from './modules/purchases/purchases.routes';
import {
  assignmentsRouter,
  submissionsRouter,
} from './modules/assignments/assignments.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { devRouter } from './modules/mail/mail.routes';
import { certificatesRouter } from './modules/certificates/certificates.routes';
import { env } from './config/env';
import { errorHandler, notFound } from './middleware/error';

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/lessons', lessonsRouter);
  app.use('/api/enrollments', enrollmentsRouter);
  app.use('/api/quizzes', quizzesRouter);
  app.use('/api/purchases', purchasesRouter);
  app.use('/api/assignments', assignmentsRouter);
  app.use('/api/submissions', submissionsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/certificates', certificatesRouter);

  // The recorded outbox is a development aid. It is not a route in production.
  if (!env.isProduction) {
    app.use('/api/dev', devRouter);
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
