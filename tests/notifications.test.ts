import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { io as connectSocket, type Socket } from 'socket.io-client';
import { createUser, startTestApp, stopTestApp } from './helpers';
import { attachRealtime, type RealtimeServer } from '../src/realtime/socket';

let app: Express;
let instructorToken: string;
let studentToken: string;
let otherStudentToken: string;
let outsiderToken: string;
let adminToken: string;
let courseId: string;
let paidCourseId: string;
let assignmentId: string;
let submissionId: string;
let orderId: string;

const password = 'password123';

interface NotificationItem {
  id: string;
  type: string;
  data: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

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
      description: 'A course used to check the notification layer.',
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

async function listFor(token: string, query = '') {
  const res = await request(app)
    .get(`/api/notifications${query}`)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body as { items: NotificationItem[]; unread: number };
}

beforeAll(async () => {
  app = await startTestApp();

  instructorToken = await register('Mona Instructor', 'teacher@example.com', 'instructor');
  studentToken = await register('Ali Student', 'learner@example.com');
  otherStudentToken = await register('Sara Student', 'other@example.com');
  outsiderToken = await register('Omar Outsider', 'outsider@example.com');

  await createUser('admin@example.com', 'admin', password);
  adminToken = await login('admin@example.com');

  courseId = await makeCourse(instructorToken, 'Notifications 101', 0);
  paidCourseId = await makeCourse(instructorToken, 'Paid Notifications Course', 300);

  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${studentToken}`);
  await request(app)
    .post(`/api/courses/${courseId}/enroll`)
    .set('Authorization', `Bearer ${otherStudentToken}`);
});

afterAll(async () => {
  await stopTestApp();
});

describe('notifications on course events', () => {
  it('tells every enrolled student when an assignment is created', async () => {
    const created = await request(app)
      .post(`/api/courses/${courseId}/assignments`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Build a notification endpoint',
        description: 'Ship the list and read endpoints for the badge.',
        dueAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        maxPoints: 50,
      });
    expect(created.status).toBe(201);
    assignmentId = created.body.id as string;

    const mine = await listFor(studentToken);
    expect(mine.items).toHaveLength(1);
    expect(mine.unread).toBe(1);
    expect(mine.items[0].type).toBe('assignment.created');
    expect(mine.items[0].read).toBe(false);
    expect(mine.items[0].data).toMatchObject({
      assignmentId,
      courseId,
      courseTitle: 'Notifications 101',
      title: 'Build a notification endpoint',
    });

    const other = await listFor(otherStudentToken);
    expect(other.items).toHaveLength(1);
    expect(other.items[0].type).toBe('assignment.created');
  });

  it('leaves students who are not enrolled alone', async () => {
    const outsider = await listFor(outsiderToken);
    expect(outsider.items).toHaveLength(0);
    expect(outsider.unread).toBe(0);
  });

  it('tells the instructor when work is submitted', async () => {
    const res = await request(app)
      .post(`/api/assignments/${assignmentId}/submissions`)
      .set('Authorization', `Bearer ${studentToken}`)
      .field('note', 'First attempt')
      .attach('file', Buffer.from('%PDF-1.4 homework'), 'homework.pdf');
    expect(res.status).toBe(201);
    submissionId = res.body.id as string;

    const instructor = await listFor(instructorToken);
    const received = instructor.items.find((item) => item.type === 'submission.received');
    expect(received).toBeDefined();
    expect(received?.data).toMatchObject({
      assignmentId,
      courseId,
      assignmentTitle: 'Build a notification endpoint',
      studentName: 'Ali Student',
      fileName: 'homework.pdf',
    });

    const student = await listFor(studentToken);
    expect(student.items.some((item) => item.type === 'submission.received')).toBe(false);
  });

  it('tells the student when the work is graded', async () => {
    const res = await request(app)
      .patch(`/api/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({ grade: 45, feedback: 'Clean handler, add a test for the limit.' });
    expect(res.status).toBe(200);

    const mine = await listFor(studentToken);
    const graded = mine.items.find((item) => item.type === 'submission.graded');
    expect(graded).toBeDefined();
    expect(graded?.data).toMatchObject({
      assignmentId,
      assignmentTitle: 'Build a notification endpoint',
      grade: 45,
      maxPoints: 50,
      feedback: 'Clean handler, add a test for the limit.',
    });

    const other = await listFor(otherStudentToken);
    expect(other.items.some((item) => item.type === 'submission.graded')).toBe(false);
  });

  it('tells the student when an order is confirmed', async () => {
    const created = await request(app)
      .post(`/api/courses/${paidCourseId}/purchase`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ method: 'vodafone_cash' });
    expect(created.status).toBe(201);
    orderId = created.body.id as string;

    const before = await listFor(studentToken);
    expect(before.items.some((item) => item.type === 'order.confirmed')).toBe(false);

    const confirmed = await request(app)
      .post(`/api/purchases/${orderId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(confirmed.status).toBe(200);

    const after = await listFor(studentToken);
    const order = after.items.find((item) => item.type === 'order.confirmed');
    expect(order).toBeDefined();
    expect(order?.data).toMatchObject({
      purchaseId: orderId,
      reference: created.body.reference,
      courseId: paidCourseId,
      courseTitle: 'Paid Notifications Course',
    });
  });
});

describe('notification list', () => {
  it('never shows one user another user notifications', async () => {
    const mine = await listFor(studentToken);
    const other = await listFor(otherStudentToken);

    const mineIds = new Set(mine.items.map((item) => item.id));
    expect(other.items.some((item) => mineIds.has(item.id))).toBe(false);
    // Sara is enrolled too, so she has her own copy of the assignment event and
    // nothing of Ali's: no grade, no confirmed order.
    expect(other.items.map((item) => item.type)).toEqual(['assignment.created']);
  });

  it('marks one notification as read and lowers the badge', async () => {
    const before = await listFor(studentToken);
    expect(before.unread).toBeGreaterThan(0);

    const res = await request(app)
      .post(`/api/notifications/${before.items[0].id}/read`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(200);
    expect(res.body.read).toBe(true);

    const after = await listFor(studentToken);
    expect(after.unread).toBe(before.unread - 1);
    expect(after.items.find((item) => item.id === before.items[0].id)?.read).toBe(true);
  });

  it('returns 404 for a notification that belongs to someone else', async () => {
    const mine = await listFor(studentToken);

    const res = await request(app)
      .post(`/api/notifications/${mine.items[0].id}/read`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(res.status).toBe(404);
  });

  it('limits the page but counts every unread notification', async () => {
    const all = await listFor(studentToken);
    const page = await listFor(studentToken, '?limit=2');

    expect(page.items).toHaveLength(2);
    expect(page.unread).toBe(all.unread);

    const invalid = await request(app)
      .get('/api/notifications?limit=0')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(invalid.status).toBe(422);
  });

  it('marks everything as read', async () => {
    const before = await listFor(studentToken);
    expect(before.unread).toBeGreaterThan(0);

    const res = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(200);
    expect(res.body.unread).toBe(0);
    expect(res.body.updated).toBe(before.unread);

    const after = await listFor(studentToken);
    expect(after.unread).toBe(0);
    expect(after.items.every((item) => item.read)).toBe(true);
  });

  it('requires a token', async () => {
    const res = await request(app).get('/api/notifications');
    expect(res.status).toBe(401);
  });
});

describe('socket layer', () => {
  let server: ReturnType<typeof createServer>;
  let io: RealtimeServer;
  let url: string;
  const sockets: Socket[] = [];

  function open(token?: string): Socket {
    const socket = connectSocket(url, {
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return socket;
  }

  function connectError(socket: Socket): Promise<string> {
    return new Promise((resolve) => {
      socket.on('connect_error', (error: Error) => resolve(error.message));
    });
  }

  beforeAll(async () => {
    server = createServer(app);
    io = attachRealtime(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    url = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    sockets.forEach((socket) => socket.close());
    await io.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects a handshake with no token', async () => {
    const socket = open();
    await expect(connectError(socket)).resolves.toBe('Authentication required');
  });

  it('rejects a handshake with a bad token', async () => {
    const socket = open('not-a-real-token');
    await expect(connectError(socket)).resolves.toBe('Invalid or expired access token');
  });

  it('pushes the notification to the signed-in user and to nobody else', async () => {
    const mine = open(studentToken);
    await new Promise<void>((resolve, reject) => {
      mine.on('connect', () => resolve());
      mine.on('connect_error', reject);
    });

    const outsider = open(outsiderToken);
    let outsiderGotSomething = false;
    outsider.on('notification', () => {
      outsiderGotSomething = true;
    });
    await new Promise<void>((resolve, reject) => {
      outsider.on('connect', () => resolve());
      outsider.on('connect_error', reject);
    });

    // Give both sockets a moment to join their rooms.
    await new Promise((resolve) => setTimeout(resolve, 100));

    const received = new Promise<NotificationItem>((resolve) => {
      mine.on('notification', (payload: NotificationItem) => resolve(payload));
    });

    const created = await request(app)
      .post(`/api/courses/${courseId}/assignments`)
      .set('Authorization', `Bearer ${instructorToken}`)
      .send({
        title: 'Live assignment',
        description: 'This one arrives without a refresh.',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(created.status).toBe(201);

    const payload = await received;
    expect(payload.type).toBe('assignment.created');
    expect(payload.read).toBe(false);
    expect(payload.data).toMatchObject({
      assignmentId: created.body.id,
      title: 'Live assignment',
    });
    expect(payload.id).toBeTruthy();
    expect(payload.createdAt).toBeTruthy();

    // The same event is in the history the client loads after a refresh.
    const history = await listFor(studentToken);
    expect(history.items.some((item) => item.id === payload.id)).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(outsiderGotSomething).toBe(false);
  });
});
