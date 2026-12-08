import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import type { Role } from '../../models/User';
import * as assignmentsService from './assignments.service';

const createSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(5).max(2000),
  dueAt: z.string().min(4),
  maxPoints: z.number().int().min(1).max(1000).optional(),
});

const updateSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().min(5).max(2000).optional(),
    dueAt: z.string().min(4).optional(),
    maxPoints: z.number().int().min(1).max(1000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Send at least one field to update',
  });

const gradeSchema = z.object({
  grade: z.number().min(0),
  feedback: z.string().trim().max(1000).optional(),
});

const submitSchema = z.object({
  note: z.string().trim().max(1000).optional(),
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

export async function createHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = parse(createSchema, req.body);
    const assignment = await assignmentsService.createAssignment(
      req.params.courseId as string,
      actorOf(req),
      input,
    );
    res.status(201).json(assignment);
  } catch (error) {
    next(error);
  }
}

export async function listCourseHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await assignmentsService.listCourseAssignments(
        req.params.courseId as string,
        actorOf(req),
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function mineHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(await assignmentsService.listMyAssignments(actorOf(req)));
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
    res.json(await assignmentsService.getAssignment(req.params.id as string, actorOf(req)));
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
    const input = parse(updateSchema, req.body);
    res.json(
      await assignmentsService.updateAssignment(req.params.id as string, actorOf(req), input),
    );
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
    await assignmentsService.deleteAssignment(req.params.id as string, actorOf(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function submitHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = parse(submitSchema, req.body ?? {});
    const submission = await assignmentsService.submitAssignment(
      req.params.id as string,
      actorOf(req),
      req.file,
      input.note,
    );
    res.status(201).json(submission);
  } catch (error) {
    next(error);
  }
}

export async function submissionsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json(
      await assignmentsService.listSubmissions(req.params.id as string, actorOf(req)),
    );
  } catch (error) {
    next(error);
  }
}

export async function gradeHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = parse(gradeSchema, req.body);
    res.json(
      await assignmentsService.gradeSubmission(
        req.params.id as string,
        actorOf(req),
        input,
      ),
    );
  } catch (error) {
    next(error);
  }
}

export async function fileHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = await assignmentsService.findSubmissionFile(
      req.params.id as string,
      actorOf(req),
    );
    res.type(file.mimeType);
    res.download(file.absolutePath, file.fileName);
  } catch (error) {
    next(error);
  }
}
