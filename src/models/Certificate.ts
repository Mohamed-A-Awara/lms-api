import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Certificate {
  student: Types.ObjectId;
  course: Types.ObjectId;
  code: string;
  studentName: string;
  courseTitle: string;
  instructorName: string;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type CertificateDocument = HydratedDocument<Certificate>;

const certificateSchema = new Schema<Certificate>(
  {
    student: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    course: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    code: { type: String, required: true, unique: true },
    // Names are copied at issue time, not read through a join on every view:
    // a certificate records what was true when it was earned.
    studentName: { type: String, required: true, trim: true },
    courseTitle: { type: String, required: true, trim: true },
    instructorName: { type: String, required: true, trim: true },
    issuedAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);

// One certificate per student per course, enforced by the database so two
// requests that finish the last lesson together cannot both create one.
certificateSchema.index({ student: 1, course: 1 }, { unique: true });

export const CertificateModel = mongoose.model<Certificate>(
  'Certificate',
  certificateSchema,
);
