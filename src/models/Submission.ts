import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Submission {
  assignment: Types.ObjectId;
  student: Types.ObjectId;
  fileName: string;
  mimeType: string;
  size: number;
  storedName: string;
  note?: string;
  grade?: number | null;
  feedback?: string | null;
  gradedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SubmissionDocument = HydratedDocument<Submission>;

const submissionSchema = new Schema<Submission>(
  {
    assignment: {
      type: Schema.Types.ObjectId,
      ref: 'Assignment',
      required: true,
      index: true,
    },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    storedName: { type: String, required: true },
    note: { type: String, maxlength: 1000, default: '' },
    grade: { type: Number, min: 0, default: null },
    feedback: { type: String, maxlength: 1000, default: null },
    gradedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One submission per student per assignment; resubmitting replaces the file.
submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });

export const SubmissionModel = mongoose.model<Submission>(
  'Submission',
  submissionSchema,
);
