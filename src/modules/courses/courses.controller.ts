import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import { COURSE_STATUSES } from '../../models/Course';
import type { Role } from '../../models/User';
import * as coursesService from './courses.service';

const money = {
  price: z.number().min(0).max(1_000_000).optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
};

const createSchema = z.object({
  title: z.string().min(4).max(140),
  description: z.string().min(10).max(2000),
  ...money,
});

const updateSchema = z
  .object({
    title: z.string().min(4).max(140).optional(),
    description: z.string().min(10).max(2000).optional(),
    ...money,
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Send at least one field to update',
  });

const statusSchema = z.object({
  status: z.enum(COURSE_STATUSES),
});

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().min(1).max(120).optional(),
  mine: z.enum(['true', 'false']).optional(),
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

export async function listHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = parse(listSchema, req.query);
    const result = await coursesService.listCourses(
      {
        page: query.page,
        limit: query.limit,
        search: query.search,
        mine: query.mine === 'true',
      },
      req.user,
    );
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const course = await coursesService.getCourse(req.params.id as string, req.user);
    res.json(course);
  } catch (error) {
    next(error);
  }
}

export async function createHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    const course = await coursesService.createCourse(actorOf(req), body);
    res.status(201).json({
      id: course.id as string,
      title: course.title,
      description: course.description,
      status: course.status,
      lessonsCount: course.lessonsCount,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(updateSchema, req.body);
    const course = await coursesService.updateCourse(
      req.params.id as string,
      actorOf(req),
      body,
    );
    res.json(course);
  } catch (error) {
    next(error);
  }
}

export async function deleteHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await coursesService.deleteCourse(req.params.id as string, actorOf(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function statusHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(statusSchema, req.body);
    const course = await coursesService.setCourseStatus(
      req.params.id as string,
      actorOf(req),
      body.status,
    );
    res.json(course);
  } catch (error) {
    next(error);
  }
}
