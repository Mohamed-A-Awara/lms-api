import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt';
import {
  setNotificationTransport,
  type NotificationPayload,
} from '../modules/notifications/notifications.service';

/** The client only listens; it never sends an event of its own. */
export type ClientToServerEvents = Record<string, never>;

export interface ServerToClientEvents {
  notification: (payload: NotificationPayload) => void;
}

export type InterServerEvents = Record<string, never>;

export interface SocketData {
  userId: string;
}

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/**
 * Attach Socket.IO to the same HTTP server Express listens on, so the browser
 * connects to the origin it already knows. This lives outside createApp on
 * purpose: the tests import createApp and never open a port.
 */
export function attachRealtime(server: HttpServer): RealtimeServer {
  const io: RealtimeServer = new Server(server, {
    cors: { origin: '*' },
  });

  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth?.token;
    if (typeof token !== 'string' || token.trim() === '') {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      next();
    } catch {
      next(new Error('Invalid or expired access token'));
    }
  });

  io.on('connection', (socket) => {
    void socket.join(`user:${socket.data.userId}`);
  });

  // The seam: the notification service calls this, and never touches io.
  setNotificationTransport((userId, payload) => {
    io.to(`user:${userId}`).emit('notification', payload);
  });

  return io;
}
