import { Types } from 'mongoose';
import { CourseModel, type CourseDocument } from '../../models/Course';
import { EnrollmentModel, type EnrollmentDocument } from '../../models/Enrollment';
import { LessonModel } from '../../models/Lesson';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { findOrFail, type Actor } from '../courses/courses.service';
import { issueCertificateForCompletion } from '../certificates/certificates.service';

function progressOf(enrollment: EnrollmentDocument, lessonsCount: number) {
  if (lessonsCount === 0) {
    return 0;
  }
  return Math.round((enrollment.completedLessons.length / lessonsCount) * 100);
}

function toPublicEnrollment(
  enrollment: EnrollmentDocument,
  course: CourseDocument,
) {
  return {
    id: enrollment.id as string,
    course: {
      id: course.id as string,
      title: course.title,
      description: course.description,
      lessonsCount: course.lessonsCount,
    },
    completedLessons: enrollment.completedLessons.map((id) => id.toString()),
    passedQuizIds: (enrollment.passedQuizIds ?? []).map((id) => id.toString()),
    progress: progressOf(enrollment, course.lessonsCount),
    enrolledAt: enrollment.createdAt,
  };
}

export async function enroll(actor: Actor, courseId: string) {
  const course = await findOrFail(courseId);

  if (course.status !== 'published') {
    throw new ApiError(404, 'Course not found');
  }

  const existing = await EnrollmentModel.findOne({
    student: new Types.ObjectId(actor.id),
    course: course._id,
  });

  if (existing) {
    throw new ApiError(409, 'You are already enrolled in this course');
  }

  const enrollment = await EnrollmentModel.create({
    student: new Types.ObjectId(actor.id),
    course: course._id,
    completedLessons: [],
  });

  return toPublicEnrollment(enrollment, course);
}

export async function listMyEnrollments(actor: Actor) {
  const enrollments = await EnrollmentModel.find({
    student: new Types.ObjectId(actor.id),
  }).sort({ createdAt: -1 });

  const courses = await CourseModel.find({
    _id: { $in: enrollments.map((enrollment) => enrollment.course) },
  });

  const byId = new Map(courses.map((course) => [course.id as string, course]));

  return enrollments
    .map((enrollment) => {
      const course = byId.get(enrollment.course.toString());
      return course ? toPublicEnrollment(enrollment, course) : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

async function findMyEnrollment(actor: Actor, courseId: string) {
  if (!Types.ObjectId.isValid(courseId)) {
    throw new ApiError(404, 'Course not found');
  }

  const enrollment = await EnrollmentModel.findOne({
    student: new Types.ObjectId(actor.id),
    course: new Types.ObjectId(courseId),
  });

  if (!enrollment) {
    throw new ApiError(404, 'You are not enrolled in this course');
  }

  return enrollment;
}

export async function getMyEnrollment(actor: Actor, courseId: string) {
  const enrollment = await findMyEnrollment(actor, courseId);
  const course = await findOrFail(courseId);
  return toPublicEnrollment(enrollment, course);
}

export async function unenroll(actor: Actor, courseId: string): Promise<void> {
  const enrollment = await findMyEnrollment(actor, courseId);
  await enrollment.deleteOne();
}

export async function setLessonCompletion(
  actor: Actor,
  courseId: string,
  lessonId: string,
  completed: boolean,
) {
  const enrollment = await findMyEnrollment(actor, courseId);

  if (!Types.ObjectId.isValid(lessonId)) {
    throw new ApiError(404, 'Lesson not found');
  }

  const lesson = await LessonModel.findById(lessonId);
  if (!lesson || lesson.course.toString() !== courseId) {
    throw new ApiError(404, 'Lesson not found in this course');
  }

  const update = completed
    ? { $addToSet: { completedLessons: lesson._id } }
    : { $pull: { completedLessons: lesson._id } };

  const updated = await EnrollmentModel.findByIdAndUpdate(
    enrollment._id,
    update,
    { new: true },
  );

  const course = await findOrFail(courseId);
  const current = updated ?? enrollment;

  // Finishing the last lesson is what earns the certificate. The call never
  // throws: a certificate that cannot be issued must not fail the completion.
  if (completed && progressOf(current, course.lessonsCount) === 100) {
    await issueCertificateForCompletion(actor.id, courseId);
  }

  return toPublicEnrollment(current, course);
}

export async function listCourseStudents(courseId: string, actor: Actor) {
  const course = await findOrFail(courseId);

  const isOwner = course.instructor.toString() === actor.id;
  if (actor.role !== 'admin' && !isOwner) {
    throw new ApiError(403, 'You can only see students on your own courses');
  }

  const enrollments = await EnrollmentModel.find({ course: course._id }).sort({
    createdAt: 1,
  });

  const students = await UserModel.find({
    _id: { $in: enrollments.map((enrollment) => enrollment.student) },
  });

  const byId = new Map(students.map((student) => [student.id as string, student]));

  return enrollments.map((enrollment) => {
    const student = byId.get(enrollment.student.toString());
    return {
      student: student
        ? {
            id: student.id as string,
            name: student.name,
            email: student.email,
          }
        : { id: enrollment.student.toString(), name: 'Unknown', email: '' },
      progress: progressOf(enrollment, course.lessonsCount),
      enrolledAt: enrollment.createdAt,
    };
  });
}
