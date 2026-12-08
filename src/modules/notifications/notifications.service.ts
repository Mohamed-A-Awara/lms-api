import { Types } from 'mongoose';
import {
  NotificationModel,
  type NotificationDocument,
  type NotificationType,
} from '../../models/Notification';
import { ApiError } from '../../middleware/error';

/** Exactly what the client receives: over the socket and from the REST list. */
export interface NotificationPayload {
  id: string;
  type: NotificationType;
  data: Record<string, unknown>;
  read: boolean;
  createdAt: Date;
}

export type NotificationTransport = (userId: string, payload: NotificationPayload) => void;

// The socket layer registers itself here at startup. Nothing below knows that
// sockets exist, and a test can put its own function here instead.
let transport: NotificationTransport | null = null;

export function setNotificationTransport(next: NotificationTransport | null): void {
  transport = next;
}

export function toPublicNotification(
  notification: NotificationDocument,
): NotificationPayload {
  return {
    id: notification.id as string,
    type: notification.type,
    data: notification.data ?? {},
    read: notification.readAt !== null,
    createdAt: notification.createdAt,
  };
}

/**
 * Store one notification per recipient, then push it to whoever is connected.
 * This is the only function a feature needs to call: no sockets, no rooms.
 */
export async function notify(
  userIds: Array<string | Types.ObjectId>,
  type: NotificationType,
  data: Record<string, unknown>,
): Promise<void> {
  const recipients = [...new Set(userIds.map((id) => id.toString()))];
  if (recipients.length === 0) {
    return;
  }

  let created: NotificationDocument[];
  try {
    created = (await NotificationModel.insertMany(
      recipients.map((user) => ({ user: new Types.ObjectId(user), type, data })),
      { ordered: false },
    )) as unknown as NotificationDocument[];
  } catch (error) {
    // A notification is a side effect of the action that caused it. Losing one
    // must not turn a successful assignment or order into a 500.
    // eslint-disable-next-line no-console
    console.error('Failed to store notifications', error);
    return;
  }

  for (const notification of created) {
    try {
      transport?.(notification.user.toString(), toPublicNotification(notification));
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to push a notification', error);
    }
  }
}

export async function listForUser(userId: string, limit: number) {
  const filter = { user: new Types.ObjectId(userId) };
  const [items, unread] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).limit(limit),
    NotificationModel.countDocuments({ ...filter, readAt: null }),
  ]);

  return { items: items.map(toPublicNotification), unread };
}

export async function markAllRead(userId: string) {
  const result = await NotificationModel.updateMany(
    { user: new Types.ObjectId(userId), readAt: null },
    { readAt: new Date() },
  );
  return { updated: result.modifiedCount, unread: 0 };
}

export async function markRead(userId: string, notificationId: string) {
  if (!Types.ObjectId.isValid(notificationId)) {
    throw new ApiError(404, 'Notification not found');
  }

  // The user filter is the ownership check: someone else's id is a 404, not a 403.
  const notification = await NotificationModel.findOne({
    _id: notificationId,
    user: new Types.ObjectId(userId),
  });
  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  if (notification.readAt === null) {
    notification.readAt = new Date();
    await notification.save();
  }

  return toPublicNotification(notification);
}
