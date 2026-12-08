import fs from 'node:fs/promises';
import path from 'node:path';
import { Types } from 'mongoose';
import { CourseModel, type CourseDocument } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import {
  AssignmentModel,
  type AssignmentDocument,
} from '../../models/Assignment';
import { SubmissionModel, type SubmissionDocument } from '../../models/Submission';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { findOrFail, type Actor } from '../courses/courses.service';
import { notify } from '../notifications/notifications.service';
import { sendGradePosted, sendNewSubmission } from '../mail/mail.service';

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'assignments');

export async function ensureUploadDir(): Promise<void> {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
}

async function removeStoredFile(storedName: string): Promise<void> {
  try {
    await fs.unlink(path.join(UPLOAD_DIR, storedName));
  } catch {
    // The file is already gone; nothing to clean up.
  }
}

function canManageCourse(course: CourseDocument, actor: Actor): boolean {
  return actor.role === 'admin' || course.instructor.toString() === actor.id;
}

async function isEnrolled(courseId: Types.ObjectId, actor: Actor): Promise<boolean> {
  const enrollment = await EnrollmentModel.findOne({
    student: new Types.ObjectId(actor.id),
    course: courseId,
  });
  return enrollment !== null;
}

function toPublicSubmission(submission: SubmissionDocument, includeFile: boolean) {
  return {
    id: submission.id as string,
    fileName: submission.fileName,
    mimeType: submission.mimeType,
    size: submission.size,
    note: submission.note ?? '',
    grade: submission.grade ?? null,
    feedback: submission.feedback ?? null,
    gradedAt: submission.gradedAt ?? null,
    submittedAt: submission.createdAt,
    ...(includeFile ? { downloadUrl: `/api/submissions/${submission.id as string}/file` } : {}),
  };
}

function toPublicAssignment(
  assignment: AssignmentDocument,
  extra: {
    submission?: SubmissionDocument | null;
    submissionsCount?: number;
    gradedCount?: number;
    showFiles?: boolean;
  } = {},
) {
  return {
    id: assignment.id as string,
    course: assignment.course.toString(),
    title: assignment.title,
    description: assignment.description,
    dueAt: assignment.dueAt,
    maxPoints: assignment.maxPoints,
    createdAt: assignment.createdAt,
    submission: extra.submission
      ? toPublicSubmission(extra.submission, extra.showFiles ?? false)
      : null,
    ...(extra.submissionsCount !== undefined
      ? { submissionsCount: extra.submissionsCount, gradedCount: extra.gradedCount ?? 0 }
      : {}),
  };
}

async function findAssignment(id: string): Promise<AssignmentDocument> {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Assignment not found');
  }
  const assignment = await AssignmentModel.findById(id);
  if (!assignment) {
    throw new ApiError(404, 'Assignment not found');
  }
  return assignment;
}

export interface CreateAssignmentInput {
  title: string;
  description: string;
  dueAt: string;
  maxPoints?: number;
}

export async function createAssignment(
  courseId: string,
  actor: Actor,
  input: CreateAssignmentInput,
) {
  const course = await findOrFail(courseId);
  if (!canManageCourse(course, actor)) {
    throw new ApiError(403, 'You can only add assignments to your own courses');
  }

  const dueAt = new Date(input.dueAt);
  if (Number.isNaN(dueAt.getTime())) {
    throw new ApiError(422, 'dueAt: send a valid date');
  }

  const assignment = await AssignmentModel.create({
    course: course._id,
    title: input.title,
    description: input.description,
    dueAt,
    maxPoints: input.maxPoints ?? 100,
    createdBy: new Types.ObjectId(actor.id),
  });

  const enrolled = await EnrollmentModel.find({ course: course._id }).select('student');
  await notify(
    enrolled.map((enrollment) => enrollment.student),
    'assignment.created',
    {
      assignmentId: assignment.id as string,
      courseId: course.id as string,
      courseTitle: course.title,
      title: assignment.title,
      dueAt: assignment.dueAt,
    },
  );

  return toPublicAssignment(assignment, { submissionsCount: 0, gradedCount: 0 });
}

export async function listCourseAssignments(courseId: string, actor: Actor) {
  const course = await findOrFail(courseId);
  const manages = canManageCourse(course, actor);
  const enrolled = manages ? false : await isEnrolled(course._id, actor);

  if (!manages && !enrolled && course.status !== 'published') {
    throw new ApiError(404, 'Course not found');
  }

  const assignments = await AssignmentModel.find({ course: course._id }).sort({
    dueAt: 1,
  });

  if (manages) {
    const counts = await SubmissionModel.aggregate<{
      _id: Types.ObjectId;
      total: number;
      graded: number;
    }>([
      { $match: { assignment: { $in: assignments.map((item) => item._id) } } },
      {
        $group: {
          _id: '$assignment',
          total: { $sum: 1 },
          graded: { $sum: { $cond: [{ $ne: ['$gradedAt', null] }, 1, 0] } },
        },
      },
    ]);
    const byId = new Map(counts.map((row) => [row._id.toString(), row]));

    return assignments.map((assignment) => {
      const row = byId.get(assignment.id as string);
      return toPublicAssignment(assignment, {
        submissionsCount: row?.total ?? 0,
        gradedCount: row?.graded ?? 0,
      });
    });
  }

  const mine = await SubmissionModel.find({
    assignment: { $in: assignments.map((assignment) => assignment._id) },
    student: new Types.ObjectId(actor.id),
  });
  const byAssignment = new Map(mine.map((sub) => [sub.assignment.toString(), sub]));

  return assignments.map((assignment) =>
    toPublicAssignment(assignment, {
      submission: byAssignment.get(assignment.id as string) ?? null,
      showFiles: true,
    }),
  );
}

export async function listMyAssignments(actor: Actor) {
  const enrollments = await EnrollmentModel.find({
    student: new Types.ObjectId(actor.id),
  });
  if (enrollments.length === 0) {
    return [];
  }

  const assignments = await AssignmentModel.find({
    course: { $in: enrollments.map((enrollment) => enrollment.course) },
  }).sort({ dueAt: 1 });

  const courses = await CourseModel.find({
    _id: { $in: assignments.map((assignment) => assignment.course) },
  });
  const courseById = new Map(courses.map((course) => [course.id as string, course]));

  const mine = await SubmissionModel.find({
    assignment: { $in: assignments.map((assignment) => assignment._id) },
    student: new Types.ObjectId(actor.id),
  });
  const byAssignment = new Map(mine.map((sub) => [sub.assignment.toString(), sub]));

  return assignments.map((assignment) => {
    const course = courseById.get(assignment.course.toString());
    return {
      ...toPublicAssignment(assignment, {
        submission: byAssignment.get(assignment.id as string) ?? null,
        showFiles: true,
      }),
      courseTitle: course?.title ?? '',
    };
  });
}

export async function getAssignment(id: string, actor: Actor) {
  const assignment = await findAssignment(id);
  const course = await findOrFail(assignment.course.toString());
  const manages = canManageCourse(course, actor);

  if (!manages) {
    const enrolled = await isEnrolled(course._id, actor);
    if (!enrolled) {
      throw new ApiError(403, 'Enroll in this course to see its assignments');
    }
  }

  const submission = manages
    ? null
    : await SubmissionModel.findOne({
        assignment: assignment._id,
        student: new Types.ObjectId(actor.id),
      });

  return toPublicAssignment(assignment, { submission, showFiles: !manages });
}

export async function updateAssignment(
  id: string,
  actor: Actor,
  input: Partial<CreateAssignmentInput>,
) {
  const assignment = await findAssignment(id);
  const course = await findOrFail(assignment.course.toString());
  if (!canManageCourse(course, actor)) {
    throw new ApiError(403, 'You can only edit assignments on your own courses');
  }

  if (input.title !== undefined) assignment.title = input.title;
  if (input.description !== undefined) assignment.description = input.description;
  if (input.maxPoints !== undefined) assignment.maxPoints = input.maxPoints;
  if (input.dueAt !== undefined) {
    const dueAt = new Date(input.dueAt);
    if (Number.isNaN(dueAt.getTime())) {
      throw new ApiError(422, 'dueAt: send a valid date');
    }
    assignment.dueAt = dueAt;
  }
  await assignment.save();

  return toPublicAssignment(assignment);
}

export async function deleteAssignment(id: string, actor: Actor): Promise<void> {
  const assignment = await findAssignment(id);
  const course = await findOrFail(assignment.course.toString());
  if (!canManageCourse(course, actor)) {
    throw new ApiError(403, 'You can only delete assignments on your own courses');
  }

  const submissions = await SubmissionModel.find({ assignment: assignment._id });
  await Promise.all(submissions.map((sub) => removeStoredFile(sub.storedName)));
  await SubmissionModel.deleteMany({ assignment: assignment._id });
  await assignment.deleteOne();
}

export interface UploadedFileInfo {
  originalname: string;
  mimetype: string;
  size: number;
  filename: string;
}

export async function submitAssignment(
  id: string,
  actor: Actor,
  file: UploadedFileInfo | undefined,
  note?: string,
) {
  const assignment = await findAssignment(id);
  const course = await findOrFail(assignment.course.toString());

  const enrolled = await isEnrolled(course._id, actor);
  if (!enrolled) {
    throw new ApiError(403, 'Enroll in this course to submit work');
  }
  if (!file) {
    throw new ApiError(422, 'file: attach a file to submit');
  }

  const existing = await SubmissionModel.findOne({
    assignment: assignment._id,
    student: new Types.ObjectId(actor.id),
  });

  let submission: SubmissionDocument;

  if (existing) {
    await removeStoredFile(existing.storedName);
    existing.fileName = file.originalname;
    existing.mimeType = file.mimetype;
    existing.size = file.size;
    existing.storedName = file.filename;
    existing.note = note ?? existing.note ?? '';
    existing.grade = null;
    existing.feedback = null;
    existing.gradedAt = null;
    await existing.save();
    submission = existing;
  } else {
    submission = await SubmissionModel.create({
      assignment: assignment._id,
      student: new Types.ObjectId(actor.id),
      fileName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      storedName: file.filename,
      note: note ?? '',
    });
  }

  await announceSubmission(assignment, course, submission, actor);

  return toPublicSubmission(submission, true);
}

/** Tell the course owner that work arrived, in the app and by mail. */
async function announceSubmission(
  assignment: AssignmentDocument,
  course: CourseDocument,
  submission: SubmissionDocument,
  actor: Actor,
): Promise<void> {
  const [student, instructor] = await Promise.all([
    UserModel.findById(actor.id),
    UserModel.findById(course.instructor),
  ]);
  const studentName = student?.name ?? 'A student';

  await notify([course.instructor], 'submission.received', {
    assignmentId: assignment.id as string,
    courseId: course.id as string,
    assignmentTitle: assignment.title,
    studentName,
    fileName: submission.fileName,
  });

  if (instructor) {
    sendNewSubmission({
      to: instructor.email,
      instructorName: instructor.name,
      studentName,
      courseTitle: course.title,
      assignmentTitle: assignment.title,
      fileName: submission.fileName,
    });
  }
}

export async function listSubmissions(id: string, actor: Actor) {
  const assignment = await findAssignment(id);
  const course = await findOrFail(assignment.course.toString());
  if (!canManageCourse(course, actor)) {
    throw new ApiError(403, 'You can only see submissions on your own courses');
  }

  const submissions = await SubmissionModel.find({ assignment: assignment._id }).sort({
    createdAt: 1,
  });
  const students = await UserModel.find({
    _id: { $in: submissions.map((submission) => submission.student) },
  });
  const byId = new Map(students.map((student) => [student.id as string, student]));

  return submissions.map((submission) => {
    const student = byId.get(submission.student.toString());
    return {
      ...toPublicSubmission(submission, true),
      student: student
        ? { id: student.id as string, name: student.name, email: student.email }
        : { id: submission.student.toString(), name: 'Unknown', email: '' },
    };
  });
}

export async function gradeSubmission(
  submissionId: string,
  actor: Actor,
  input: { grade: number; feedback?: string },
) {
  if (!Types.ObjectId.isValid(submissionId)) {
    throw new ApiError(404, 'Submission not found');
  }
  const submission = await SubmissionModel.findById(submissionId);
  if (!submission) {
    throw new ApiError(404, 'Submission not found');
  }

  const assignment = await findAssignment(submission.assignment.toString());
  const course = await findOrFail(assignment.course.toString());
  if (!canManageCourse(course, actor)) {
    throw new ApiError(403, 'You can only grade submissions on your own courses');
  }
  if (input.grade > assignment.maxPoints) {
    throw new ApiError(422, `grade: the maximum for this assignment is ${assignment.maxPoints}`);
  }

  submission.grade = input.grade;
  submission.feedback = input.feedback ?? null;
  submission.gradedAt = new Date();
  await submission.save();

  await notify([submission.student], 'submission.graded', {
    assignmentId: assignment.id as string,
    assignmentTitle: assignment.title,
    grade: submission.grade,
    maxPoints: assignment.maxPoints,
    feedback: submission.feedback ?? null,
  });

  const student = await UserModel.findById(submission.student);
  if (student) {
    sendGradePosted({
      to: student.email,
      studentName: student.name,
      courseTitle: course.title,
      assignmentTitle: assignment.title,
      grade: input.grade,
      maxPoints: assignment.maxPoints,
      feedback: submission.feedback ?? null,
    });
  }

  return toPublicSubmission(submission, true);
}

export async function findSubmissionFile(
  submissionId: string,
  actor: Actor,
): Promise<{ absolutePath: string; fileName: string; mimeType: string }> {
  if (!Types.ObjectId.isValid(submissionId)) {
    throw new ApiError(404, 'Submission not found');
  }
  const submission = await SubmissionModel.findById(submissionId);
  if (!submission) {
    throw new ApiError(404, 'Submission not found');
  }

  const assignment = await findAssignment(submission.assignment.toString());
  const course = await findOrFail(assignment.course.toString());
  const isOwner = submission.student.toString() === actor.id;
  if (!isOwner && !canManageCourse(course, actor)) {
    throw new ApiError(403, 'You cannot open this file');
  }

  return {
    absolutePath: path.join(UPLOAD_DIR, submission.storedName),
    fileName: submission.fileName,
    mimeType: submission.mimeType,
  };
}
