import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Assignment {
  course: Types.ObjectId;
  title: string;
  description: string;
  dueAt: Date;
  maxPoints: number;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type AssignmentDocument = HydratedDocument<Assignment>;

const assignmentSchema = new Schema<Assignment>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    dueAt: { type: Date, required: true },
    maxPoints: { type: Number, default: 100, min: 1, max: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const AssignmentModel = mongoose.model<Assignment>(
  'Assignment',
  assignmentSchema,
);
