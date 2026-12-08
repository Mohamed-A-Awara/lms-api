import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { startTestApp, stopTestApp } from './helpers';
import { QuizAttemptModel } from '../src/models/QuizAttempt';

let app: Express;
let instructorToken: string;
let studentToken: string;
let otherStudentToken: string;
let outsiderToken: string;
let courseId: string;
let quizId: string;
let timedQuizId: string;
let firstQuestionId: string;
let secondQuestionId: string;
let timedFirstQuestionId: string;
let timedSecondQuestionId: string;
let timedAttemptId: string;
let attemptId: string;

const password = 'password123';

async function registerAndLogin(email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password, role });
  return res.body.accessToken as string;
}

function startAttempt(token: string, quiz: string) {
  return request(app)
    .post(`/api/quizzes/${quiz}/attempts`)
    .set('Authorization', `Bearer ${token}`);
}

function submitAttempt(
  token: string,
  quiz: string,
  attempt: string,
  answers: { questionId: string; selectedIndex: number }[],
) {
  return request(app)
    .post(`/api/quizzes/${quiz}/attempts/${attempt}/submit`)
    .set('Authorization', `Bearer ${token}`)
    .send({ answers });
}

async function expireNow(attempt: string): Promise<void> {
  await QuizAttemptModel.updateOne(
    { _id: attempt },
    { $set: { expiresAt: new Date(Date.now() - 60_000) } },
  );
}

beforeAll(async () => {
  app = await startTestApp();

  instructorToken = await registerAndLogin('teacher@example.com', 'instructor');
  studentToken = await registerAndLogin('learner@example.com');
  otherStudentToken = await registerAndLogin('classmate@example.com');
  outsiderToken = await registerAndLogin('outsider@example.com');

  const course = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'TypeScript Deep Dive',
      description: 'Types, generics and narrowing in practice.',
    });
  courseId = course.body.id;

  await request(app)
    .post(`/api/courses/${courseId}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title: 'Types', content: 'Structural typing explained with examples.' });

  await request(app)
    .patch(`/api/courses/${courseId}/status`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ status: 'published' });

  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${studentToken}`);
  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${otherStudentToken}`);

  const quiz = await request(app)
    .post(`/api/courses/${courseId}/quizzes`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Types check',
      passingScore: 60,
      questions: [
        {
          prompt: 'What does a union type allow?',
          options: ['One of several types', 'Only null', 'Only strings'],
          correctIndex: 0,
        },
        {
          prompt: 'What is narrowing?',
          options: ['Deleting a type', 'Refining a type inside a block', 'Casting'],
          correctIndex: 1,
        },
      ],
    });
  quizId = quiz.body.id;
  firstQuestionId = quiz.body.questions[0].id;
  secondQuestionId = quiz.body.questions[1].id;

  const timed = await request(app)
    .post(`/api/courses/${courseId}/quizzes`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Timed check',
      passingScore: 60,
      timeLimitMinutes: 1,
      questions: [
        { prompt: 'A union holds one of several types.', type: 'true-false', correctIndex: 0 },
        { prompt: 'Narrowing deletes a type.', type: 'true-false', correctIndex: 1 },
      ],
    });
  timedQuizId = timed.body.id;
  timedFirstQuestionId = timed.body.questions[0].id;
  timedSecondQuestionId = timed.body.questions[1].id;
});

afterAll(async () => {
  await stopTestApp();
});

describe('quiz attempts', () => {
  it('starts an attempt with an empty answer sheet', async () => {
    const res = await startAttempt(studentToken, quizId);

    expect(res.status).toBe(201);
    expect(res.body.quizId).toBe(quizId);
    expect(res.body.answers).toEqual([]);
    expect(res.body.startedAt).toBeTruthy();
    expect(res.body.expiresAt).toBeNull();
    expect(res.body.id).toBeTruthy();
    attemptId = res.body.id;
  });

  it('hands back the open attempt instead of starting a second one', async () => {
    const res = await startAttempt(studentToken, quizId);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(attemptId);

    const open = await QuizAttemptModel.countDocuments({
      quiz: quizId,
      submittedAt: null,
    });
    expect(open).toBe(1);
  });

  it('never shows a student the correct answers', async () => {
    const quiz = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(JSON.stringify(quiz.body)).not.toContain('correctIndex');

    const started = await startAttempt(studentToken, quizId);
    expect(started.body.questions).toBeUndefined();
  });

  it('grades a half-right attempt as failed', async () => {
    const res = await submitAttempt(studentToken, quizId, attemptId, [
      { questionId: firstQuestionId, selectedIndex: 0 },
      { questionId: secondQuestionId, selectedIndex: 0 },
    ]);

    expect(res.status).toBe(200);
    expect(res.body.score).toBe(1);
    expect(res.body.totalPoints).toBe(2);
    expect(res.body.percentage).toBe(50);
    expect(res.body.passed).toBe(false);
    expect(res.body.expired).toBe(false);
    expect(res.body.submittedAt).toBeTruthy();
    expect(res.body.review).toHaveLength(2);
    expect(res.body.review[0]).toMatchObject({
      questionId: firstQuestionId,
      selectedIndex: 0,
      correctIndex: 0,
      correct: true,
    });
    expect(res.body.review[1]).toMatchObject({
      questionId: secondQuestionId,
      selectedIndex: 0,
      correctIndex: 1,
      correct: false,
    });
  });

  it('rejects a second submit of the same attempt', async () => {
    const res = await submitAttempt(studentToken, quizId, attemptId, [
      { questionId: firstQuestionId, selectedIndex: 0 },
    ]);

    expect(res.status).toBe(409);
  });

  it('starts a fresh attempt once the last one was submitted', async () => {
    const res = await startAttempt(studentToken, quizId);

    expect(res.status).toBe(201);
    expect(res.body.id).not.toBe(attemptId);
    attemptId = res.body.id;
  });

  it('grades a perfect attempt as passed and records the pass on the enrollment', async () => {
    const res = await submitAttempt(studentToken, quizId, attemptId, [
      { questionId: firstQuestionId, selectedIndex: 0 },
      { questionId: secondQuestionId, selectedIndex: 1 },
    ]);

    expect(res.body.percentage).toBe(100);
    expect(res.body.passed).toBe(true);

    const enrollment = await request(app)
      .get(`/api/enrollments/me/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(enrollment.status).toBe(200);
    expect(enrollment.body.passedQuizIds).toContain(quizId);
  });

  it('refuses an attempt from a student who is not enrolled', async () => {
    const res = await startAttempt(outsiderToken, quizId);

    expect(res.status).toBe(403);
  });

  it('refuses an attempt that belongs to another student', async () => {
    const res = await submitAttempt(otherStudentToken, quizId, attemptId, [
      { questionId: firstQuestionId, selectedIndex: 0 },
    ]);

    expect(res.status).toBe(404);
  });

  it('rejects an answer for a question that is not in the quiz', async () => {
    const started = await startAttempt(studentToken, quizId);
    expect(started.status).toBe(201);

    const res = await submitAttempt(studentToken, quizId, started.body.id, [
      { questionId: '507f1f77bcf86cd799439011', selectedIndex: 0 },
    ]);

    expect(res.status).toBe(422);
  });

  it('lists my attempts newest first', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}/attempts/me`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(3);

    const startedAt = res.body.map((attempt: { startedAt: string }) =>
      Date.parse(attempt.startedAt),
    );
    expect(startedAt).toEqual([...startedAt].sort((a, b) => b - a));
    expect(res.body[0].submittedAt).toBeNull();
  });

  it('starts the clock on a timed quiz', async () => {
    const res = await startAttempt(studentToken, timedQuizId);

    expect(res.status).toBe(201);
    const started = Date.parse(res.body.startedAt);
    const expires = Date.parse(res.body.expiresAt);
    expect(expires - started).toBe(60_000);
    timedAttemptId = res.body.id;
  });

  it('grades an attempt submitted after the time ran out', async () => {
    await expireNow(timedAttemptId);

    const res = await submitAttempt(studentToken, timedQuizId, timedAttemptId, [
      { questionId: timedFirstQuestionId, selectedIndex: 0 },
      { questionId: timedSecondQuestionId, selectedIndex: 1 },
    ]);

    // The late answers are graded rather than refused, and the result says the
    // clock had already run out when they arrived.
    expect(res.status).toBe(200);
    expect(res.body.expired).toBe(true);
    expect(res.body.percentage).toBe(100);
    expect(res.body.passed).toBe(true);
    expect(res.body.review).toHaveLength(2);
  });

  it('closes an expired attempt and starts a new one', async () => {
    const first = await startAttempt(studentToken, timedQuizId);
    expect(first.status).toBe(201);

    await expireNow(first.body.id);

    const second = await startAttempt(studentToken, timedQuizId);
    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);

    const mine = await request(app)
      .get(`/api/quizzes/${timedQuizId}/attempts/me`)
      .set('Authorization', `Bearer ${studentToken}`);

    const closed = mine.body.find(
      (attempt: { id: string }) => attempt.id === first.body.id,
    );
    expect(closed.submittedAt).toBeTruthy();
    expect(closed.expired).toBe(true);
    expect(closed.score).toBe(0);
    expect(closed.passed).toBe(false);
  });

  it('does not issue a certificate for passing a quiz', async () => {
    const res = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('summarises the attempts of the whole quiz for the owner', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/quiz-stats`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.quizzes).toBe(2);
    // Only graded attempts count: the open ones are not results yet.
    expect(res.body.attempts).toBe(4);
    expect(res.body.passed).toBe(2);
    expect(res.body.averagePercentage).toBe(63);
  });
});
