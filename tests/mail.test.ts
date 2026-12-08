import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createUser, startTestApp, stopTestApp } from './helpers';
import {
  flushMail,
  getOutbox,
  resetOutbox,
  sendMail,
  OUTBOX_LIMIT,
} from '../src/modules/mail/mail.service';

let app: Express;
let instructorToken: string;
let studentToken: string;
let adminToken: string;
let courseId: string;
let paidCourseId: string;
let assignmentId: string;
let submissionId: string;
let orderId: string;
let reference: string;

const password = 'password123';

async function register(name: string, email: string, role?: 'instructor' | 'student') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password, role });
  return res.body.accessToken as string;
}

async function login(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.accessToken as string;
}

async function makeCourse(token: string, title: string, price: number): Promise<string> {
  const res = await request(app)
    .post('/api/courses')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title,
      description: 'A course used to check the mail layer.',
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

  instructorToken = await register('Mona Instructor', 'teacher@example.com', 'instructor');
  studentToken = await register('Ali Student', 'learner@example.com');

  await createUser('admin@example.com', 'admin', password);
  adminToken = await login('admin@example.com');

  courseId = await makeCourse(instructorToken, 'Mail 101', 0);
  paidCourseId = await makeCourse(instructorToken, 'Paid Mail Course', 250);

  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${studentToken}`);

  const created = await request(app)
    .post(`/api/courses/${courseId}/assignments`)
    .set('Authorization', `Bearer ${instructorToken}`)
    .send({
      title: 'Write the mail service',
      description: 'Send the four emails and keep the request safe.',
      dueAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      maxPoints: 50,
    });
  assignmentId = created.body.id as string;
});

afterAll(async () => {
  await stopTestApp();
});

beforeEach(() => {
  resetOutbox();
});

describe('automatic email', () => {
  it('sends the student the order facts when an order is created', async () => {
    const res = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'vodafone_cash' });
    expect(res.status).toBe(201);
    orderId = res.body.id as string;
    reference = res.body.reference as string;

    await flushMail();

    const outbox = getOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('learner@example.com');
    expect(outbox[0].subject).toContain(reference);
    expect(outbox[0].text).toContain('Paid Mail Course');
    expect(outbox[0].text).toContain('250 EGP');
    expect(outbox[0].text).toContain('Vodafone Cash');
    expect(outbox[0].text).toContain(reference);
    expect(outbox[0].text).toContain('Quote the reference');
  });

  it('tells the student the course is open once the payment is confirmed', async () => {
    const res = await request(app)
      .post(`/api/purchases/${orderId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);

    await flushMail();

    const outbox = getOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('learner@example.com');
    expect(outbox[0].subject).toContain('Paid Mail Course');
    expect(outbox[0].text).toContain('The course is open now');
  });

  it('tells the instructor which student sent which file', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('note', 'Here it is')
      .attach('file', Buffer.from('%PDF-1.4 homework'), 'homework.pdf');
    expect(res.status).toBe(201);
    submissionId = res.body.id as string;

    await flushMail();

    const outbox = getOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('teacher@example.com');
    expect(outbox[0].subject).toContain('Write the mail service');
    expect(outbox[0].text).toContain('Ali Student');
    expect(outbox[0].text).toContain('homework.pdf');
    expect(outbox[0].text).toContain('Mail 101');
  });

  it('sends the grade and the feedback to the student', async () => {
    const res = await request(app)
      .patch(`/api/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ grade: 47, feedback: 'Clean mailer, swallow the failure.' });
    expect(res.status).toBe(200);

    await flushMail();

    const outbox = getOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe('learner@example.com');
    expect(outbox[0].subject).toContain('Write the mail service');
    expect(outbox[0].text).toContain('47 / 50');
    expect(outbox[0].text).toContain('Clean mailer, swallow the failure.');
  });

  it('serves the recorded mail on the development outbox', async () => {
    await sendMail({ to: 'someone@example.com', subject: 'Hello', text: 'Body' });
    await flushMail();

    const res = await request(app).get('/api/dev/outbox');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      to: 'someone@example.com',
      subject: 'Hello',
      text: 'Body',
    });
    expect(res.body[0].sentAt).toBeTruthy();
  });

  it('keeps only the newest messages in memory', async () => {
    for (let index = 0; index < OUTBOX_LIMIT + 10; index += 1) {
      await sendMail({
        to: 'someone@example.com',
        subject: `Message ${index}`,
        text: 'Body',
      });
    }
    await flushMail();

    const outbox = getOutbox();
    expect(outbox).toHaveLength(OUTBOX_LIMIT);
    expect(outbox[0].subject).toBe(`Message ${OUTBOX_LIMIT + 9}`);
    expect(outbox[OUTBOX_LIMIT - 1].subject).toBe('Message 10');
  });
});
