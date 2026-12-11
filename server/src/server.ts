import http from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './db/mongo';
import { logger } from './lib/logger';
import { initSockets } from './sockets/hub';
import { startJobs } from './jobs';
import { seedIfEmpty } from './scripts/seedData';

async function main(): Promise<void> {
  await connectDb();

  if (env.AUTO_SEED) {
    const seeded = await seedIfEmpty();
    if (seeded) logger.info('seeded demo company, employees and 14 days of activity');
  }

  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);

  if (env.RUN_JOBS) startJobs();

  server.listen(env.PORT, () => {
    logger.info(`Sugmya Metrics API on http://localhost:${env.PORT} — docs at /docs`);
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await disconnectDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((err) => {
  logger.error({ err }, 'server failed to start');
  process.exit(1);
});
