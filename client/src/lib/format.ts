import type { ActivityState, Category, DeviceStatus } from '../api/types';

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function formatHours(seconds: number): string {
  return `${(Math.max(0, seconds) / 3600).toFixed(1)}h`;
}

export function formatClock(iso: string | null, timeZone?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  });
}

export function formatDateTime(iso: string | null, timeZone?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  });
}

export function formatShortDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatWeekday(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
}

export function relativeTime(iso: string | null): string {
  if (!iso) return 'never';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export const STATE_LABEL: Record<ActivityState, string> = {
  active: 'Active',
  distracted: 'Distracted',
  idle: 'Idle',
  break: 'Break',
  offline: 'Offline/Break',
};

export const STATE_COLOR: Record<ActivityState, string> = {
  active: '#16a34a',
  distracted: '#ef4444',
  idle: '#f59e0b',
  break: '#94a3b8',
  offline: '#94a3b8',
};

export const CATEGORY_COLOR: Record<Category, string> = {
  productive: '#16a34a',
  neutral: '#64748b',
  unproductive: '#ef4444',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  productive: 'Productive',
  neutral: 'Neutral',
  unproductive: 'Unproductive',
};

export const DEVICE_STATUS_COLOR: Record<DeviceStatus, string> = {
  online: '#16a34a',
  idle: '#f59e0b',
  offline: '#94a3b8',
};

function toLocalIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Local calendar date, so the picker matches the company day instead of UTC. */
export function todayIso(): string {
  return toLocalIso(new Date());
}

export function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toLocalIso(date);
}

export function addDaysIso(date: string, delta: number): string {
  const parsed = new Date(`${date}T00:00:00`);
  parsed.setDate(parsed.getDate() + delta);
  return toLocalIso(parsed);
}

export function scoreTone(score: number | null): 'good' | 'warn' | 'bad' | 'muted' {
  if (score === null) return 'muted';
  if (score >= 75) return 'good';
  if (score >= 55) return 'warn';
  return 'bad';
}

export function bytesToKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
