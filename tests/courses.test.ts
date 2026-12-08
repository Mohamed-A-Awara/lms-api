import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let otherInstructorToken: string;
let studentToken: string;
let courseId: string;
let lessonId: string;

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
});

afterAll(async () => {
  await stopTestApp();
});

describe('courses', () => {
  it('lets an instructor create a draft course', async () => {
    const res = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Introduction to TypeScript',
        description: 'A short course on types, generics and narrowing.',
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('draft');
    courseId = res.body.id;
  });

  it('forbids a student from creating a course', async () => {
    const res = await request(app)
      .post('/api/courses')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Not allowed',
        description: 'A student should never be able to create a course.',
      });

    expect(res.status).toBe(403);
  });

  it('refuses to publish a course with no lessons', async () => {
    const res = await request(app)
      .patch(`/api/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ status: 'published' });

    expect(res.status).toBe(422);
  });

  it('hides a draft course from the public', async () => {
    const res = await request(app).get(`/api/courses/${courseId}`);
    expect(res.status).toBe(404);
  });

  it('adds a lesson to the course', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/lessons`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Why types help',
        content: 'Types move mistakes from runtime to the compiler.',
        durationMinutes: 12,
      });

    expect(res.status).toBe(201);
    expect(res.body.order).toBe(1);
    lessonId = res.body.id;
  });

  it('keeps the lesson count on the course in sync', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.body.lessonsCount).toBe(1);
    expect(res.body.lessons).toHaveLength(1);
  });

  it('publishes the course once it has a lesson', async () => {
    const res = await request(app)
      .patch(`/api/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ status: 'published' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('published');
    expect(res.body.publishedAt).toBeTruthy();
  });

  it('shows the published course in the public list', async () => {
    const res = await request(app).get('/api/courses');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(courseId);
  });

  it('returns the course with its lessons', async () => {
    const res = await request(app).get(`/api/courses/${courseId}`);
    expect(res.status).toBe(200);
    expect(res.body.lessons[0].id).toBe(lessonId);
  });

  it('forbids another instructor from editing the course', async () => {
    const res = await request(app)
      .patch(`/api/courses/${courseId}`)
      .set('Authorization', `Bearer ${otherInstructorToken}`)
      .send({ title: 'Hijacked title' });

    expect(res.status).toBe(403);
  });

  it('deletes a lesson and updates the count', async () => {
    const res = await request(app)
      .delete(`/api/lessons/${lessonId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(204);

    const course = await request(app)
      .get(`/api/courses/${courseId}`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(course.body.lessonsCount).toBe(0);
  });
});
