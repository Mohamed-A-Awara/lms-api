import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export const QUESTION_TYPES = ['multiple-choice', 'true-false'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface QuizQuestion {
  _id?: Types.ObjectId;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  points: number;
}

export interface Quiz {
  course: Types.ObjectId;
  title: string;
  description: string;
  passingScore: number;
  /** Minutes a student gets once they start an attempt. Null means untimed. */
  timeLimitMinutes: number | null;
  questions: QuizQuestion[];
  createdAt: Date;
  updatedAt: Date;
}

export type QuizDocument = HydratedDocument<Quiz>;

const questionSchema = new Schema<QuizQuestion>(
  {
    type: { type: String, enum: QUESTION_TYPES, default: 'multiple-choice' },
    prompt: { type: String, required: true, trim: true, maxlength: 500 },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (options: string[]) => options.length >= 2 && options.length <= 6,
        message: 'A question needs between 2 and 6 options',
      },
    },
    correctIndex: { type: Number, required: true, min: 0 },
    points: { type: Number, default: 1, min: 1, max: 100 },
  },
  { _id: true },
);

const quizSchema = new Schema<Quiz>(
  {
    course: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    passingScore: { type: Number, default: 60, min: 0, max: 100 },
    timeLimitMinutes: {
      type: Number,
      default: null,
      min: 1,
      max: 600,
      validate: {
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: 'A time limit is a whole number of minutes',
      },
    },
    questions: {
      type: [questionSchema],
      required: true,
      validate: {
        validator: (questions: QuizQuestion[]) => questions.length >= 1,
        message: 'A quiz needs at least one question',
      },
    },
  },
  { timestamps: true },
);

export const QuizModel = mongoose.model<Quiz>('Quiz', quizSchema);
