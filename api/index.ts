import type { IncomingMessage, ServerResponse } from 'node:http';

// The app refuses to load without these in production, and a missing one
// otherwise surfaces as an opaque FUNCTION_INVOCATION_FAILED. Checking first
// turns that into a readable error naming the variable.
const REQUIRED_ENV = ['MONGO_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const missing = REQUIRED_ENV.filter((name) => !(process.env[name] ?? '').trim());

  if (process.env.NODE_ENV === 'production' && missing.length > 0) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'MISSING_ENV',
          message: `Missing environment variable: ${missing.join(', ')}`,
          build: 'env-diagnostic-1',
        },
      }),
    );
    return;
  }

  try {
    const { default: app } = await import('../src/server');
    await app(req, res);
  } catch (error) {
    if (res.headersSent) return;
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'FUNCTION_INIT_FAILED',
          message: String((error as Error)?.message ?? error),
          build: 'env-diagnostic-2',
        },
      }),
    );
  }
}
