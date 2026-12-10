import { createServer } from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { attachRealtime } from './realtime/socket';
import mongoose from 'mongoose';

const app = createApp();
let databaseConnection: Promise<void> | null = null;

async function ensureDatabaseConnection(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  databaseConnection ??= connectDatabase(env.mongoUri).catch((error) => {
    databaseConnection = null;
    throw error;
  });
  await databaseConnection;
}

app.use((_req, _res, next) => {
  void ensureDatabaseConnection().then(() => next()).catch(next);
});

async function main(): Promise<void> {
  await ensureDatabaseConnection();

  // Socket.IO shares the HTTP server Express listens on, so the browser
  // connects to the same origin it already uses for the API.
  const server = createServer(app);
  const io = attachRealtime(server);

  server.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`lms-api listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    // eslint-disable-next-line no-console
    console.log(`${signal} received, shutting down`);
    await io.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

if (require.main === module) {
  main().catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Failed to start server', error);
    process.exit(1);
  });
}

export default app;
