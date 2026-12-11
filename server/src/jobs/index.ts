import cron from 'node-cron';
import dayjs from 'dayjs';
import { logger } from '../lib/logger';
import { DeviceModel } from '../models/Device';
import { ActivityEventModel } from '../models/ActivityEvent';
import { ScreenshotModel } from '../models/Screenshot';
import { getCompany, getSettings } from '../services/classifyService';
import { recomputeDailySummary } from '../services/summaryService';
import { removeScreenshotAsset } from '../services/screenshotService';
import { emitDeviceStatus } from '../sockets/hub';
import { todayIn } from '../lib/time';

async function offlineSweep(): Promise<void> {
  const settings = await getSettings();
  const cutoff = new Date(Date.now() - settings.offlineAfterSec * 1000);
  const stale = await DeviceModel.find({ status: { $ne: 'offline' }, lastHeartbeatAt: { $lt: cutoff } });

  for (const device of stale) {
    device.status = 'offline';
    await device.save();
    await emitDeviceStatus({
      deviceId: String(device._id),
      employeeId: String(device.employeeId),
      status: 'offline',
      lastState: device.lastState,
      lastApp: device.lastApp,
      lastHeartbeatAt: (device.lastHeartbeatAt ?? new Date()).toISOString(),
    });
  }
  if (stale.length > 0) logger.info({ count: stale.length }, 'marked devices offline');
}

/** Safety net: agent ingests already recompute, this covers anything a failed ingest left stale. */
async function refreshTodaySummaries(): Promise<void> {
  const company = await getCompany();
  const date = todayIn(company.timezone);
  const employeeIds = await ActivityEventModel.distinct('employeeId', { sessionDate: date });
  for (const employeeId of employeeIds) {
    await recomputeDailySummary(String(employeeId), date);
  }
  if (employeeIds.length > 0) logger.debug({ date, employees: employeeIds.length }, 'refreshed today summaries');
}

async function retentionCleanup(): Promise<void> {
  const settings = await getSettings();
  const screenshotCutoff = dayjs().subtract(settings.retentionDays, 'day').toDate();
  const eventCutoff = dayjs().subtract(settings.eventRetentionDays, 'day').toDate();

  const oldScreenshots = await ScreenshotModel.find({ capturedAt: { $lt: screenshotCutoff } })
    .select('storage filePath publicId')
    .lean();
  for (const shot of oldScreenshots) await removeScreenshotAsset(shot);
  const removedShots = await ScreenshotModel.deleteMany({ capturedAt: { $lt: screenshotCutoff } });
  const removedEvents = await ActivityEventModel.deleteMany({ startedAt: { $lt: eventCutoff } });

  logger.info(
    { screenshots: removedShots.deletedCount, events: removedEvents.deletedCount },
    'retention cleanup complete',
  );
}

export function startJobs(): void {
  cron.schedule('* * * * *', () => {
    void offlineSweep().catch((err) => logger.error({ err }, 'offline sweep failed'));
  });
  cron.schedule('*/10 * * * *', () => {
    void refreshTodaySummaries().catch((err) => logger.error({ err }, 'summary refresh failed'));
  });
  cron.schedule('7 * * * *', () => {
    void retentionCleanup().catch((err) => logger.error({ err }, 'retention cleanup failed'));
  });
  logger.info('background jobs scheduled (offline sweep, summary refresh, retention)');
}

export const jobHandlers = { offlineSweep, refreshTodaySummaries, retentionCleanup };
