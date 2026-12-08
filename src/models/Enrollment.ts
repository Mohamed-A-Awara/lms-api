import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

export interface Enrollment {
  student: Types.ObjectId;
  course: Types.ObjectId;
  completedLessons: Types.ObjectId[];
  /** Quizzes on this course the student has passed. */
  passedQuizIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export type EnrollmentDocument = HydratedDocument<Enrollment>;

const enrollmentSchema = new Schema<Enrollment>(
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
    completedLessons: {
      type: [Schema.Types.ObjectId],
      ref: 'Lesson',
      default: [],
    },
    passedQuizIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Quiz',
      default: [],
    },
  },
  { timestamps: true },
);

// One enrollment per student per course, enforced by the database.
enrollmentSchema.index({ student: 1, course: 1 }, { unique: true });

export const EnrollmentModel = mongoose.model<Enrollment>(
  'Enrollment',
  enrollmentSchema,
);
