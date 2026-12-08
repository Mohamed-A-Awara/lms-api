import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { UserModel } from '../../models/User';

export const usersRouter = Router();

usersRouter.get(
  '/',
  requireAuth,
  requireRole('admin'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const users = await UserModel.find().sort({ createdAt: -1 }).limit(100);
      res.json(
        users.map((user) => ({
          id: user.id as string,
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt,
        })),
      );
    } catch (error) {
      next(error);
    }
  },
);
