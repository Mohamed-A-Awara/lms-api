import { Router } from 'express';
import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { ApiError } from '../../middleware/error';
import { ROLES, UserModel } from '../../models/User';

export const usersRouter = Router();

const roleSchema = z.object({ role: z.enum(ROLES) });

function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new ApiError(
      422,
      first ? `${first.path.join('.')}: ${first.message}` : 'Invalid request',
    );
  }
  return result.data as z.infer<T>;
}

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

usersRouter.patch(
  '/:id/role',
  requireAuth,
  requireRole('admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = parse(roleSchema, req.body);
      const user = await UserModel.findByIdAndUpdate(
        req.params.id,
        { role: body.role },
        { new: true },
      );
      if (!user) {
        throw new ApiError(404, 'User not found');
      }
      res.json({
        id: user.id as string,
        name: user.name,
        email: user.email,
        role: user.role,
      });
    } catch (error) {
      next(error);
    }
  },
);
