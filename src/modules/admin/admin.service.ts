import { Types } from 'mongoose';
import { AssignmentModel } from '../../models/Assignment';
import { CourseModel } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import { LessonModel } from '../../models/Lesson';
import { PurchaseModel } from '../../models/Purchase';
import { QuizModel } from '../../models/Quiz';
import { SubmissionModel } from '../../models/Submission';
import { ROLES, UserModel, type Role } from '../../models/User';
import { ApiError } from '../../middleware/error';

export async function overview() {
  const [
    usersByRole,
    coursesTotal,
    coursesPublished,
    lessonsTotal,
    enrollmentsTotal,
    assignmentsTotal,
    submissionsTotal,
    quizzesTotal,
    purchasesByStatus,
    revenueRows,
  ] = await Promise.all([
    UserModel.aggregate<{ _id: Role; total: number }>([
      { $group: { _id: '$role', total: { $sum: 1 } } },
    ]),
    CourseModel.countDocuments(),
    CourseModel.countDocuments({ status: 'published' }),
    LessonModel.countDocuments(),
    EnrollmentModel.countDocuments(),
    AssignmentModel.countDocuments(),
    SubmissionModel.countDocuments(),
    QuizModel.countDocuments(),
    PurchaseModel.aggregate<{ _id: string; total: number; amount: number }>([
      { $group: { _id: '$status', total: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    PurchaseModel.aggregate<{ _id: string; amount: number }>([
      { $match: { status: 'paid' } },
      { $group: { _id: '$currency', amount: { $sum: '$amount' } } },
    ]),
  ]);

  const roles: Record<Role, number> = { admin: 0, instructor: 0, student: 0 };
  for (const row of usersByRole) {
    roles[row._id] = row.total;
  }

  const purchases: Record<string, { count: number; amount: number }> = {
    pending: { count: 0, amount: 0 },
    paid: { count: 0, amount: 0 },
    cancelled: { count: 0, amount: 0 },
    refunded: { count: 0, amount: 0 },
  };
  for (const row of purchasesByStatus) {
    purchases[row._id] = { count: row.total, amount: row.amount };
  }

  return {
    users: {
      total: roles.admin + roles.instructor + roles.student,
      byRole: roles,
    },
    courses: { total: coursesTotal, published: coursesPublished },
    lessons: lessonsTotal,
    enrollments: enrollmentsTotal,
    assignments: assignmentsTotal,
    submissions: submissionsTotal,
    quizzes: quizzesTotal,
    purchases,
    revenue: revenueRows.map((row) => ({ currency: row._id, amount: row.amount })),
  };
}

export interface ListUsersQuery {
  role?: Role;
  search?: string;
  page: number;
  limit: number;
}

export async function listUsers(query: ListUsersQuery) {
  const filter: Record<string, unknown> = {};
  if (query.role) {
    filter.role = query.role;
  }
  if (query.search) {
    const rx = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, users] = await Promise.all([
    UserModel.countDocuments(filter),
    UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
  ]);

  const ids = users.map((user) => user._id);

  const [enrollmentCounts, courseCounts, purchaseCounts] = await Promise.all([
    EnrollmentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { student: { $in: ids } } },
      { $group: { _id: '$student', total: { $sum: 1 } } },
    ]),
    CourseModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { instructor: { $in: ids } } },
      { $group: { _id: '$instructor', total: { $sum: 1 } } },
    ]),
    PurchaseModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { student: { $in: ids }, status: 'paid' } },
      { $group: { _id: '$student', total: { $sum: 1 } } },
    ]),
  ]);

  const enrollmentsBy = new Map(
    enrollmentCounts.map((row) => [row._id.toString(), row.total]),
  );
  const coursesBy = new Map(courseCounts.map((row) => [row._id.toString(), row.total]));
  const purchasesBy = new Map(
    purchaseCounts.map((row) => [row._id.toString(), row.total]),
  );

  return {
    page: query.page,
    limit: query.limit,
    total,
    users: users.map((user) => {
      const id = user.id as string;
      return {
        id,
        name: user.name,
        email: user.email,
        role: user.role,
        joinedAt: user.createdAt,
        enrollments: enrollmentsBy.get(id) ?? 0,
        coursesTaught: coursesBy.get(id) ?? 0,
        purchases: purchasesBy.get(id) ?? 0,
      };
    }),
  };
}

export async function setUserRole(id: string, role: Role) {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'User not found');
  }
  if (!ROLES.includes(role)) {
    throw new ApiError(422, 'role: pick admin, instructor or student');
  }

  const user = await UserModel.findById(id);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  user.role = role;
  await user.save();

  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export async function listCourses() {
  const courses = await CourseModel.find().sort({ createdAt: -1 }).limit(200);
  const ids = courses.map((course) => course._id);

  const [enrollmentCounts, purchaseCounts, instructors] = await Promise.all([
    EnrollmentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
      { $match: { course: { $in: ids } } },
      { $group: { _id: '$course', total: { $sum: 1 } } },
    ]),
    PurchaseModel.aggregate<{ _id: Types.ObjectId; total: number; amount: number }>([
      { $match: { course: { $in: ids }, status: 'paid' } },
      {
        $group: {
          _id: '$course',
          total: { $sum: 1 },
          amount: { $sum: '$amount' },
        },
      },
    ]),
    UserModel.find({ _id: { $in: courses.map((course) => course.instructor) } }),
  ]);

  const enrollmentsBy = new Map(
    enrollmentCounts.map((row) => [row._id.toString(), row.total]),
  );
  const purchasesBy = new Map(
    purchaseCounts.map((row) => [row._id.toString(), row]),
  );
  const instructorBy = new Map(instructors.map((user) => [user.id as string, user]));

  return courses.map((course) => {
    const id = course.id as string;
    const instructor = instructorBy.get(course.instructor.toString());
    const purchase = purchasesBy.get(id);
    return {
      id,
      title: course.title,
      status: course.status,
      price: course.price,
      currency: course.currency,
      lessonsCount: course.lessonsCount,
      instructor: instructor
        ? { id: instructor.id as string, name: instructor.name }
        : { id: course.instructor.toString(), name: 'Unknown' },
      students: enrollmentsBy.get(id) ?? 0,
      paidOrders: purchase?.total ?? 0,
      revenue: purchase?.amount ?? 0,
      createdAt: course.createdAt,
    };
  });
}
