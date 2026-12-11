import dayjs from 'dayjs';
import { Types } from 'mongoose';
import { ActivityState, Category } from '../config/constants';
import { ActivityEventModel } from '../models/ActivityEvent';
import { DailySummaryModel, IDailySummary, SummaryApp, SummaryHour, SummarySite } from '../models/DailySummary';
import { ScreenshotModel } from '../models/Screenshot';
import { getCompany, getSettings } from './classifyService';
import { atLocalTime } from '../lib/time';

export interface Interval {
  state: ActivityState;
  start: Date;
  end: Date;
  appName: string;
  category: Category;
  domain: string;
  productId: string | null;
  keystrokes: number;
  clicks: number;
}

export interface DayBuild {
  summary: IDailySummary;
  intervals: Interval[];
  workWindow: { start: Date; end: Date };
  timezone: string;
}

type SecField = 'activeSec' | 'distractedSec' | 'idleSec' | 'breakSec' | 'offlineSec';

const STATE_SEC_FIELD: Record<ActivityState, SecField> = {
  active: 'activeSec',
  distracted: 'distractedSec',
  idle: 'idleSec',
  break: 'breakSec',
  offline: 'offlineSec',
};

function emptyHours(): SummaryHour[] {
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    activeSec: 0,
    distractedSec: 0,
    idleSec: 0,
    breakSec: 0,
    offlineSec: 0,
    trackedSec: 0,
    dominantState: 'offline' as ActivityState,
    apps: [],
    screenshotCount: 0,
  }));
}

function emptySummary(employeeId: string, date: string): IDailySummary {
  return {
    employeeId: new Types.ObjectId(employeeId),
    date,
    activeSec: 0,
    distractedSec: 0,
    idleSec: 0,
    breakSec: 0,
    offlineSec: 0,
    productiveSec: 0,
    neutralSec: 0,
    unproductiveSec: 0,
    trackedSec: 0,
    productivityScore: null,
    topApps: [],
    topSites: [],
    hours: emptyHours(),
    firstActivityAt: null,
    lastActivityAt: null,
    eventCount: 0,
    screenshotCount: 0,
    keystrokes: 0,
    clicks: 0,
    longestFocusSec: 0,
    appSwitches: 0,
  } as IDailySummary;
}

function dominantStateOf(hour: SummaryHour): ActivityState {
  const candidates: Array<[ActivityState, number]> = [
    ['active', hour.activeSec],
    ['distracted', hour.distractedSec],
    ['idle', hour.idleSec],
    ['break', hour.breakSec],
    ['offline', hour.offlineSec],
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  return candidates[0][1] > 0 ? candidates[0][0] : 'offline';
}

/** Overlapping agent events would double count, so each interval is trimmed to the previous end. */
function toIntervals(events: Array<Record<string, unknown>>): Interval[] {
  const out: Interval[] = [];
  let cursor = 0;

  for (const raw of events) {
    const start = new Date(raw.startedAt as string | Date).getTime();
    const end = new Date(raw.endedAt as string | Date).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const clippedStart = Math.max(start, cursor);
    if (end <= clippedStart) continue;
    cursor = end;

    const originalSec = (end - start) / 1000;
    const scale = originalSec > 0 ? (end - clippedStart) / (end - start) : 0;

    out.push({
      state: raw.state as ActivityState,
      start: new Date(clippedStart),
      end: new Date(end),
      appName: (raw.appName as string) || '',
      category: (raw.category as Category) || 'neutral',
      domain: (raw.domain as string) || '',
      productId: raw.productId ? String(raw.productId) : null,
      keystrokes: Math.round(((raw.keystrokes as number) || 0) * scale),
      clicks: Math.round(((raw.clicks as number) || 0) * scale),
    });
  }
  return out;
}

/** Untracked time between events inside working hours is reported as offline. */
function fillGaps(intervals: Interval[], workWindow: { start: Date; end: Date }, isWorkDay: boolean): Interval[] {
  if (!isWorkDay || intervals.length === 0) return intervals;
  const out: Interval[] = [];
  let cursor = Math.max(intervals[0].start.getTime(), workWindow.start.getTime());

  for (const interval of intervals) {
    const gapEnd = Math.min(interval.start.getTime(), workWindow.end.getTime());
    if (gapEnd > cursor) {
      out.push({
        state: 'offline',
        start: new Date(cursor),
        end: new Date(gapEnd),
        appName: '',
        category: 'neutral',
        domain: '',
        productId: null,
        keystrokes: 0,
        clicks: 0,
      });
    }
    out.push(interval);
    cursor = Math.max(cursor, interval.end.getTime());
  }
  return out;
}

export async function buildDay(employeeId: string, date: string): Promise<DayBuild> {
  const [settings, company] = await Promise.all([getSettings(), getCompany()]);
  const tz = company.timezone;
  const employeeObjectId = new Types.ObjectId(employeeId);

  const [events, screenshots] = await Promise.all([
    ActivityEventModel.find({ employeeId: employeeObjectId, sessionDate: date }).sort({ startedAt: 1 }).lean(),
    ScreenshotModel.find({ employeeId: employeeObjectId, sessionDate: date }).select('capturedAt').lean(),
  ]);

  const summary = emptySummary(employeeId, date);
  const workWindow = {
    start: atLocalTime(date, company.workStart, tz),
    end: atLocalTime(date, company.workEnd, tz),
  };
  const isWorkDay = company.workDays.includes(dayjs.tz(date, tz).day());

  const tracked = toIntervals(events as unknown as Array<Record<string, unknown>>);
  const intervals = fillGaps(tracked, workWindow, isWorkDay);

  const hourStarts = Array.from({ length: 24 }, (_, h) => dayjs.tz(`${date} 00:00`, tz).add(h, 'hour').toDate());
  const hourEnds = hourStarts.map((_, h) => dayjs.tz(`${date} 00:00`, tz).add(h + 1, 'hour').toDate());

  const appTotals = new Map<string, { category: Category; sec: number }>();
  const siteTotals = new Map<string, { category: Category; sec: number }>();
  const hourApps = Array.from({ length: 24 }, () => new Map<string, { category: Category; sec: number }>());

  let longestFocusSec = 0;
  let currentFocusSec = 0;
  let appSwitches = 0;
  let previousApp = '';

  for (const interval of intervals) {
    const durationSec = (interval.end.getTime() - interval.start.getTime()) / 1000;
    const key = STATE_SEC_FIELD[interval.state];
    summary[key] += durationSec;

    const isWork = interval.state === 'active' || interval.state === 'distracted';
    if (isWork) {
      summary.trackedSec += durationSec;
      if (interval.category === 'productive') summary.productiveSec += durationSec;
      else if (interval.category === 'neutral') summary.neutralSec += durationSec;
      else summary.unproductiveSec += durationSec;

      if (interval.appName) {
        const app = appTotals.get(interval.appName) ?? { category: interval.category, sec: 0 };
        app.sec += durationSec;
        appTotals.set(interval.appName, app);
      }
      if (interval.domain) {
        const site = siteTotals.get(interval.domain) ?? { category: interval.category, sec: 0 };
        site.sec += durationSec;
        siteTotals.set(interval.domain, site);
      }
      if (interval.appName && previousApp && interval.appName !== previousApp) appSwitches += 1;
      if (interval.appName) previousApp = interval.appName;
    }

    if (interval.state === 'active') {
      currentFocusSec += durationSec;
      longestFocusSec = Math.max(longestFocusSec, currentFocusSec);
    } else {
      currentFocusSec = 0;
    }

    summary.keystrokes += interval.keystrokes;
    summary.clicks += interval.clicks;

    for (let h = 0; h < 24; h += 1) {
      const sliceStart = Math.max(interval.start.getTime(), hourStarts[h].getTime());
      const sliceEnd = Math.min(interval.end.getTime(), hourEnds[h].getTime());
      if (sliceEnd <= sliceStart) continue;
      const sliceSec = (sliceEnd - sliceStart) / 1000;
      const hour = summary.hours[h];
      (hour[key] as number) += sliceSec;
      if (isWork) {
        hour.trackedSec += sliceSec;
        if (interval.appName) {
          const bucket = hourApps[h];
          const app = bucket.get(interval.appName) ?? { category: interval.category, sec: 0 };
          app.sec += sliceSec;
          bucket.set(interval.appName, app);
        }
      }
    }
  }

  for (const shot of screenshots) {
    const hour = dayjs(shot.capturedAt).tz(tz).hour();
    summary.hours[hour].screenshotCount += 1;
  }

  const denominator =
    summary.activeSec + settings.distractedWeight * summary.distractedSec + settings.idleWeight * summary.idleSec;
  const numerator = summary.productiveSec + settings.neutralWeight * summary.neutralSec;
  summary.productivityScore =
    denominator > 0 ? Math.max(0, Math.min(100, Math.round((100 * numerator) / denominator))) : null;

  summary.topApps = [...appTotals.entries()]
    .sort((a, b) => b[1].sec - a[1].sec)
    .slice(0, 10)
    .map(([appName, value]) => ({
      appName,
      category: value.category,
      durationSec: Math.round(value.sec),
      percent: summary.trackedSec > 0 ? Math.round((value.sec / summary.trackedSec) * 1000) / 10 : 0,
    })) as SummaryApp[];

  summary.topSites = [...siteTotals.entries()]
    .sort((a, b) => b[1].sec - a[1].sec)
    .slice(0, 10)
    .map(([domain, value]) => ({
      domain,
      category: value.category,
      durationSec: Math.round(value.sec),
    })) as SummarySite[];

  summary.hours = summary.hours.map((hour, index) => ({
    ...hour,
    dominantState: dominantStateOf(hour),
    apps: [...hourApps[index].entries()]
      .sort((a, b) => b[1].sec - a[1].sec)
      .slice(0, 5)
      .map(([appName, value]) => ({
        appName,
        category: value.category,
        durationSec: Math.round(value.sec),
        percent: hour.trackedSec > 0 ? Math.round((value.sec / hour.trackedSec) * 1000) / 10 : 0,
      })),
  }));

  summary.eventCount = events.length;
  summary.screenshotCount = screenshots.length;
  summary.longestFocusSec = Math.round(longestFocusSec);
  summary.appSwitches = appSwitches;
  summary.firstActivityAt = tracked.length > 0 ? tracked[0].start : null;
  summary.lastActivityAt = tracked.length > 0 ? tracked[tracked.length - 1].end : null;

  return { summary, intervals, workWindow, timezone: tz };
}

/** Rebuilds and stores the rollup for one employee/day. Returns null when the day has no activity. */
export async function recomputeDailySummary(employeeId: string, date: string): Promise<IDailySummary | null> {
  const { summary, intervals } = await buildDay(employeeId, date);
  if (intervals.length === 0) {
    await DailySummaryModel.deleteOne({ employeeId: new Types.ObjectId(employeeId), date });
    return null;
  }

  await DailySummaryModel.findOneAndUpdate(
    { employeeId: new Types.ObjectId(employeeId), date },
    { $set: summary },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return summary;
}
