import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../../models/User';
import * as enrollmentsService from './enrollments.service';

function actorOf(req: Request) {
  return { id: req.user!.id, role: req.user!.role as Role };
}

export async function enrollHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const enrollment = await enrollmentsService.enroll(
      actorOf(req),
      req.params.id as string,
    );
    res.status(201).json(enrollment);
  } catch (error) {
    next(error);
  }
}

export async function myEnrollmentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const enrollments = await enrollmentsService.listMyEnrollments(actorOf(req));
    res.json(enrollments);
  } catch (error) {
    next(error);
  }
}

export async function myEnrollmentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const enrollment = await enrollmentsService.getMyEnrollment(
      actorOf(req),
      req.params.courseId as string,
    );
    res.json(enrollment);
  } catch (error) {
    next(error);
  }
}

export async function unenrollHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await enrollmentsService.unenroll(actorOf(req), req.params.courseId as string);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function completeLessonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const enrollment = await enrollmentsService.setLessonCompletion(
      actorOf(req),
      req.params.id as string,
      req.params.lessonId as string,
      true,
    );
    res.json(enrollment);
  } catch (error) {
    next(error);
  }
}

export async function uncompleteLessonHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const enrollment = await enrollmentsService.setLessonCompletion(
      actorOf(req),
      req.params.id as string,
      req.params.lessonId as string,
      false,
    );
    res.json(enrollment);
  } catch (error) {
    next(error);
  }
}

export async function courseStudentsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const students = await enrollmentsService.listCourseStudents(
      req.params.id as string,
      actorOf(req),
    );
    res.json(students);
  } catch (error) {
    next(error);
  }
}
