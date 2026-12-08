import { Types } from 'mongoose';
import { CourseModel } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import { QuizModel, type QuizDocument, type QuizQuestion } from '../../models/Quiz';
import { QuizAttemptModel, type QuizAttemptDocument } from '../../models/QuizAttempt';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { assertCanManage, findOrFail, type Actor } from '../courses/courses.service';

export interface CreateQuizInput {
  title: string;
  description?: string;
  passingScore?: number;
  questions: {
    text: string;
    options: string[];
    correctIndex: number;
    points?: number;
  }[];
}

function validateQuestions(questions: CreateQuizInput['questions']): void {
  questions.forEach((question, index) => {
    if (question.correctIndex >= question.options.length) {
      throw new ApiError(
        422,
        `questions.${index}.correctIndex points at an option that does not exist`,
      );
    }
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

/** Students never receive correctIndex. Instructors and admins do. */
function toPublicQuiz(quiz: QuizDocument, revealAnswers: boolean) {
  return {
    id: quiz.id as string,
    course: quiz.course.toString(),
    title: quiz.title,
    description: quiz.description,
    passingScore: quiz.passingScore,
    questionsCount: quiz.questions.length,
    questions: quiz.questions.map((question: QuizQuestion) => ({
      id: question._id?.toString() ?? '',
      text: question.text,
      options: question.options,
      points: question.points,
      ...(revealAnswers ? { correctIndex: question.correctIndex } : {}),
    })),
  };
}

export async function createQuiz(
  courseId: string,
  actor: Actor,
  input: CreateQuizInput,
) {
  const course = await findOrFail(courseId);
  assertCanManage(course, actor);
  validateQuestions(input.questions);

  const quiz = await QuizModel.create({
    course: course._id,
    title: input.title,
    description: input.description ?? '',
    passingScore: input.passingScore ?? 60,
    questions: input.questions.map((question) => ({
      text: question.text,
      options: question.options,
      correctIndex: question.correctIndex,
      points: question.points ?? 1,
    })),
  });

  return toPublicQuiz(quiz, true);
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
  return quizzes.map((quiz) => toPublicQuiz(quiz, reveal));
}

async function findQuizForActor(quizId: string, actor: Actor) {
  if (!Types.ObjectId.isValid(quizId)) {
    throw new ApiError(404, 'Quiz not found');
  }

  const quiz = await QuizModel.findById(quizId);
  if (!quiz) {
    throw new ApiError(404, 'Quiz not found');
  }

  const course = await findOrFail(quiz.course.toString());
  const reveal = canSeeAnswers(course, actor);

  if (!reveal) {
    await assertEnrolled(actor.id, course._id);
  }

  return { quiz, course, reveal };
}

export async function getQuiz(quizId: string, actor: Actor) {
  const { quiz, reveal } = await findQuizForActor(quizId, actor);
  return toPublicQuiz(quiz, reveal);
}

export async function deleteQuiz(quizId: string, actor: Actor): Promise<void> {
  const { quiz, course } = await findQuizForActor(quizId, actor);
  assertCanManage(course, actor);

  await QuizAttemptModel.deleteMany({ quiz: quiz._id });
  await quiz.deleteOne();
}

export async function submitAttempt(
  actor: Actor,
  quizId: string,
  answers: { questionId: string; selectedIndex: number }[],
) {
  const { quiz, course, reveal } = await findQuizForActor(quizId, actor);

  if (reveal) {
    throw new ApiError(403, 'Only enrolled students submit attempts');
  }

  const byId = new Map(
    quiz.questions.map((question) => [question._id?.toString() ?? '', question]),
  );

  let score = 0;
  let totalPoints = 0;

  const graded = quiz.questions.map((question) => {
    totalPoints += question.points;
    const answer = answers.find(
      (item) => item.questionId === question._id?.toString(),
    );
    const selectedIndex = answer?.selectedIndex ?? -1;
    const correct = selectedIndex === question.correctIndex;
    if (correct) {
      score += question.points;
    }
    return {
      questionId: question._id?.toString() ?? '',
      selectedIndex,
      correct,
      correctIndex: question.correctIndex,
    };
  });

  for (const answer of answers) {
    if (!byId.has(answer.questionId)) {
      throw new ApiError(422, `Unknown question in this quiz: ${answer.questionId}`);
    }
  }

  const percentage = totalPoints === 0 ? 0 : Math.round((score / totalPoints) * 100);
  const passed = percentage >= quiz.passingScore;

  const attempt = await QuizAttemptModel.create({
    quiz: quiz._id,
    course: course._id,
    student: new Types.ObjectId(actor.id),
    answers: graded.map((item) => ({
      questionId: new Types.ObjectId(item.questionId),
      selectedIndex: item.selectedIndex,
    })),
    score,
    totalPoints,
    percentage,
    passed,
  });

  return {
    id: attempt.id as string,
    quiz: quiz.id as string,
    score,
    totalPoints,
    percentage,
    passed,
    passingScore: quiz.passingScore,
    results: graded,
  };
}

export async function listMyAttempts(actor: Actor, quizId: string) {
  const { quiz } = await findQuizForActor(quizId, actor);

  const attempts = await QuizAttemptModel.find({
    quiz: quiz._id,
    student: new Types.ObjectId(actor.id),
  }).sort({ createdAt: -1 });

  return attempts.map(toPublicAttempt);
}

function toPublicAttempt(attempt: QuizAttemptDocument) {
  return {
    id: attempt.id as string,
    score: attempt.score,
    totalPoints: attempt.totalPoints,
    percentage: attempt.percentage,
    passed: attempt.passed,
    submittedAt: attempt.createdAt,
  };
}

export async function listQuizAttempts(quizId: string, actor: Actor) {
  const { quiz, course } = await findQuizForActor(quizId, actor);
  assertCanManage(course, actor);

  const attempts = await QuizAttemptModel.find({ quiz: quiz._id }).sort({
    createdAt: -1,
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
  const attempts = await QuizAttemptModel.find({ course: course._id });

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
