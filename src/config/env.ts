import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';

// Mail is optional. All three of host, user and password have to be set before
// anything is actually sent; otherwise the mailer records messages instead.
const smtpHost = (process.env.SMTP_HOST ?? '').trim();
const smtpUser = (process.env.SMTP_USER ?? '').trim();
const smtpPass = process.env.SMTP_PASS ?? '';
const smtpPort = Number(process.env.SMTP_PORT ?? 587);

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT ?? 5000),
  mongoUri: isProduction
    ? required('MONGO_URI')
    : (process.env.MONGO_URI ?? 'mongodb://localhost:27017/lms'),
  jwt: {
    accessSecret: isProduction
      ? required('JWT_ACCESS_SECRET')
      : (process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret'),
    refreshSecret: isProduction
      ? required('JWT_REFRESH_SECRET')
      : (process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret'),
    accessTtl: process.env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTtl: process.env.REFRESH_TOKEN_TTL ?? '7d',
  },
  // Printed at the foot of every certificate. Empty means the footer only
  // carries the code; set it to the public verify page in a deployment.
  certificateVerifyUrl: (process.env.CERTIFICATE_VERIFY_URL ?? '').trim(),
  mail: {
    from: process.env.MAIL_FROM ?? 'no-reply@northlight.local',
    smtp:
      smtpHost && smtpUser && smtpPass
        ? {
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            user: smtpUser,
            pass: smtpPass,
          }
        : null,
  },
};
