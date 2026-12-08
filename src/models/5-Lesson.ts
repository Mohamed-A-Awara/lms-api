import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Lesson {
  course: Types.ObjectId;
  title: string;
  content: string;
  order: number;
  durationMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

export type LessonDocument = HydratedDocument<Lesson>;

const lessonSchema = new Schema<Lesson>(
  {
    course: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    content: { type: String, required: true, trim: true, maxlength: 20000 },
    order: { type: Number, required: true, min: 1 },
    durationMinutes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

lessonSchema.index({ course: 1, order: 1 }, { unique: true });

export const LessonModel = mongoose.model<Lesson>('Lesson', lessonSchema);
