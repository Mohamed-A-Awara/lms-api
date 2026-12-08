import { Types } from 'mongoose';
import { CourseModel } from '../../models/Course';
import { LessonModel, type LessonDocument } from '../../models/Lesson';
import { ApiError } from '../../middleware/error';
import { assertCanManage, findOrFail, type Actor } from '../courses/courses.service';

export interface CreateLessonInput {
  title: string;
  content: string;
  order?: number;
  durationMinutes?: number;
}

export interface UpdateLessonInput {
  title?: string;
  content?: string;
  order?: number;
  durationMinutes?: number;
}

function toPublicLesson(lesson: LessonDocument) {
  return {
    id: lesson.id as string,
    course: lesson.course.toString(),
    title: lesson.title,
    content: lesson.content,
    order: lesson.order,
    durationMinutes: lesson.durationMinutes,
  };
}

export async function addLesson(
  courseId: string,
  actor: Actor,
  input: CreateLessonInput,
) {
  const course = await findOrFail(courseId);
  assertCanManage(course, actor);

  const order = input.order ?? course.lessonsCount + 1;

  const existing = await LessonModel.findOne({ course: course._id, order });
  if (existing) {
    throw new ApiError(409, `Lesson number ${order} already exists in this course`);
  }

  const lesson = await LessonModel.create({
    course: new Types.ObjectId(course.id as string),
    title: input.title,
    content: input.content,
    order,
    durationMinutes: input.durationMinutes ?? 0,
  });

  await CourseModel.findByIdAndUpdate(course._id, { $inc: { lessonsCount: 1 } });

  return toPublicLesson(lesson);
}

async function findLessonForActor(lessonId: string, actor: Actor) {
  if (!Types.ObjectId.isValid(lessonId)) {
    throw new ApiError(404, 'Lesson not found');
  }

  const lesson = await LessonModel.findById(lessonId);
  if (!lesson) {
    throw new ApiError(404, 'Lesson not found');
  }

  const course = await findOrFail(lesson.course.toString());
  assertCanManage(course, actor);

  return lesson;
}

export async function updateLesson(
  lessonId: string,
  actor: Actor,
  input: UpdateLessonInput,
) {
  const lesson = await findLessonForActor(lessonId, actor);

  if (input.order !== undefined && input.order !== lesson.order) {
    const clash = await LessonModel.findOne({
      course: lesson.course,
      order: input.order,
      _id: { $ne: lesson._id },
    });
    if (clash) {
      throw new ApiError(409, `Lesson number ${input.order} is already taken`);
    }
    lesson.order = input.order;
  }

  if (input.title !== undefined) lesson.title = input.title;
  if (input.content !== undefined) lesson.content = input.content;
  if (input.durationMinutes !== undefined) {
    lesson.durationMinutes = input.durationMinutes;
  }

  await lesson.save();
  return toPublicLesson(lesson);
}

export async function deleteLesson(lessonId: string, actor: Actor): Promise<void> {
  const lesson = await findLessonForActor(lessonId, actor);

  await lesson.deleteOne();
  await CourseModel.findByIdAndUpdate(lesson.course, { $inc: { lessonsCount: -1 } });
}
