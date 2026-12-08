import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface QuizAnswer {
  questionId: Types.ObjectId;
  selectedIndex: number;
}

export interface QuizAttempt {
  quiz: Types.ObjectId;
  course: Types.ObjectId;
  student: Types.ObjectId;
  answers: QuizAnswer[];
  score: number;
  totalPoints: number;
  percentage: number;
  passed: boolean;
  startedAt: Date;
  /** Fixed when the attempt starts, so editing the quiz cannot move the deadline. */
  expiresAt: Date | null;
  /** Null while the attempt is open. Set once, when it is graded. */
  submittedAt: Date | null;
  /** True when the attempt was graded because the timer ran out. */
  expired: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type QuizAttemptDocument = HydratedDocument<QuizAttempt>;

const answerSchema = new Schema<QuizAnswer>(
  {
    questionId: { type: Schema.Types.ObjectId, required: true },
    selectedIndex: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const attemptSchema = new Schema<QuizAttempt>(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    answers: { type: [answerSchema], default: [] },
    score: { type: Number, default: 0, min: 0 },
    totalPoints: { type: Number, default: 0, min: 0 },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    passed: { type: Boolean, default: false },
    startedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    expired: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// One open attempt per student per quiz, enforced by the database: two starts
// that race each other cannot both insert an open attempt.
attemptSchema.index(
  { quiz: 1, student: 1 },
  { unique: true, partialFilterExpression: { submittedAt: null } },
);

export const QuizAttemptModel = mongoose.model<QuizAttempt>(
  'QuizAttempt',
  attemptSchema,
);
