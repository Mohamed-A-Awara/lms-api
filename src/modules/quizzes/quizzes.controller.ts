import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import type { Role } from '../../models/User';
import * as quizzesService from './quizzes.service';

const questionSchema = z.object({
  text: z.string().min(3).max(500),
  options: z.array(z.string().min(1).max(200)).min(2).max(6),
  correctIndex: z.number().int().min(0).max(5),
  points: z.number().int().min(1).max(100).optional(),
});

const createSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().max(1000).optional(),
  passingScore: z.number().int().min(0).max(100).optional(),
  questions: z.array(questionSchema).min(1).max(50),
});

const attemptSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selectedIndex: z.number().int().min(0).max(5),
      }),
    )
    .min(1)
    .max(50),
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

export async function createQuizHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(createSchema, req.body);
    const quiz = await quizzesService.createQuiz(
      req.params.id as string,
      actorOf(req),
      body,
    );
    res.status(201).json(quiz);
  } catch (error) {
    next(error);
  }
}

export async function listCourseQuizzesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const quizzes = await quizzesService.listCourseQuizzes(
      req.params.id as string,
      actorOf(req),
    );
    res.json(quizzes);
  } catch (error) {
    next(error);
  }
}

export async function courseQuizStatsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const stats = await quizzesService.courseQuizStats(
      req.params.id as string,
      actorOf(req),
    );
    res.json(stats);
  } catch (error) {
    next(error);
  }
}

export async function getQuizHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const quiz = await quizzesService.getQuiz(req.params.quizId as string, actorOf(req));
    res.json(quiz);
  } catch (error) {
    next(error);
  }
}

export async function deleteQuizHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await quizzesService.deleteQuiz(req.params.quizId as string, actorOf(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function submitAttemptHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(attemptSchema, req.body);
    const attempt = await quizzesService.submitAttempt(
      actorOf(req),
      req.params.quizId as string,
      body.answers,
    );
    res.status(201).json(attempt);
  } catch (error) {
    next(error);
  }
}

export async function myAttemptsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const attempts = await quizzesService.listMyAttempts(
      actorOf(req),
      req.params.quizId as string,
    );
    res.json(attempts);
  } catch (error) {
    next(error);
  }
}

export async function quizAttemptsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const attempts = await quizzesService.listQuizAttempts(
      req.params.quizId as string,
      actorOf(req),
    );
    res.json(attempts);
  } catch (error) {
    next(error);
  }
}
