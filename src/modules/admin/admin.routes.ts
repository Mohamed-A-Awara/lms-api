import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import {
  coursesHandler,
  overviewHandler,
  setRoleHandler,
  usersHandler,
} from './admin.controller';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/overview', overviewHandler);
adminRouter.get('/users', usersHandler);
adminRouter.patch('/users/:id/role', setRoleHandler);
adminRouter.get('/courses', coursesHandler);
