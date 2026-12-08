import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createUser, startTestApp, stopTestApp } from './helpers';

let app: Express;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await stopTestApp();
});

const student = {
  name: 'Sara Student',
  email: 'sara@example.com',
  password: 'password123',
};

describe('auth', () => {
  it('registers a new student and returns tokens', async () => {
    const res = await request(app).post('/api/auth/register').send(student);

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(student.email);
    expect(res.body.user.role).toBe('student');
    expect(typeof res.body.accessToken).toBe('string');
    expect(typeof res.body.refreshToken).toBe('string');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('refuses to register an admin through the public endpoint', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...student, email: 'sneaky@example.com', role: 'admin' });

    expect(res.status).toBe(422);
  });

  it('rejects a duplicate email', async () => {
    const res = await request(app).post('/api/auth/register').send(student);
    expect(res.status).toBe(409);
  });

  it('rejects a wrong password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  it('logs in and returns the current user', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password });

    expect(login.status).toBe(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(me.status).toBe(200);
    expect(me.body.email).toBe(student.email);
  });

  it('rejects /api/auth/me without a token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('refreshes an expired access token', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password });

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });

    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.accessToken).toBe('string');
  });

  it('invalidates the refresh token on logout', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password });

    await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });

    expect(refreshed.status).toBe(401);
  });
});

describe('role based access', () => {
  it('forbids a student from listing users', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: student.email, password: student.password });

    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(res.status).toBe(403);
  });

  it('allows an admin to list users', async () => {
    await createUser('omar@example.com', 'admin');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'omar@example.com', password: 'password123' });

    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
  });
});
