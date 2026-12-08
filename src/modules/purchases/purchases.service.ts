import { Types } from 'mongoose';
import { CourseModel, type CourseDocument } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import {
  PurchaseModel,
  type PurchaseDocument,
  type PurchaseMethod,
  type PurchaseStatus,
} from '../../models/Purchase';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import { findOrFail, type Actor } from '../courses/courses.service';
import { notify } from '../notifications/notifications.service';
import { sendOrderConfirmed, sendOrderCreated } from '../mail/mail.service';

export interface PaymentMethodInfo {
  code: PurchaseMethod;
  name: { en: string; ar: string };
  instructions: { en: string; ar: string };
}

/**
 * Offline payment options. The student pays outside the app, keeps the order
 * code, and an admin confirms the money arrived to unlock the course.
 */
export const PAYMENT_METHODS: PaymentMethodInfo[] = [
  {
    code: 'vodafone_cash',
    name: { en: 'Vodafone Cash', ar: 'فودافون كاش' },
    instructions: {
      en: 'Send the amount to the center wallet, then give the order code to the admin.',
      ar: 'حوّل المبلغ على محفظة المركز، وبعدها ابعت كود الطلب للأدمن.',
    },
  },
  {
    code: 'instapay',
    name: { en: 'InstaPay', ar: 'إنستاباي' },
    instructions: {
      en: 'Transfer the amount by InstaPay and put the order code in the note.',
      ar: 'حوّل المبلغ بإنستاباي واكتب كود الطلب في الملاحظات.',
    },
  },
  {
    code: 'bank_transfer',
    name: { en: 'Bank transfer', ar: 'تحويل بنكي' },
    instructions: {
      en: 'Transfer to the center bank account and keep the receipt with the order code.',
      ar: 'حوّل على حساب المركز البنكي واحتفظ بالإيصال مع كود الطلب.',
    },
  },
  {
    code: 'cash',
    name: { en: 'Cash at the center', ar: 'كاش في المركز' },
    instructions: {
      en: 'Pay at the reception desk and give the order code to the admin.',
      ar: 'ادفع في الاستقبال وابعت كود الطلب للأدمن.',
    },
  },
  {
    code: 'other',
    name: { en: 'Another way', ar: 'طريقة تانية' },
    instructions: {
      en: 'Agree the method with the admin, then share the order code with them.',
      ar: 'اتفق مع الأدمن على الطريقة، وبعدها ابعتله كود الطلب.',
    },
  },
];

export function listPaymentMethods(): PaymentMethodInfo[] {
  return PAYMENT_METHODS;
}

/** The English label for a method, for places that only have the code. */
export function methodLabel(method: PurchaseMethod): string {
  return PAYMENT_METHODS.find((item) => item.code === method)?.name.en ?? method;
}

function makeReference(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const noise = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `LMS-${stamp}-${noise}`;
}

function toPublicPurchase(purchase: PurchaseDocument, course?: CourseDocument | null) {
  return {
    id: purchase.id as string,
    reference: purchase.reference,
    amount: purchase.amount,
    currency: purchase.currency,
    method: purchase.method,
    status: purchase.status,
    note: purchase.note ?? '',
    course: course
      ? { id: course.id as string, title: course.title }
      : { id: purchase.course.toString(), title: '' },
    paidAt: purchase.paidAt ?? null,
    createdAt: purchase.createdAt,
  };
}

export async function requestPurchase(
  actor: Actor,
  courseId: string,
  input: { method: PurchaseMethod; note?: string },
) {
  const course = await findOrFail(courseId);

  if (course.status !== 'published') {
    throw new ApiError(404, 'Course not found');
  }
  if (course.instructor.toString() === actor.id) {
    throw new ApiError(400, 'You already have access to this course');
  }
  if (course.price <= 0) {
    throw new ApiError(400, 'This course is free, enroll directly instead');
  }

  const student = new Types.ObjectId(actor.id);

  const enrolled = await EnrollmentModel.findOne({ student, course: course._id });
  if (enrolled) {
    throw new ApiError(409, 'You are already enrolled in this course');
  }

  const open = await PurchaseModel.findOne({
    student,
    course: course._id,
    status: { $in: ['pending', 'paid'] },
  });
  if (open) {
    throw new ApiError(
      409,
      open.status === 'paid'
        ? 'You already bought this course'
        : 'You already have an open order for this course',
    );
  }

  const purchase = await PurchaseModel.create({
    student,
    course: course._id,
    amount: course.price,
    currency: course.currency,
    method: input.method,
    note: input.note ?? '',
    status: 'pending',
    reference: makeReference(),
  });

  const studentUser = await UserModel.findById(student);
  if (studentUser) {
    sendOrderCreated({
      to: studentUser.email,
      studentName: studentUser.name,
      courseTitle: course.title,
      amount: purchase.amount,
      currency: purchase.currency,
      method: methodLabel(purchase.method),
      reference: purchase.reference,
    });
  }

  return toPublicPurchase(purchase, course);
}

export async function listMyPurchases(actor: Actor) {
  const purchases = await PurchaseModel.find({
    student: new Types.ObjectId(actor.id),
  }).sort({ createdAt: -1 });

  const courses = await CourseModel.find({
    _id: { $in: purchases.map((purchase) => purchase.course) },
  });
  const byId = new Map(courses.map((course) => [course.id as string, course]));

  return purchases.map((purchase) =>
    toPublicPurchase(purchase, byId.get(purchase.course.toString()) ?? null),
  );
}

async function findPurchase(id: string): Promise<PurchaseDocument> {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'Order not found');
  }
  const purchase = await PurchaseModel.findById(id);
  if (!purchase) {
    throw new ApiError(404, 'Order not found');
  }
  return purchase;
}

export async function getPurchase(id: string, actor: Actor) {
  const purchase = await findPurchase(id);
  const isOwner = purchase.student.toString() === actor.id;
  if (actor.role !== 'admin' && !isOwner) {
    throw new ApiError(403, 'You can only see your own orders');
  }
  const course = await CourseModel.findById(purchase.course);
  return toPublicPurchase(purchase, course);
}

export async function cancelPurchase(id: string, actor: Actor) {
  const purchase = await findPurchase(id);
  const isOwner = purchase.student.toString() === actor.id;

  if (actor.role !== 'admin' && !isOwner) {
    throw new ApiError(403, 'You can only cancel your own orders');
  }
  if (purchase.status !== 'pending') {
    throw new ApiError(409, `This order is already ${purchase.status}`);
  }

  purchase.status = 'cancelled';
  await purchase.save();

  const course = await CourseModel.findById(purchase.course);
  return toPublicPurchase(purchase, course);
}

/** Admin only: the money arrived, so unlock the course. */
export async function confirmPurchase(id: string, actor: Actor) {
  if (actor.role !== 'admin') {
    throw new ApiError(403, 'Only an admin can confirm a payment');
  }

  const purchase = await findPurchase(id);
  if (purchase.status === 'paid') {
    throw new ApiError(409, 'This order is already confirmed');
  }
  if (purchase.status !== 'pending') {
    throw new ApiError(409, `This order is ${purchase.status} and cannot be confirmed`);
  }

  purchase.status = 'paid';
  purchase.paidAt = new Date();
  purchase.confirmedBy = new Types.ObjectId(actor.id);
  await purchase.save();

  const existing = await EnrollmentModel.findOne({
    student: purchase.student,
    course: purchase.course,
  });
  if (!existing) {
    await EnrollmentModel.create({
      student: purchase.student,
      course: purchase.course,
      completedLessons: [],
    });
  }

  const course = await CourseModel.findById(purchase.course);
  const student = await UserModel.findById(purchase.student);

  await notify([purchase.student], 'order.confirmed', {
    purchaseId: purchase.id as string,
    reference: purchase.reference,
    courseId: purchase.course.toString(),
    courseTitle: course?.title ?? '',
  });

  if (student) {
    sendOrderConfirmed({
      to: student.email,
      studentName: student.name,
      courseTitle: course?.title ?? '',
    });
  }

  return {
    ...toPublicPurchase(purchase, course),
    student: student
      ? { id: student.id as string, name: student.name, email: student.email }
      : { id: purchase.student.toString(), name: 'Unknown', email: '' },
  };
}

export async function listAllPurchases(query: { status?: PurchaseStatus }) {
  const filter: Record<string, unknown> = {};
  if (query.status) {
    filter.status = query.status;
  }

  const purchases = await PurchaseModel.find(filter).sort({ createdAt: -1 }).limit(200);
  const courses = await CourseModel.find({
    _id: { $in: purchases.map((purchase) => purchase.course) },
  });
  const students = await UserModel.find({
    _id: { $in: purchases.map((purchase) => purchase.student) },
  });

  const courseById = new Map(courses.map((course) => [course.id as string, course]));
  const studentById = new Map(students.map((student) => [student.id as string, student]));

  return purchases.map((purchase) => {
    const student = studentById.get(purchase.student.toString());
    return {
      ...toPublicPurchase(purchase, courseById.get(purchase.course.toString()) ?? null),
      student: student
        ? { id: student.id as string, name: student.name, email: student.email }
        : { id: purchase.student.toString(), name: 'Unknown', email: '' },
    };
  });
}

/** What the student has paid for, keyed by course id. */
export async function paidCourseIds(studentId: string): Promise<Set<string>> {
  const purchases = await PurchaseModel.find({
    student: new Types.ObjectId(studentId),
    status: 'paid',
  });
  return new Set(purchases.map((purchase) => purchase.course.toString()));
}
