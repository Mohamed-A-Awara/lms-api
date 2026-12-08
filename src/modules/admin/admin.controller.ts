import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import { ROLES } from '../../models/User';
import * as adminService from './admin.service';

const listUsersSchema = z.object({
  role: z.enum(ROLES).optional(),
  search: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const roleSchema = z.object({
  role: z.enum(ROLES),
});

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

export async function overviewHandler(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.overview());
  } catch (error) {
    next(error);
  }
}

export async function usersHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = parse(listUsersSchema, req.query);
    res.json(await adminService.listUsers(query));
  } catch (error) {
    next(error);
  }
}

export async function setRoleHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = parse(roleSchema, req.body);
    res.json(await adminService.setUserRole(req.params.id as string, input.role));
  } catch (error) {
    next(error);
  }
}

export async function coursesHandler(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await adminService.listCourses());
  } catch (error) {
    next(error);
  }
}
