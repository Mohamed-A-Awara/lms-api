import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createUser, startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let studentToken: string;
let otherStudentToken: string;
let adminToken: string;
let courseId: string;
let lessonOneId: string;
let lessonTwoId: string;
let draftCourseId: string;
let draftCourseLessonId: string;
let certificateId: string;
let certificateCode: string;

const password = 'password123';

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.accessToken as string;
}

async function register(name: string, email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password, role });
  return res.body.accessToken as string;
}

async function createCourse(title: string): Promise<string> {
  const res = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title, description: 'A course used by the certificate tests.' });
  return res.body.id as string;
}

async function addLesson(course: string, title: string): Promise<string> {
  const res = await request(app)
    .post(`/api/courses/${course}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title, content: 'Lesson content.' });
  return res.body.id as string;
}

async function setStatus(course: string, status: 'draft' | 'published') {
  await request(app)
    .patch(`/api/courses/${course}/status`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ status });
}

async function complete(course: string, lesson: string, token: string) {
  return request(app)
    .post(`/api/courses/${course}/lessons/${lesson}/complete`)
    .set('Authorization', `Bearer ${token}`);
}

/** Supertest leaves an unknown content type alone; this keeps the bytes intact. */
function binaryParser(res: NodeJS.ReadableStream, callback: (error: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

beforeAll(async () => {
  app = await startTestApp();

  await createUser('admin@example.com', 'admin', password);
  adminToken = await login('admin@example.com');
  instructorToken = await register('Sara Kamal', 'sara@example.com', 'instructor');
  studentToken = await register('Mohamed Ayman', 'mohamed@example.com');
  otherStudentToken = await register('Other Learner', 'other@example.com');

  courseId = await createCourse('Testing what actually breaks');
  lessonOneId = await addLesson(courseId, 'Where bugs live');
  lessonTwoId = await addLesson(courseId, 'Placing the bet well');
  await setStatus(courseId, 'published');

  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${studentToken}`);

  draftCourseId = await createCourse('Draft course');
  draftCourseLessonId = await addLesson(draftCourseId, 'Only lesson');
  await setStatus(draftCourseId, 'published');

  await request(app)
    .post(`/api/courses/${draftCourseId}/enroll`)
    .set('Authorization', `Bearer ${otherStudentToken}`);

  // It was published when the student enrolled and is withdrawn before they
  // finish, so the last lesson must not mint a certificate.
  await setStatus(draftCourseId, 'draft');
});

afterAll(async () => {
  await stopTestApp();
});

describe('certificates', () => {
  it('issues nothing before the course is finished', async () => {
    const completed = await complete(courseId, lessonOneId, studentToken);
    expect(completed.status).toBe(200);
    expect(completed.body.progress).toBe(50);

    const mine = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(mine.status).toBe(200);
    expect(mine.body).toEqual([]);
  });

  it('issues a certificate when the last lesson is completed', async () => {
    const completed = await complete(courseId, lessonTwoId, studentToken);
    expect(completed.body.progress).toBe(100);

    const mine = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(mine.status).toBe(200);
    expect(mine.body).toHaveLength(1);

    const certificate = mine.body[0];
    certificateId = certificate.id;
    certificateCode = certificate.code;

    expect(certificate.code).toMatch(/^NL-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(certificate.courseId).toBe(courseId);
    expect(certificate.courseTitle).toBe('Testing what actually breaks');
    expect(certificate.downloadUrl).toBe(`/api/certificates/${certificate.id}/pdf`);
    expect(typeof certificate.issuedAt).toBe('string');
  });

  it('does not issue a second certificate when the course is finished again', async () => {
    await complete(courseId, lessonTwoId, studentToken);

    await request(app)
      .delete(`/api/courses/${courseId}/lessons/${lessonTwoId}/complete`)
      .set('Authorization', `Bearer ${studentToken}`);

    const again = await complete(courseId, lessonTwoId, studentToken);
    expect(again.body.progress).toBe(100);

    const mine = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].code).toBe(certificateCode);
  });

  it('issues nothing for a course that is no longer published', async () => {
    const completed = await complete(draftCourseId, draftCourseLessonId, otherStudentToken);
    expect(completed.status).toBe(200);
    expect(completed.body.progress).toBe(100);

    const mine = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${otherStudentToken}`);

    expect(mine.body).toEqual([]);
  });

  it('verifies a real code without authentication', async () => {
    const res = await request(app).get(`/api/certificates/${certificateCode}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      valid: true,
      studentName: 'Mohamed Ayman',
      courseTitle: 'Testing what actually breaks',
      instructorName: 'Sara Kamal',
      issuedAt: expect.any(String),
    });
  });

  it('accepts a code typed in lower case', async () => {
    const res = await request(app).get(
      `/api/certificates/${certificateCode.toLowerCase()}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
  });

  it('returns 404 for a code that does not exist', async () => {
    const res = await request(app).get('/api/certificates/NL-0000-0000');
    expect(res.status).toBe(404);
  });

  it('returns 404 for something that is not a code at all', async () => {
    const res = await request(app).get('/api/certificates/not-a-code');
    expect(res.status).toBe(404);
  });

  it('streams a real PDF to the student who earned it', async () => {
    const res = await request(app)
      .get(`/api/certificates/${certificateId}/pdf`)
      .set('Authorization', `Bearer ${studentToken}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain(
      `Northlight-Certificate-${certificateCode}.pdf`,
    );

    const body = res.body as Buffer;
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(body.length).toBeGreaterThan(1000);
    expect(body.subarray(0, 4).toString('latin1')).toBe('%PDF');
    expect(body.subarray(-6).toString('latin1')).toContain('%%EOF');
  });

  it('refuses the PDF to another student', async () => {
    const res = await request(app)
      .get(`/api/certificates/${certificateId}/pdf`)
      .set('Authorization', `Bearer ${otherStudentToken}`);

    expect(res.status).toBe(403);
  });

  it('lets an admin download any certificate', async () => {
    const res = await request(app)
      .get(`/api/certificates/${certificateId}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);

    expect(res.status).toBe(200);
    expect((res.body as Buffer).subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('requires authentication for the certificate list', async () => {
    const res = await request(app).get('/api/certificates/me');
    expect(res.status).toBe(401);
  });
});
