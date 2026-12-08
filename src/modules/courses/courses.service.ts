import { Types } from 'mongoose';
import { CourseModel, type CourseDocument, type CourseStatus } from '../../models/Course';
import { LessonModel } from '../../models/Lesson';
import { ApiError } from '../../middleware/error';
import type { Role } from '../../models/User';

export interface CreateCourseInput {
  title: string;
  description: string;
  price?: number;
  currency?: string;
}

export interface UpdateCourseInput {
  title?: string;
  description?: string;
  price?: number;
  currency?: string;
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

function instructorNameOf(course: CourseDocument): string {
  const ref = course.instructor as unknown as { name?: unknown } | Types.ObjectId;
  if (ref && typeof ref === 'object' && 'name' in ref) {
    const name = (ref as { name?: unknown }).name;
    return typeof name === 'string' ? name : '';
  }
  return '';
}

function instructorIdOf(course: CourseDocument): string {
  const ref = course.instructor as unknown as { _id?: unknown } | Types.ObjectId;
  if (ref && typeof ref === 'object' && '_id' in ref) {
    return String((ref as { _id?: unknown })._id);
  }
  return String(ref);
}

export function toPublicCourse(course: CourseDocument) {
  return {
    id: course.id as string,
    title: course.title,
    description: course.description,
    instructor: instructorIdOf(course),
    instructorName: instructorNameOf(course),
    status: course.status,
    lessonsCount: course.lessonsCount,
    price: course.price,
    currency: course.currency,
    publishedAt: course.publishedAt ?? null,
    createdAt: course.createdAt,
  };
}

export function assertCanManage(course: CourseDocument, actor: Actor): void {
  const isOwner = instructorIdOf(course) === actor.id;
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
    price: input.price ?? 0,
    currency: input.currency ?? 'EGP',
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
    CourseModel.find(filter)
      .populate('instructor', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit),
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

  const course = await CourseModel.findById(id).populate('instructor', 'name');
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }

  const canSeeDraft =
    actor !== undefined &&
    (actor.role === 'admin' || instructorIdOf(course) === actor.id);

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
  if (input.price !== undefined) course.price = input.price;
  if (input.currency !== undefined) course.currency = input.currency;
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
  // Deliberately not populated: callers compare course.instructor with an id.
  const course = await CourseModel.findById(id);
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }
  return course;
}
