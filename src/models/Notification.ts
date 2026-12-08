import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'assignment.created',
  'submission.received',
  'submission.graded',
  'order.confirmed',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface Notification {
  user: Types.ObjectId;
  type: NotificationType;
  data: Record<string, unknown>;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<Notification>;

const notificationSchema = new Schema<Notification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    data: { type: Schema.Types.Mixed, default: {} },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// The client reads one user's newest notifications and counts their unread ones.
notificationSchema.index({ user: 1, createdAt: -1 });

export const NotificationModel = mongoose.model<Notification>(
  'Notification',
  notificationSchema,
);
