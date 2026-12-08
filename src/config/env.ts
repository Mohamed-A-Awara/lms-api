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
};
