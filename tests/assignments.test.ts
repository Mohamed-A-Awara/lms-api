import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let studentToken: string;
let outsiderToken: string;
let courseId: string;
let assignmentId: string;
let submissionId: string;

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
  outsiderToken = await registerAndLogin('outsider@example.com');

  const course = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Node Fundamentals',
      description: 'Building HTTP APIs with Express and MongoDB.',
    });
  courseId = course.body.id as string;

  await request(app)
    .post(`/api/courses/${courseId}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title: 'Routing', content: 'Express routers explained step by step.' });

  await request(app)
    .patch(`/api/courses/${courseId}/status`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ status: 'published' });

  const enrolled = await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${studentToken}`);
  if (enrolled.status !== 201) {
    throw new Error(`enroll failed: ${enrolled.status} ${JSON.stringify(enrolled.body)}`);
  }
});

afterAll(async () => {
  await stopTestApp();
});

describe('assignments', () => {
  it('lets the instructor create an assignment', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/assignments`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Build a REST endpoint',
        description: 'Ship a working CRUD endpoint for a course resource.',
        dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        maxPoints: 50,
      });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Build a REST endpoint');
    expect(res.body.maxPoints).toBe(50);
    assignmentId = res.body.id as string;
  });

  it('blocks students from creating assignments', async () => {
    const res = await request(app)
      .post(`/api/courses/${courseId}/assignments`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        title: 'Sneaky',
        description: 'A student should never be able to create this.',
        dueAt: new Date().toISOString(),
      });

    expect(res.status).toBe(403);
  });

  it('shows the assignment to an enrolled student with no submission yet', async () => {
    const res = await request(app)
      .get(`/api/courses/${courseId}/assignments`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].submission).toBeNull();
  });

  it('accepts a file upload from an enrolled student', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('note', 'First attempt')
      .attach('file', Buffer.from('%PDF-1.4 fake homework'), 'homework.pdf');

    expect(res.status).toBe(201);
    expect(res.body.fileName).toBe('homework.pdf');
    expect(res.body.downloadUrl).toContain('/api/submissions/');
    submissionId = res.body.id as string;
  });

  it('replaces the file when the same student submits again', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('note', 'Second attempt')
      .attach('file', Buffer.from('%PDF-1.4 better homework'), 'homework-v2.pdf');

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(submissionId);
    expect(res.body.fileName).toBe('homework-v2.pdf');

    const list = await request(app)
      .get(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(list.body).toHaveLength(1);
  });

  it('rejects a file type that is not allowed', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .attach('file', Buffer.from('binary'), 'malware.exe');

    expect(res.status).toBe(422);
  });

  it('blocks students who are not enrolled', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .attach('file', Buffer.from('%PDF-1.4 work'), 'work.pdf');

    expect(res.status).toBe(403);
  });

  it('shows the instructor who submitted', async () => {
    const res = await request(app)
      .get(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${instructorToken}`);

    expect(res.status).toBe(200);
    expect(res.body[0].student.email).toBe('learner@example.com');
    expect(res.body[0].note).toBe('Second attempt');
  });

  it('lets the instructor grade a submission', async () => {
    const res = await request(app)
      .patch(`/api/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ grade: 47, feedback: 'Clean routing, add validation.' });

    expect(res.status).toBe(200);
    expect(res.body.grade).toBe(47);
    expect(res.body.gradedAt).toBeTruthy();
  });

  it('refuses a grade above the assignment maximum', async () => {
    const res = await request(app)
      .patch(`/api/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ grade: 80 });

    expect(res.status).toBe(422);
  });

  it('downloads the submitted file for its owner', async () => {
    const res = await request(app)
      .get(`/api/submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('homework-v2.pdf');
  });

  it('lists the student work due across their courses', async () => {
    const res = await request(app)
      .get('/api/assignments/mine')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].courseTitle).toBe('Node Fundamentals');
    expect(res.body[0].submission.grade).toBe(47);
  });
});
