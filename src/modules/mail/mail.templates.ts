export interface MailContent {
  subject: string;
  text: string;
}

export interface OrderCreatedFacts {
  studentName: string;
  courseTitle: string;
  amount: number;
  currency: string;
  method: string;
  reference: string;
}

export interface OrderConfirmedFacts {
  studentName: string;
  courseTitle: string;
}

export interface GradePostedFacts {
  studentName: string;
  courseTitle: string;
  assignmentTitle: string;
  grade: number;
  maxPoints: number;
  feedback: string | null;
}

export interface NewSubmissionFacts {
  instructorName: string;
  studentName: string;
  courseTitle: string;
  assignmentTitle: string;
  fileName: string;
}

const SIGN_OFF = ['', 'Northlight'];

function lines(...parts: string[]): string {
  return parts.join('\n');
}

export function orderCreatedEmail(facts: OrderCreatedFacts): MailContent {
  return {
    subject: `Order ${facts.reference} received: ${facts.courseTitle}`,
    text: lines(
      `Hi ${facts.studentName},`,
      '',
      `We have your order for "${facts.courseTitle}".`,
      '',
      `Course: ${facts.courseTitle}`,
      `Amount: ${facts.amount} ${facts.currency}`,
      `Payment method: ${facts.method}`,
      `Reference: ${facts.reference}`,
      '',
      `Quote the reference ${facts.reference} when you pay, so we can match the money to your order.`,
      'The course opens as soon as we confirm the payment.',
      ...SIGN_OFF,
    ),
  };
}

export function orderConfirmedEmail(facts: OrderConfirmedFacts): MailContent {
  return {
    subject: `${facts.courseTitle} is open`,
    text: lines(
      `Hi ${facts.studentName},`,
      '',
      `We confirmed your payment for "${facts.courseTitle}".`,
      'The course is open now: sign in, open it from your courses and start with the first lesson.',
      ...SIGN_OFF,
    ),
  };
}

export function gradePostedEmail(facts: GradePostedFacts): MailContent {
  return {
    subject: `Your grade for ${facts.assignmentTitle}`,
    text: lines(
      `Hi ${facts.studentName},`,
      '',
      `Your work on "${facts.assignmentTitle}" in ${facts.courseTitle} has been graded.`,
      '',
      `Grade: ${facts.grade} / ${facts.maxPoints}`,
      `Feedback: ${facts.feedback?.trim() ? facts.feedback : 'No written feedback.'}`,
      '',
      'You can open the graded submission from the assignments page.',
      ...SIGN_OFF,
    ),
  };
}

export function newSubmissionEmail(facts: NewSubmissionFacts): MailContent {
  return {
    subject: `New submission: ${facts.assignmentTitle}`,
    text: lines(
      `Hi ${facts.instructorName},`,
      '',
      `${facts.studentName} submitted work for "${facts.assignmentTitle}" in ${facts.courseTitle}.`,
      '',
      `Student: ${facts.studentName}`,
      `Assignment: ${facts.assignmentTitle}`,
      `File: ${facts.fileName}`,
      '',
      'Open the assignment in your teaching page to download the file and grade it.',
      ...SIGN_OFF,
    ),
  };
}
