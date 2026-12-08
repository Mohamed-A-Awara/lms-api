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
            prompt: 'What does a union type allow?',
            options: ['One of several types', 'Only null', 'Only strings'],
            correctIndex: 0,
            points: 1,
          },
          {
            type: 'multiple-choice',
            prompt: 'What is narrowing?',
            options: ['Deleting a type', 'Refining a type inside a block', 'Casting'],
            correctIndex: 1,
            points: 1,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.questions).toHaveLength(2);
    expect(res.body.questionsCount).toBe(2);
    expect(res.body.courseId).toBe(courseId);
    expect(res.body.questions[0].prompt).toBe('What does a union type allow?');
    expect(res.body.questions[0].correctIndex).toBe(0);
    expect(res.body.timeLimitMinutes).toBeNull();
    quizId = res.body.id;
  });

  it('writes the two options of a true-false question itself', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'True or false',
        timeLimitMinutes: 5,
        questions: [
          { type: 'true-false', prompt: 'A union type can hold a string.', correctIndex: 0 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.questions[0].type).toBe('true-false');
    expect(res.body.questions[0].options).toEqual(['True', 'False']);
    expect(res.body.timeLimitMinutes).toBe(5);

    await request(app)
      .delete(`/api/quizzes/${res.body.id}`)
      .set('Authorization', `Bearer ${instructorToken}`);
  });

  it('accepts the older text field as the prompt', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Old client shape',
        questions: [{ text: 'Still accepted?', options: ['Yes', 'No'], correctIndex: 0 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.questions[0].prompt).toBe('Still accepted?');

    await request(app)
      .delete(`/api/quizzes/${res.body.id}`)
      .set('Authorization', `Bearer ${instructorToken}`);
  });

  it('rejects a correctIndex that points past the last option', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Broken quiz',
        questions: [
          { prompt: 'Only two options here', options: ['a', 'b'], correctIndex: 4 },
        ],
      });

    expect(res.status).toBe(422);
  });

  it('rejects a true-false question with three options', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Broken true-false',
        questions: [
          {
            type: 'true-false',
            prompt: 'Three ways to answer?',
            options: ['Yes', 'No', 'Maybe'],
            correctIndex: 0,
          },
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
        questions: [{ prompt: 'Anything', options: ['a', 'b'], correctIndex: 0 }],
      });

    expect(res.status).toBe(403);
  });

  it('lists the quizzes of a course as summaries', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/quizzes`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toEqual({
      id: quizId,
      title: 'Types check',
      passingScore: 60,
      timeLimitMinutes: null,
      questionsCount: 2,
    });
    expect(res.body[0].questions).toBeUndefined();
  });

  it('never sends correct answers to an enrolled student', async () => {
    const single = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(single.status).toBe(200);
    expect(JSON.stringify(single.body)).not.toContain('correctIndex');
    expect(single.body.courseId).toBe(courseId);
    expect(single.body.questions).toHaveLength(2);
    expect(Object.keys(single.body.questions[0]).sort()).toEqual([
      'id',
      'options',
      'prompt',
      'type',
    ]);
  });

  it('does send the answers to the course owner', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.body.questions[0].correctIndex).toBe(0);
    expect(res.body.questions[1].correctIndex).toBe(1);
  });

  it('refuses a student who is not enrolled', async () => {
    const res = await request(app)
      .get(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it('lets the owner edit the quiz', async () => {
    const res = await request(app)
      .patch(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ title: 'Types check, edited', passingScore: 50, timeLimitMinutes: 10 });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Types check, edited');
    expect(res.body.passingScore).toBe(50);
    expect(res.body.timeLimitMinutes).toBe(10);
    expect(res.body.questions[0].correctIndex).toBe(0);
  });

  it('forbids another instructor from editing the quiz', async () => {
    const res = await request(app)
      .patch(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${otherInstructorToken}`)
      .send({ title: 'Taken over' });

    expect(res.status).toBe(403);
  });

  it('forbids a student from editing or deleting a quiz', async () => {
    const patch = await request(app)
      .patch(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ title: 'Mine now' });

    expect(patch.status).toBe(403);

    const remove = await request(app)
      .delete(`/api/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(remove.status).toBe(403);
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
