import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../lib/logger';

let memoryServer: { stop: () => Promise<unknown>; getUri: () => string } | null = null;

export async function connectDb(): Promise<{ inMemory: boolean }> {
  let uri = env.MONGO_URI;
  let inMemory = false;

  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const server = await MongoMemoryServer.create({ instance: { dbName: 'flowmetrics' } });
    uri = server.getUri();
    memoryServer = server;
    inMemory = true;
    logger.warn('MONGO_URI is empty — started an in-process MongoDB. Data is discarded on shutdown.');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000 });
  logger.info({ inMemory }, 'MongoDB connected');
  return { inMemory };
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function isDbReady(): boolean {
  return mongoose.connection.readyState === 1;
}
