import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import * as notificationsService from './notifications.service';

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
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

export async function listHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { limit } = parse(listSchema, req.query);
    res.json(await notificationsService.listForUser(req.user!.id, limit));
  } catch (error) {
    next(error);
  }
}

export async function readAllHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await notificationsService.markAllRead(req.user!.id));
  } catch (error) {
    next(error);
  }
}

export async function readHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await notificationsService.markRead(req.user!.id, req.params.id as string),
    );
  } catch (error) {
    next(error);
  }
}
