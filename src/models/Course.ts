import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export const COURSE_STATUSES = ['draft', 'published'] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export interface Course {
  title: string;
  description: string;
  instructor: Types.ObjectId;
  status: CourseStatus;
  lessonsCount: number;
  price: number;
  currency: string;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type CourseDocument = HydratedDocument<Course>;

const courseSchema = new Schema<Course>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    instructor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: { type: String, enum: COURSE_STATUSES, default: 'draft', index: true },
    lessonsCount: { type: Number, default: 0, min: 0 },
    price: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'EGP', uppercase: true, maxlength: 3 },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

courseSchema.index({ title: 'text', description: 'text' });

export const CourseModel = mongoose.model<Course>('Course', courseSchema);
