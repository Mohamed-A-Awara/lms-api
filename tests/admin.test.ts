import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createUser, startTestApp, stopTestApp } from './helpers';

let app: Express;
let adminToken: string;
let instructorToken: string;
let studentToken: string;
let studentId: string;

const password = 'password123';

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.accessToken as string;
}

async function registerAndLogin(email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password, role });
  return res.body.accessToken as string;
}

beforeAll(async () => {
  app = await startTestApp();

  await createUser('admin@example.com', 'admin', password);
  adminToken = await login('admin@example.com');
  instructorToken = await registerAndLogin('teacher@example.com', 'instructor');
  studentToken = await registerAndLogin('learner@example.com');

  const me = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${studentToken}`);
  studentId = me.body.id as string;

  const course = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Admin Visible Course',
      description: 'A course the admin console should list.',
      price: 100,
    });

  await request(app)
    .post(`/api/courses/${course.body.id}/lessons`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ title: 'Overview', content: 'What the admin console shows.' });

  await request(app)
    .patch(`/api/courses/${course.body.id}/status`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({ status: 'published' });

  await request(app)
    .post(`/api/courses/${course.body.id}/purchase`)
    .set('Authorization', `Bearer ${studentToken}`)
    .send({ method: 'cash' });
});

afterAll(async () => {
  await stopTestApp();
});

describe('admin console', () => {
  it('summarises the whole platform', async () => {
    const res = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.users.total).toBe(3);
    expect(res.body.users.byRole.admin).toBe(1);
    expect(res.body.users.byRole.instructor).toBe(1);
    expect(res.body.users.byRole.student).toBe(1);
    expect(res.body.courses.total).toBe(1);
    expect(res.body.courses.published).toBe(1);
    expect(res.body.purchases.pending.count).toBe(1);
  });

  it('lists every student and teacher', async () => {
    const res = await request(app)
      .get('/api/admin/users?role=student')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.users[0].email).toBe('learner@example.com');
    expect(res.body.users[0].purchases).toBe(0);
  });

  it('lists courses with students and revenue', async () => {
    const res = await request(app)
      .get('/api/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body[0].title).toBe('Admin Visible Course');
    expect(res.body[0].instructor.name).toBe('Test User');
    expect(res.body[0].paidOrders).toBe(0);
  });

  it('changes a role', async () => {
    const res = await request(app)
      .patch(`/api/admin/users/${studentId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'instructor' });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('instructor');
  });

  it('keeps the console closed to everyone else', async () => {
    const asInstructor = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${instructorToken}`);
    expect(asInstructor.status).toBe(403);

    const asStudent = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(asStudent.status).toBe(403);

    const anonymous = await request(app).get('/api/admin/overview');
    expect(anonymous.status).toBe(401);
  });
});
