import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createUser, startTestApp, stopTestApp } from './helpers';

let app: Express;
let instructorToken: string;
let studentToken: string;
let otherStudentToken: string;
let adminToken: string;
let paidCourseId: string;
let freeCourseId: string;

const password = 'password123';

async function registerAndLogin(email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Test User', email, password, role });
  return res.body.accessToken as string;
}

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.accessToken as string;
}

async function makeCourse(
  token: string,
  title: string,
  price: number,
): Promise<string> {
  const res = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title,
      description: 'A course used to check the offline purchase flow.',
      price,
      currency: 'EGP',
    });
  await request(app)
    .post(`/api/courses/${res.body.id}/lessons`)
    .set('Authorization', `Bearer ${token}`)
    .send({ title: 'Intro', content: 'The first lesson of the course.' });
  await request(app)
    .patch(`/api/courses/${res.body.id}/status`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'published' });
  return res.body.id as string;
}

beforeAll(async () => {
  app = await startTestApp();

  instructorToken = await registerAndLogin('teacher@example.com', 'instructor');
  studentToken = await registerAndLogin('learner@example.com');
  otherStudentToken = await registerAndLogin('other@example.com');

  await createUser('admin@example.com', 'admin', password);
  adminToken = await login('admin@example.com');

  paidCourseId = await makeCourse(instructorToken, 'Paid React Course', 250);
  freeCourseId = await makeCourse(instructorToken, 'Free Intro Course', 0);
});

afterAll(async () => {
  await stopTestApp();
});

describe('offline purchase flow', () => {
  it('lists the payment methods', async () => {
    const res = await request(app).get('/api/purchases/methods');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
    expect(res.body.map((method: { code: string }) => method.code)).toContain(
      'vodafone_cash',
    );
  });

  it('creates a pending order with a reference code', async () => {
    const res = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'vodafone_cash', note: 'Paid from my wallet' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    expect(res.body.reference).toMatch(/^LMS-/);
    expect(res.body.amount).toBe(250);
    expect(res.body.currency).toBe('EGP');
    expect(res.body.course.title).toBe('Paid React Course');
  });

  it('refuses a second open order for the same course', async () => {
    const res = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'cash' });

    expect(res.status).toBe(409);
  });

  it('keeps the course locked until an admin confirms', async () => {
    const res = await request(app)
      .get(`/api/enrollments/me/${paidCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(404);
  });

  it('rejects a free course', async () => {
    const res = await request(app)
      .post(`/api/courses/${freeCourseId}/purchase`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'cash' });

    expect(res.status).toBe(400);
  });

  it('only lets an admin confirm a payment', async () => {
    const mine = await request(app)
      .get('/api/purchases/me')
      .set('Authorization', `Bearer ${studentToken}`);
    const orderId = mine.body[0].id as string;

    const denied = await request(app)
      .post(`/api/purchases/${orderId}/confirm`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(denied.status).toBe(403);

    const confirmed = await request(app)
      .post(`/api/purchases/${orderId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.status).toBe('paid');
    expect(confirmed.body.paidAt).toBeTruthy();
    expect(confirmed.body.student.email).toBe('learner@example.com');

    const enrollment = await request(app)
      .get(`/api/enrollments/me/${paidCourseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(enrollment.status).toBe(200);
    expect(enrollment.body.course.title).toBe('Paid React Course');
  });

  it('refuses to confirm the same order twice', async () => {
    const all = await request(app)
      .get('/api/purchases?status=paid')
      .set('Authorization', `Bearer ${adminToken}`);
    const orderId = all.body[0].id as string;

    const res = await request(app)
      .post(`/api/purchases/${orderId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(409);
  });

  it('lets a student cancel a pending order and order again', async () => {
    const created = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${otherStudentToken}`)
      .send({ method: 'instapay' });
    expect(created.status).toBe(201);

    const cancelled = await request(app)
      .post(`/api/purchases/${created.body.id}/cancel`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');

    const again = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${otherStudentToken}`)
      .send({ method: 'bank_transfer' });
    expect(again.status).toBe(201);
    expect(again.body.status).toBe('pending');
  });

  it('hides other students orders', async () => {
    const mine = await request(app)
      .get('/api/purchases/me')
      .set('Authorization', `Bearer ${otherStudentToken}`);
    const orderId = mine.body[0].id as string;

    const res = await request(app)
      .get(`/api/purchases/${orderId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });

  it('blocks non-admins from the full order list', async () => {
    const res = await request(app)
      .get('/api/purchases')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });
});
