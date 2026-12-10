import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import {
  bootstrapAdminHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
  registerHandler,
} from './auth.controller';

export const authRouter = Router();

authRouter.post('/register', registerHandler);
authRouter.post('/bootstrap-admin', bootstrapAdminHandler);
authRouter.post('/login', loginHandler);
authRouter.post('/refresh', refreshHandler);
authRouter.post('/logout', requireAuth, logoutHandler);
authRouter.get('/me', requireAuth, meHandler);
