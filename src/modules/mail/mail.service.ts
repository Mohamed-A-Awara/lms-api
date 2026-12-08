import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import {
  gradePostedEmail,
  newSubmissionEmail,
  orderConfirmedEmail,
  orderCreatedEmail,
  type GradePostedFacts,
  type NewSubmissionFacts,
  type OrderConfirmedFacts,
  type OrderCreatedFacts,
} from './mail.templates';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface OutboxMessage extends MailMessage {
  from: string;
  sentAt: Date;
}

/** How many recorded messages the development outbox keeps. */
export const OUTBOX_LIMIT = 50;

const outbox: OutboxMessage[] = [];
const inFlight = new Set<Promise<void>>();

const smtpConfigured = env.mail.smtp !== null;

// With SMTP settings the mail leaves the process. Without them every message
// goes through nodemailer's JSON transport, which formats the mail and records
// it instead of opening a connection, so local runs and CI need no mail server.
const transporter: Transporter = nodemailer.createTransport(
  env.mail.smtp
    ? {
        host: env.mail.smtp.host,
        port: env.mail.smtp.port,
        secure: env.mail.smtp.secure,
        auth: { user: env.mail.smtp.user, pass: env.mail.smtp.pass },
      }
    : { jsonTransport: true },
);

function record(message: MailMessage): void {
  outbox.unshift({ ...message, from: env.mail.from, sentAt: new Date() });
  if (outbox.length > OUTBOX_LIMIT) {
    outbox.length = OUTBOX_LIMIT;
  }
}

/** The messages that would have been sent, newest first. Empty with SMTP on. */
export function getOutbox(): OutboxMessage[] {
  return outbox.map((message) => ({ ...message }));
}

export function resetOutbox(): void {
  outbox.length = 0;
}

export async function sendMail(message: MailMessage): Promise<void> {
  try {
    await transporter.sendMail({
      from: env.mail.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
    if (!smtpConfigured) {
      record(message);
    }
  } catch (error) {
    // Mail is a courtesy, not part of the transaction. A dead mail server must
    // never fail the request that triggered it.
    // eslint-disable-next-line no-console
    console.error(`Mail to ${message.to} failed: ${message.subject}`, error);
  }
}

/** Send in the background so a slow SMTP server cannot hold a response open. */
function queue(message: MailMessage): void {
  const task = sendMail(message);
  inFlight.add(task);
  void task.finally(() => inFlight.delete(task));
}

/** Wait for every queued message. Tests use this instead of sleeping. */
export async function flushMail(): Promise<void> {
  while (inFlight.size > 0) {
    await Promise.all([...inFlight]);
  }
}

export function sendOrderCreated(
  facts: OrderCreatedFacts & { to: string },
): void {
  queue({ to: facts.to, ...orderCreatedEmail(facts) });
}

export function sendOrderConfirmed(
  facts: OrderConfirmedFacts & { to: string },
): void {
  queue({ to: facts.to, ...orderConfirmedEmail(facts) });
}

export function sendGradePosted(facts: GradePostedFacts & { to: string }): void {
  queue({ to: facts.to, ...gradePostedEmail(facts) });
}

export function sendNewSubmission(
  facts: NewSubmissionFacts & { to: string },
): void {
  queue({ to: facts.to, ...newSubmissionEmail(facts) });
}
