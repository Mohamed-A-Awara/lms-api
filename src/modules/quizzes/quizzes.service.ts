import { Types } from 'mongoose';
import { CourseModel } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import {
  QuizModel,
  type QuestionType,
  type QuizDocument,
  type QuizQuestion,
} from '../../models/Quiz';
import { QuizAttemptModel, type QuizAttemptDocument } from '../../models/QuizAttempt';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { assertCanManage, findOrFail, type Actor } from '../courses/courses.service';

export interface QuestionInput {
  type?: QuestionType;
  prompt?: string;
  /** Older clients call the prompt "text"; both are accepted. */
  text?: string;
  options?: string[];
  correctIndex: number;
  points?: number;
}

export interface CreateQuizInput {
  title: string;
  description?: string;
  passingScore?: number;
  timeLimitMinutes?: number | null;
  questions: QuestionInput[];
}

export interface UpdateQuizInput {
  title?: string;
  description?: string;
  passingScore?: number;
  timeLimitMinutes?: number | null;
  questions?: QuestionInput[];
}

export interface SubmittedAnswer {
  questionId: string;
  selectedIndex: number;
}

/** What a student is allowed to see: never correctIndex, never points. */
export function toStudentQuiz(quiz: QuizDocument) {
  return {
    id: quiz.id as string,
    courseId: quiz.course.toString(),
    title: quiz.title,
    passingScore: quiz.passingScore,
    timeLimitMinutes: quiz.timeLimitMinutes ?? null,
    questions: quiz.questions.map((question: QuizQuestion) => ({
      id: question._id?.toString() ?? '',
      type: question.type ?? 'multiple-choice',
      prompt: question.prompt,
      options: question.options,
    })),
  };
}

/** The owner's view: the whole quiz, correct answers included. */
export function toStaffQuiz(quiz: QuizDocument) {
  return {
    id: quiz.id as string,
    courseId: quiz.course.toString(),
    title: quiz.title,
    description: quiz.description,
    passingScore: quiz.passingScore,
    timeLimitMinutes: quiz.timeLimitMinutes ?? null,
    questionsCount: quiz.questions.length,
    questions: quiz.questions.map((question: QuizQuestion) => ({
      id: question._id?.toString() ?? '',
      type: question.type ?? 'multiple-choice',
      prompt: question.prompt,
      options: question.options,
      correctIndex: question.correctIndex,
      points: question.points,
    })),
    createdAt: quiz.createdAt,
  };
}

export function toQuizSummary(quiz: QuizDocument) {
  return {
    id: quiz.id as string,
    title: quiz.title,
    passingScore: quiz.passingScore,
    timeLimitMinutes: quiz.timeLimitMinutes ?? null,
    questionsCount: quiz.questions.length,
  };
}

function toPublicAttempt(attempt: QuizAttemptDocument) {
  return {
    id: attempt.id as string,
    quizId: attempt.quiz.toString(),
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt ?? null,
    submittedAt: attempt.submittedAt ?? null,
    score: attempt.score,
    totalPoints: attempt.totalPoints,
    percentage: attempt.percentage,
    passed: attempt.passed,
    expired: attempt.expired,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

function normalizeQuestions(input: QuestionInput[]): QuizQuestion[] {
  return input.map((question, index) => {
    const type: QuestionType = question.type ?? 'multiple-choice';
    const prompt = (question.prompt ?? question.text ?? '').trim();

    if (prompt.length < 3) {
      throw new ApiError(422, `questions.${index}.prompt is required`);
    }

    // A true-false question is a two-option question, so the client may leave
    // the options out and the server writes the two it means.
    const options =
      question.options ?? (type === 'true-false' ? ['True', 'False'] : undefined);

    if (!options) {
      throw new ApiError(422, `questions.${index}.options is required`);
    }
    if (type === 'true-false' && options.length !== 2) {
      throw new ApiError(
        422,
        `questions.${index} is true-false, so it needs exactly two options`,
      );
    }
    if (options.length < 2 || options.length > 6) {
      throw new ApiError(
        422,
        `questions.${index}.options must hold between 2 and 6 answers`,
      );
    }
    if (question.correctIndex >= options.length) {
      throw new ApiError(
        422,
        `questions.${index}.correctIndex points at an option that does not exist`,
      );
    }

    return {
      type,
      prompt,
      options: options.map((option) => option.trim()),
      correctIndex: question.correctIndex,
      points: question.points ?? 1,
    };
  });
}

async function assertEnrolled(studentId: string, courseId: Types.ObjectId): Promise<void> {
  const enrollment = await EnrollmentModel.findOne({
    student: new Types.ObjectId(studentId),
    course: courseId,
  });

  if (!enrollment) {
    throw new ApiError(403, 'Enroll in the course before taking its quizzes');
  }
}

function canSeeAnswers(course: { instructor: Types.ObjectId }, actor: Actor): boolean {
  return actor.role === 'admin' || course.instructor.toString() === actor.id;
}

async function findQuizOrFail(quizId: string): Promise<QuizDocument> {
  if (!Types.ObjectId.isValid(quizId)) {
    throw new ApiError(404, 'Quiz not found');
  }
  const quiz = await QuizModel.findById(quizId);
  if (!quiz) {
    throw new ApiError(404, 'Quiz not found');
  }
  return quiz;
}

/** The course owner or an admin, for writing the quiz and reading every attempt. */
async function findQuizForManager(quizId: string, actor: Actor) {
  const quiz = await findQuizOrFail(quizId);
  const course = await findOrFail(quiz.course.toString());
  assertCanManage(course, actor);
  return { quiz, course };
}

/** A reader: staff see the answers, an enrolled student sees the quiz without them. */
async function findQuizForReader(quizId: string, actor: Actor) {
  const quiz = await findQuizOrFail(quizId);
  const course = await findOrFail(quiz.course.toString());
  const reveal = canSeeAnswers(course, actor);

  if (!reveal) {
    if (course.status !== 'published') {
      throw new ApiError(404, 'Quiz not found');
    }
    await assertEnrolled(actor.id, course._id);
  }

  return { quiz, course, reveal };
}

export async function createQuiz(
  courseId: string,
  actor: Actor,
  input: CreateQuizInput,
) {
  const course = await findOrFail(courseId);
  assertCanManage(course, actor);

  const quiz = await QuizModel.create({
    course: course._id,
    title: input.title,
    description: input.description ?? '',
    passingScore: input.passingScore ?? 60,
    timeLimitMinutes: input.timeLimitMinutes ?? null,
    questions: normalizeQuestions(input.questions),
  });

  return toStaffQuiz(quiz);
}

export async function updateQuiz(
  quizId: string,
  actor: Actor,
  input: UpdateQuizInput,
) {
  const { quiz } = await findQuizForManager(quizId, actor);

  if (input.title !== undefined) quiz.title = input.title;
  if (input.description !== undefined) quiz.description = input.description;
  if (input.passingScore !== undefined) quiz.passingScore = input.passingScore;
  if (input.timeLimitMinutes !== undefined) {
    quiz.timeLimitMinutes = input.timeLimitMinutes;
  }

  let questionsChanged = false;
  if (input.questions !== undefined) {
    quiz.questions = normalizeQuestions(input.questions);
    questionsChanged = true;
  }

  await quiz.save();

  // An open attempt holds no answers yet and would be graded against questions
  // that no longer exist, so it is dropped and the student starts again.
  if (questionsChanged) {
    await QuizAttemptModel.deleteMany({ quiz: quiz._id, submittedAt: null });
  }

  return toStaffQuiz(quiz);
}

export async function listCourseQuizzes(courseId: string, actor: Actor) {
  const course = await findOrFail(courseId);
  const reveal = canSeeAnswers(course, actor);

  if (!reveal) {
    if (course.status !== 'published') {
      throw new ApiError(404, 'Course not found');
    }
    await assertEnrolled(actor.id, course._id);
  }

  const quizzes = await QuizModel.find({ course: course._id }).sort({ createdAt: 1 });
  return quizzes.map(toQuizSummary);
}

export async function getQuiz(quizId: string, actor: Actor) {
  const { quiz, reveal } = await findQuizForReader(quizId, actor);
  return reveal ? toStaffQuiz(quiz) : toStudentQuiz(quiz);
}

export async function deleteQuiz(quizId: string, actor: Actor): Promise<void> {
  const { quiz } = await findQuizForManager(quizId, actor);

  await QuizAttemptModel.deleteMany({ quiz: quiz._id });
  // A deleted quiz cannot stay on a student's record as a pass.
  await EnrollmentModel.updateMany(
    { passedQuizIds: quiz._id },
    { $pull: { passedQuizIds: quiz._id } },
  );
  await quiz.deleteOne();
}

function isExpired(attempt: QuizAttemptDocument, now = Date.now()): boolean {
  return attempt.expiresAt !== null && attempt.expiresAt.getTime() <= now;
}

async function recordPass(attempt: QuizAttemptDocument): Promise<void> {
  try {
    await EnrollmentModel.updateOne(
      { student: attempt.student, course: attempt.course },
      { $addToSet: { passedQuizIds: attempt.quiz } },
    );
  } catch (error) {
    // The attempt is already stored; a missing flag must not fail the submit.
    // eslint-disable-next-line no-console
    console.error('Failed to record a quiz pass on the enrollment', error);
  }
}

async function gradeAttempt(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
  answers: SubmittedAnswer[],
  outcome: { expired: boolean; submittedAt: Date },
) {
  const byId = new Map<string, QuizQuestion>();
  quiz.questions.forEach((question) => {
    byId.set(question._id?.toString() ?? '', question);
  });

  for (const answer of answers) {
    if (!byId.has(answer.questionId)) {
      throw new ApiError(422, `Unknown question in this quiz: ${answer.questionId}`);
    }
  }

  let score = 0;
  let totalPoints = 0;

  const review = quiz.questions.map((question) => {
    totalPoints += question.points;
    const questionId = question._id?.toString() ?? '';
    const given = answers.find((answer) => answer.questionId === questionId);
    const selectedIndex = given ? given.selectedIndex : -1;
    const correct = selectedIndex === question.correctIndex;
    if (correct) {
      score += question.points;
    }
    return {
      questionId,
      selectedIndex,
      correctIndex: question.correctIndex,
      correct,
    };
  });

  const percentage = totalPoints === 0 ? 0 : Math.round((score / totalPoints) * 100);
  const passed = percentage >= quiz.passingScore;

  attempt.answers = answers.map((answer) => ({
    questionId: new Types.ObjectId(answer.questionId),
    selectedIndex: answer.selectedIndex,
  }));
  attempt.score = score;
  attempt.totalPoints = totalPoints;
  attempt.percentage = percentage;
  attempt.passed = passed;
  attempt.expired = outcome.expired;
  attempt.submittedAt = outcome.submittedAt;
  await attempt.save();

  if (passed) {
    await recordPass(attempt);
  }

  return {
    id: attempt.id as string,
    score,
    totalPoints,
    percentage,
    passed,
    submittedAt: outcome.submittedAt,
    expired: outcome.expired,
    review,
  };
}

/** An attempt whose time ran out is graded as submitted, with whatever it holds. */
async function closeExpiredAttempt(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
): Promise<void> {
  await gradeAttempt(attempt, quiz, [], {
    expired: true,
    submittedAt: attempt.expiresAt ?? new Date(),
  });
}

export interface StartAttemptResult {
  created: boolean;
  attempt: QuizAttemptDocument;
}

export async function startAttempt(
  actor: Actor,
  quizId: string,
): Promise<StartAttemptResult> {
  const { quiz, course, reveal } = await findQuizForReader(quizId, actor);

  if (reveal) {
    throw new ApiError(403, 'Only enrolled students take quizzes');
  }

  const student = new Types.ObjectId(actor.id);

  const open = await QuizAttemptModel.findOne({
    quiz: quiz._id,
    student,
    submittedAt: null,
  });

  if (open) {
    if (!isExpired(open)) {
      return { created: false, attempt: open };
    }
    // The clock ran out on it: it is graded now, and a fresh attempt follows.
    await closeExpiredAttempt(open, quiz);
  }

  const startedAt = new Date();
  const timeLimit = quiz.timeLimitMinutes ?? null;
  const expiresAt =
    timeLimit === null ? null : new Date(startedAt.getTime() + timeLimit * 60_000);

  try {
    const attempt = await QuizAttemptModel.create({
      quiz: quiz._id,
      course: course._id,
      student,
      answers: [],
      startedAt,
      expiresAt,
      submittedAt: null,
    });
    return { created: true, attempt };
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    // A parallel start won the race for the one open attempt.
    const raced = await QuizAttemptModel.findOne({
      quiz: quiz._id,
      student,
      submittedAt: null,
    });
    if (raced) {
      return { created: false, attempt: raced };
    }
    throw error;
  }
}

export async function submitAttempt(
  actor: Actor,
  quizId: string,
  attemptId: string,
  answers: SubmittedAnswer[],
) {
  const { quiz, reveal } = await findQuizForReader(quizId, actor);

  if (reveal) {
    throw new ApiError(403, 'Only enrolled students submit attempts');
  }

  if (!Types.ObjectId.isValid(attemptId)) {
    throw new ApiError(404, 'Attempt not found');
  }

  const attempt = await QuizAttemptModel.findOne({
    _id: new Types.ObjectId(attemptId),
    quiz: quiz._id,
    student: new Types.ObjectId(actor.id),
  });

  if (!attempt) {
    throw new ApiError(404, 'Attempt not found');
  }
  if (attempt.submittedAt !== null) {
    throw new ApiError(409, 'This attempt was already submitted');
  }

  // A late submit is still graded rather than refused: the student answered,
  // and the result says the time had run out.
  return gradeAttempt(attempt, quiz, answers, {
    expired: isExpired(attempt),
    submittedAt: new Date(),
  });
}

export function startPayload(result: StartAttemptResult) {
  return {
    id: result.attempt.id as string,
    quizId: result.attempt.quiz.toString(),
    startedAt: result.attempt.startedAt,
    expiresAt: result.attempt.expiresAt ?? null,
    answers: result.attempt.answers.map((answer) => ({
      questionId: answer.questionId.toString(),
      selectedIndex: answer.selectedIndex,
    })),
  };
}

export async function listMyAttempts(actor: Actor, quizId: string) {
  const { quiz } = await findQuizForReader(quizId, actor);

  const attempts = await QuizAttemptModel.find({
    quiz: quiz._id,
    student: new Types.ObjectId(actor.id),
  }).sort({ startedAt: -1 });

  return attempts.map(toPublicAttempt);
}

export async function listQuizAttempts(quizId: string, actor: Actor) {
  const { quiz } = await findQuizForManager(quizId, actor);

  const attempts = await QuizAttemptModel.find({ quiz: quiz._id }).sort({
    startedAt: -1,
  });

  const students = await UserModel.find({
    _id: { $in: attempts.map((attempt) => attempt.student) },
  });
  const byId = new Map(students.map((student) => [student.id as string, student]));

  return attempts.map((attempt) => {
    const student = byId.get(attempt.student.toString());
    return {
      ...toPublicAttempt(attempt),
      student: student
        ? { id: student.id as string, name: student.name, email: student.email }
        : { id: attempt.student.toString(), name: 'Unknown', email: '' },
    };
  });
}

export async function courseQuizStats(courseId: string, actor: Actor) {
  const course = await CourseModel.findById(courseId);
  if (!course) {
    throw new ApiError(404, 'Course not found');
  }
  assertCanManage(course, actor);

  const quizzes = await QuizModel.find({ course: course._id });
  const attempts = await QuizAttemptModel.find({
    course: course._id,
    submittedAt: { $ne: null },
  });

  const average =
    attempts.length === 0
      ? 0
      : Math.round(
          attempts.reduce((sum, attempt) => sum + attempt.percentage, 0) /
            attempts.length,
        );

  return {
    quizzes: quizzes.length,
    attempts: attempts.length,
    averagePercentage: average,
    passed: attempts.filter((attempt) => attempt.passed).length,
  };
}
