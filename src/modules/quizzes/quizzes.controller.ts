import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../../middleware/error';
import { QUESTION_TYPES } from '../../models/Quiz';
import type { Role } from '../../models/User';
import * as quizzesService from './quizzes.service';

const questionSchema = z.object({
  type: z.enum(QUESTION_TYPES).optional(),
  prompt: z.string().min(3).max(500).optional(),
  text: z.string().min(3).max(500).optional(),
  options: z.array(z.string().min(1).max(200)).min(2).max(6).optional(),
  correctIndex: z.number().int().min(0).max(5),
  points: z.number().int().min(1).max(100).optional(),
});

const createSchema = z.object({
  title: z.string().min(3).max(140),
  description: z.string().max(1000).optional(),
  passingScore: z.number().int().min(0).max(100).optional(),
  timeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
  questions: z.array(questionSchema).min(1).max(50),
});

const updateSchema = z.object({
  title: z.string().min(3).max(140).optional(),
  description: z.string().max(1000).optional(),
  passingScore: z.number().int().min(0).max(100).optional(),
  timeLimitMinutes: z.number().int().min(1).max(600).nullable().optional(),
  questions: z.array(questionSchema).min(1).max(50).optional(),
});

const submitSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selectedIndex: z.number().int().min(0).max(5),
      }),
    )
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

export async function updateQuizHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = parse(updateSchema, req.body);
    const quiz = await quizzesService.updateQuiz(
      req.params.quizId as string,
      actorOf(req),
      body,
    );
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

export async function startAttemptHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await quizzesService.startAttempt(
      actorOf(req),
      req.params.quizId as string,
    );
    // 201 for a fresh attempt, 200 when the open one is handed back.
    res.status(result.created ? 201 : 200).json(quizzesService.startPayload(result));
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
    const body = parse(submitSchema, req.body);
    const attempt = await quizzesService.submitAttempt(
      actorOf(req),
      req.params.quizId as string,
      req.params.attemptId as string,
      body.answers,
    );
    res.json(attempt);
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
