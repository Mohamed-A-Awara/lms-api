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
    score: { type: Number, required: true, min: 0 },
    totalPoints: { type: Number, required: true, min: 1 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    passed: { type: Boolean, required: true },
  },
  { timestamps: true },
);

export const QuizAttemptModel = mongoose.model<QuizAttempt>(
  'QuizAttempt',
  attemptSchema,
);
