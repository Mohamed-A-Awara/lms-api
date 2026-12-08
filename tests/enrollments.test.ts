import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let studentToken: string;
let otherStudentToken: string;
let draftCourseId: string;
let courseId: string;
let lessonOneId: string;
let lessonTwoId: string;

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
  studentToken = await registerAndLogin('learner@example.com');
  otherStudentToken = await registerAndLogin('other-learner@example.com');

  const draft = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Draft course',
      description: 'This course is never published in the test.',
    });
  draftCourseId = draft.body.id;

  const course = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Advanced Node',
      description: 'Streams, workers and production concerns.',
    });
  courseId = course.body.id;

  const first = await request(app)
    .post(`/api/courses/${courseId}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title: 'Streams', content: 'Reading a large file without loading it.' });
  lessonOneId = first.body.id;

  const second = await request(app)
    .post(`/api/courses/${courseId}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title: 'Workers', content: 'Moving CPU work off the event loop.' });
  lessonTwoId = second.body.id;

  await request(app)
    .patch(`/api/courses/${courseId}/status`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ status: 'published' });
});

afterAll(async () => {
  await stopTestApp();
});

describe('enrollment', () => {
  it('refuses to enroll a student in a draft course', async () => {
    const res = await request(app)
      .post(`/api/courses/${draftCourseId}/enroll`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(404);
  });

  it('enrolls a student in a published course', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/enroll`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(201);
    expect(res.body.progress).toBe(0);
    expect(res.body.course.id).toBe(courseId);
  });

  it('refuses a second enrollment in the same course', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/enroll`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(409);
  });

  it('requires authentication to enroll', async () => {
    const res = await request(app).post(`/api/courses/${courseId}/enroll`);
    expect(res.status).toBe(401);
  });

  it('lists the courses the student is enrolled in', async () => {
    const res = await request(app)
      .get('/api/enrollments/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].course.id).toBe(courseId);
  });

  it('marks a lesson complete and moves progress to 50', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/lessons/${lessonOneId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.progress).toBe(50);
    expect(res.body.completedLessons).toContain(lessonOneId);
  });

  it('is idempotent when the same lesson is completed twice', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/lessons/${lessonOneId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.progress).toBe(50);
  });

  it('reaches 100 when every lesson is done', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/lessons/${lessonTwoId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.body.progress).toBe(100);
  });

  it('can undo a completion', async () => {
    const res = await request(app)
      .delete(`/api/courses/${courseId}/lessons/${lessonTwoId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.body.progress).toBe(50);
  });

  it('refuses to complete a lesson the student is not enrolled in', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/lessons/${lessonOneId}/complete`)
      .set('Authorization', `Bearer ${otherStudentToken}`);

    expect(res.status).toBe(404);
  });

  it('shows the instructor who is enrolled and how far they got', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/students`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].student.email).toBe('learner@example.com');
    expect(res.body[0].progress).toBe(50);
  });

  it('forbids a student from reading the course roster', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/students`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(403);
  });

  it('lets a student unenroll', async () => {
    const res = await request(app)
      .delete(`/api/enrollments/me/${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(204);

    const list = await request(app)
      .get('/api/enrollments/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(list.body).toHaveLength(0);
  });
});
