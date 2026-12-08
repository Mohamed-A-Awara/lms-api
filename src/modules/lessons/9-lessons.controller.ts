import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import type { Role } from '../../models/User';
import * as lessonsService from './lessons.service';

const createSchema = z.object({
  title: z.string().min(3).max(140),
  content: z.string().min(10).max(20000),
  order: z.coerce.number().int().min(1).optional(),
  durationMinutes: z.coerce.number().int().min(0).max(600).optional(),
});

const updateSchema = z
  .object({
    title: z.string().min(3).max(140).optional(),
    content: z.string().min(10).max(20000).optional(),
    order: z.coerce.number().int().min(1).optional(),
    durationMinutes: z.coerce.number().int().min(0).max(600).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Send at least one field to update',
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

function actorOf(req: Request) {
  return { id: req.user!.id, role: req.user!.role as Role };
}

export async function addLessonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    const lesson = await lessonsService.addLesson(
      req.params.courseId as string,
      actorOf(req),
      body,
    );
    res.status(201).json(lesson);
  } catch (error) {
    next(error);
  }
}

export async function updateLessonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(updateSchema, req.body);
    const lesson = await lessonsService.updateLesson(
      req.params.lessonId as string,
      actorOf(req),
      body,
    );
    res.json(lesson);
  } catch (error) {
    next(error);
  }
}

export async function deleteLessonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await lessonsService.deleteLesson(req.params.lessonId as string, actorOf(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
