import { connectDb, disconnectDb } from '../db/mongo';
import { logger } from '../lib/logger';
import { demoAccounts, seedAll } from './seedData';

async function main(): Promise<void> {
  const confirmed = process.argv.includes('--yes');
  if (!confirmed) {
    logger.error('This wipes employees, activity, devices, screenshots and products. Re-run with --yes to confirm.');
    process.exit(1);
  }

  await connectDb();
  const result = await seedAll({ wipe: true });

  logger.info(result, 'demo data ready');
  for (const account of demoAccounts()) {
    logger.info(`${account.role}: ${account.email} / ${account.password}`);
  }
  await disconnectDb();
}

void main().catch((err) => {
  logger.error({ err }, 'seed failed');
  process.exit(1);
});
