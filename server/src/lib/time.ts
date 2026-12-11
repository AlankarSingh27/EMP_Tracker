import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

export const DATE_FORMAT = 'YYYY-MM-DD';

/** The employee's local calendar day, used as the grouping key for every activity record. */
export function sessionDate(at: Date, tz: string): string {
  return dayjs(at).tz(tz).format(DATE_FORMAT);
}

export function isDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dayjs(value).isValid();
}

/** UTC instants bounding a local calendar day in the company timezone. */
export function dayBounds(date: string, tz: string): { start: Date; end: Date } {
  const start = dayjs.tz(`${date} 00:00:00`, tz);
  return { start: start.toDate(), end: start.add(1, 'day').toDate() };
}

/** UTC instant for a local wall-clock time on a given day, e.g. "09:00" on 2026-04-01. */
export function atLocalTime(date: string, hhmm: string, tz: string): Date {
  return dayjs.tz(`${date} ${hhmm}`, tz).toDate();
}

export function todayIn(tz: string): string {
  return dayjs().tz(tz).format(DATE_FORMAT);
}

export function rangeBounds(from: string, to: string, tz: string): { start: Date; end: Date } {
  return {
    start: dayjs.tz(`${from} 00:00:00`, tz).toDate(),
    end: dayjs.tz(`${to} 23:59:59.999`, tz).toDate(),
  };
}

export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  let cursor = dayjs(from);
  const last = dayjs(to);
  while (cursor.isBefore(last) || cursor.isSame(last, 'day')) {
    out.push(cursor.format(DATE_FORMAT));
    cursor = cursor.add(1, 'day');
  }
  return out;
}

export function daysAgo(days: number, tz: string): string {
  return dayjs().tz(tz).subtract(days, 'day').format(DATE_FORMAT);
}

export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? 'AM' : 'PM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

/** Start/end instants of each local hour of a day, in the company timezone. */
export function hourBounds(date: string, tz: string): Array<{ start: Date; end: Date }> {
  const dayStart = dayjs.tz(`${date} 00:00`, tz);
  return Array.from({ length: 24 }, (_, hour) => ({
    start: dayStart.add(hour, 'hour').toDate(),
    end: dayStart.add(hour + 1, 'hour').toDate(),
  }));
}

export function hourOf(at: Date, tz: string): number {
  return dayjs(at).tz(tz).hour();
}

export function secondsToHoursMinutes(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}
