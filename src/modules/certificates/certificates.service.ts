import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import {
  CertificateModel,
  type CertificateDocument,
} from '../../models/Certificate';
import { CourseModel } from '../../models/Course';
import { EnrollmentModel } from '../../models/Enrollment';
import { UserModel } from '../../models/User';
import { ApiError } from '../../middleware/error';
import type { Actor } from '../courses/courses.service';
import { renderCertificatePdf } from './certificate.pdf';

/**
 * The alphabet leaves out I, O, 0 and 1, so a code read over the phone or
 * copied off a printed page has no pair that can be mistaken for another.
 */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = /^NL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const CODE_ATTEMPTS = 5;

export interface PublicCertificate {
  id: string;
  code: string;
  courseId: string;
  courseTitle: string;
  issuedAt: Date;
  downloadUrl: string;
}

export interface CertificateVerification {
  valid: true;
  studentName: string;
  courseTitle: string;
  instructorName: string;
  issuedAt: Date;
}

function group(): string {
  let value = '';
  for (let index = 0; index < 4; index += 1) {
    value += CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length));
  }
  return value;
}

/** A short code a person can read out loud: NL-7K2M-9Q4X. */
export function generateCode(): string {
  return `NL-${group()}-${group()}`;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

export function toPublicCertificate(certificate: CertificateDocument): PublicCertificate {
  return {
    id: certificate.id as string,
    code: certificate.code,
    courseId: certificate.course.toString(),
    courseTitle: certificate.courseTitle,
    issuedAt: certificate.issuedAt,
    downloadUrl: `/api/certificates/${certificate.id as string}/pdf`,
  };
}

async function issue(
  studentId: string,
  courseId: string,
): Promise<CertificateDocument | null> {
  if (!Types.ObjectId.isValid(studentId) || !Types.ObjectId.isValid(courseId)) {
    return null;
  }

  const student = new Types.ObjectId(studentId);
  const course = new Types.ObjectId(courseId);

  const existing = await CertificateModel.findOne({ student, course });
  if (existing) {
    return existing;
  }

  const [courseDocument, enrollment, studentDocument] = await Promise.all([
    CourseModel.findById(course),
    EnrollmentModel.findOne({ student, course }),
    UserModel.findById(student),
  ]);

  // A certificate is only for a published course the student is actually in.
  if (!courseDocument || courseDocument.status !== 'published' || !enrollment) {
    return null;
  }
  if (!studentDocument) {
    return null;
  }

  const instructor = await UserModel.findById(courseDocument.instructor).select('name');

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    try {
      return await CertificateModel.create({
        student,
        course,
        code: generateCode(),
        studentName: studentDocument.name,
        courseTitle: courseDocument.title,
        instructorName: instructor?.name ?? 'Northlight instructor',
        issuedAt: new Date(),
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
      // Either the code was taken (try another) or the pair already exists
      // because a concurrent request finished the same course first.
      const raced = await CertificateModel.findOne({ student, course });
      if (raced) {
        return raced;
      }
    }
  }

  throw new Error('Could not allocate a certificate code');
}

/**
 * Called from the lesson-completion path once progress reaches 100.
 *
 * A certificate is a side effect of finishing a course, so nothing here is
 * allowed to turn a successful lesson completion into an error response.
 */
export async function issueCertificateForCompletion(
  studentId: string,
  courseId: string,
): Promise<void> {
  try {
    await issue(studentId, courseId);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to issue a certificate', error);
  }
}

export async function listMyCertificates(actor: Actor): Promise<PublicCertificate[]> {
  const certificates = await CertificateModel.find({
    student: new Types.ObjectId(actor.id),
  }).sort({ issuedAt: -1 });

  return certificates.map(toPublicCertificate);
}

export async function verify(code: string): Promise<CertificateVerification> {
  const normalized = code.trim().toUpperCase();
  if (!CODE_PATTERN.test(normalized)) {
    throw new ApiError(404, 'Certificate not found');
  }

  const certificate = await CertificateModel.findOne({ code: normalized });
  if (!certificate) {
    throw new ApiError(404, 'Certificate not found');
  }

  return {
    valid: true,
    studentName: certificate.studentName,
    courseTitle: certificate.courseTitle,
    instructorName: certificate.instructorName,
    issuedAt: certificate.issuedAt,
  };
}

export interface CertificateDownload {
  buffer: Buffer;
  filename: string;
}

export async function downloadPdf(
  actor: Actor,
  certificateId: string,
): Promise<CertificateDownload> {
  if (!Types.ObjectId.isValid(certificateId)) {
    throw new ApiError(404, 'Certificate not found');
  }

  const certificate = await CertificateModel.findById(certificateId);
  if (!certificate) {
    throw new ApiError(404, 'Certificate not found');
  }

  // The code is public and the PDF is not: the PDF carries the full names, so
  // only the student it belongs to and an admin may fetch it.
  if (certificate.student.toString() !== actor.id && actor.role !== 'admin') {
    throw new ApiError(403, 'You can only download your own certificates');
  }

  const buffer = await renderCertificatePdf({
    code: certificate.code,
    studentName: certificate.studentName,
    courseTitle: certificate.courseTitle,
    instructorName: certificate.instructorName,
    issuedAt: certificate.issuedAt,
  });

  return {
    buffer,
    filename: `Northlight-Certificate-${certificate.code}.pdf`,
  };
}
