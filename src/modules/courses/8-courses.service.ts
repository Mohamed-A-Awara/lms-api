import { Types } from 'mongoose';
import { CourseModel, type CourseDocument, type CourseStatus } from '../../models/Course';
import { LessonModel } from '../../models/Lesson';
import { ApiError } from '../../middleware/error';
import type { Role } from '../../models/User';

export interface CreateCourseInput {
  title: string;
  description: string;
}

export interface UpdateCourseInput {
  title?: string;
  description?: string;
}

export interface ListCoursesQuery {
  page: number;
  limit: number;
  search?: string;
  mine?: boolean;
}

export interface Actor {
  id: string;
  role: Role;
}

function toPublicCourse(course: CourseDocument) {
  return {
    id: course.id as string,
    title: course.title,
    description: course.description,
    instructor: course.instructor.toString(),
    status: course.status,
    lessonsCount: course.lessonsCount,
    publishedAt: course.publishedAt ?? null,
    createdAt: course.createdAt,
  };
}

export function assertCanManage(course: CourseDocument, actor: Actor): void {
  const isOwner = course.instructor.toString() === actor.id;
  if (actor.role !== 'admin' && !isOwner) {
    throw new ApiError(403, 'You can only manage your own courses');
  }
}

export async function createCourse(
  actor: Actor,
  input: CreateCourseInput,
): Promise<CourseDocument> {
  return CourseModel.create({
    title: input.title,
    description: input.description,
    instructor: new Types.ObjectId(actor.id),
    status: 'draft' as CourseStatus,
  });
}

export async function listCourses(query: ListCoursesQuery, actor?: Actor) {
  const filter: Record<string, unknown> = {};

  if (query.mine) {
    if (!actor) {
      throw new ApiError(401, 'Authentication required');
    }
    filter.instructor = new Types.ObjectId(actor.id);
  } else {
    filter.status = 'published';
  }

  if (query.search) {
    filter.$text = { $search: query.search };
  }

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    CourseModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
    CourseModel.countDocuments(filter),
  ]);

  return {
    items: items.map(toPublicCourse),
    page: query.page,
    limit: query.limit,
    total,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getCourse(id: string, actor?: Actor) {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Course not found');
  }

  const course = await CourseModel.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  const canSeeDraft =
    actor !== undefined &&
    (actor.role === 'admin' || course.instructor.toString() === actor.id);

  if (course.status !== 'published' && !canSeeDraft) {
    throw new ApiError(404, 'Course not found');
  }

  const lessons = await LessonModel.find({ course: course._id })
    .sort({ order: 1 })
    .select('title content order durationMinutes');

  return {
    ...toPublicCourse(course),
    lessons: lessons.map((lesson) => ({
      id: lesson.id as string,
      title: lesson.title,
      content: lesson.content,
      order: lesson.order,
      durationMinutes: lesson.durationMinutes,
    })),
  };
}

export async function updateCourse(
  id: string,
  actor: Actor,
  input: UpdateCourseInput,
) {
  const course = await findOrFail(id);
  assertCanManage(course, actor);

  if (input.title !== undefined) course.title = input.title;
  if (input.description !== undefined) course.description = input.description;
  await course.save();

  return toPublicCourse(course);
}

export async function deleteCourse(id: string, actor: Actor): Promise<void> {
  const course = await findOrFail(id);
  assertCanManage(course, actor);

  await LessonModel.deleteMany({ course: course._id });
  await course.deleteOne();
}

export async function setCourseStatus(
  id: string,
  actor: Actor,
  status: CourseStatus,
) {
  const course = await findOrFail(id);
  assertCanManage(course, actor);

  if (status === 'published' && course.lessonsCount === 0) {
    throw new ApiError(422, 'Add at least one lesson before publishing');
  }

  course.status = status;
  course.publishedAt = status === 'published' ? new Date() : null;
  await course.save();

  return toPublicCourse(course);
}

export async function findOrFail(id: string): Promise<CourseDocument> {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Course not found');
  }
  const course = await CourseModel.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }
  return course;
}
