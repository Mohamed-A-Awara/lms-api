import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let otherInstructorToken: string;
let studentToken: string;
let outsiderToken: string;
let courseId: string;
let quizId: string;
let firstQuestionId: string;
let secondQuestionId: string;

const password = 'password123';

async function registerAndLogin(email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password, role });
  return res.body.accessToken as string;
}

beforeAll(async () => {
  app = await startTestApp();

  instructorToken = await registerAndLogin('teacher@example.com', 'instructor');
  otherInstructorToken = await registerAndLogin('other@example.com', 'instructor');
  studentToken = await registerAndLogin('learner@example.com');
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
});

afterAll(async () => {
  await stopTestApp();
});

describe('quizzes', () => {
  it('lets the owner create a quiz', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Types check',
        passingScore: 60,
        questions: [
          {
            text: 'What does a union type allow?',
            options: ['One of several types', 'Only null', 'Only strings'],
            correctIndex: 0,
            points: 1,
          },
          {
            text: 'What is narrowing?',
            options: ['Deleting a type', 'Refining a type inside a block', 'Casting'],
            correctIndex: 1,
            points: 1,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.questions).toHaveLength(2);
    quizId = res.body.id;
    firstQuestionId = res.body.questions[0].id;
    secondQuestionId = res.body.questions[1].id;
  });

  it('rejects a correctIndex that points past the last option', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Broken quiz',
        questions: [
          { text: 'Only two options here', options: ['a', 'b'], correctIndex: 4 },
        ],
      });

    expect(res.status).toBe(422);
  });

  it('forbids another instructor from adding a quiz to the course', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${otherInstructorToken}`)
      .send({
        title: 'Not mine',
        questions: [{ text: 'Anything', options: ['a', 'b'], correctIndex: 0 }],
      });

    expect(res.status).toBe(403);
  });

  it('never sends correct answers to an enrolled student', async () => {
    const list = await request(app)
      .get(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].questions[0].correctIndex).toBeUndefined();

    const single = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(single.status).toBe(200);
    expect(single.body.questions[0].correctIndex).toBeUndefined();
  });

  it('does send correct answers to the course owner', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.body.questions[0].correctIndex).toBe(0);
  });

  it('refuses a student who is not enrolled', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it('grades a half-right attempt as failed', async () => {
    const res = await request(app)
      .post(`/api/quizzes/${quizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        answers: [
          { questionId: firstQuestionId, selectedIndex: 0 },
          { questionId: secondQuestionId, selectedIndex: 2 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.score).toBe(1);
    expect(res.body.totalPoints).toBe(2);
    expect(res.body.percentage).toBe(50);
    expect(res.body.passed).toBe(false);
  });

  it('grades a perfect attempt as passed', async () => {
    const res = await request(app)
      .post(`/api/quizzes/${quizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        answers: [
          { questionId: firstQuestionId, selectedIndex: 0 },
          { questionId: secondQuestionId, selectedIndex: 1 },
        ],
      });

    expect(res.body.percentage).toBe(100);
    expect(res.body.passed).toBe(true);
  });

  it('rejects an answer for a question that is not in the quiz', async () => {
    const res = await request(app)
      .post(`/api/quizzes/${quizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        answers: [{ questionId: '507f1f77bcf86cd799439011', selectedIndex: 0 }],
      });

    expect(res.status).toBe(422);
  });

  it('lists the student their own attempts', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}/attempts/me`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it('shows the instructor every attempt with the student', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}/attempts`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].student.email).toBe('learner@example.com');
  });

  it('forbids a student from reading the whole attempt list', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}/attempts`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(403);
  });

  it('summarises quiz performance for the owner', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/quiz-stats`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.quizzes).toBe(1);
    expect(res.body.attempts).toBe(2);
    expect(res.body.passed).toBe(1);
    expect(res.body.averagePercentage).toBe(75);
  });

  it('deletes a quiz and its attempts', async () => {
    const res = await request(app)
      .delete(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(204);

    const gone = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(gone.status).toBe(404);
  });
});
