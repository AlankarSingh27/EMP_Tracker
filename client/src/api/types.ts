export type Role = 'admin' | 'manager' | 'employee';
export type Category = 'productive' | 'neutral' | 'unproductive';
export type ActivityState = 'active' | 'distracted' | 'idle' | 'break' | 'offline';
export type RawState = 'active' | 'idle' | 'break';
export type DeviceStatus = 'online' | 'idle' | 'offline';
export type ProductStatus = 'active' | 'paused' | 'archived';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'disabled';
  employeeCode: string;
  designation: string;
  department: string;
  teamId: string | null;
  teamName?: string | null;
  avatarColor: string;
  joinedAt: string;
  lastLoginAt: string | null;
}

export interface Device {
  id: string;
  employeeId: string;
  employeeName?: string;
  deviceKey: string;
  hostname: string;
  platform: string;
  osVersion: string;
  agentVersion: string;
  status: DeviceStatus;
  lastState: RawState;
  lastApp: string;
  ipAddress: string;
  lastHeartbeatAt: string | null;
  isActive: boolean;
}

export interface EmployeeRow extends User {
  device?: Device | null;
  today?: {
    productivityScore: number | null;
    activeSec: number;
    idleSec: number;
    breakSec: number;
    trackedSec: number;
    screenshotCount: number;
  } | null;
}

export interface Team {
  id: string;
  name: string;
  code: string;
  description: string;
  managerId: string | null;
  managerName?: string | null;
  color: string;
  isActive: boolean;
  memberCount?: number;
  todayScore?: number | null;
  activeMembers?: number;
}

export interface SummaryApp {
  appName: string;
  category: Category;
  durationSec: number;
  percent: number;
}

export interface SummarySite {
  domain: string;
  category: Category;
  durationSec: number;
}

export interface SummaryHour {
  hour: number;
  activeSec: number;
  distractedSec: number;
  idleSec: number;
  breakSec: number;
  offlineSec: number;
  trackedSec: number;
  dominantState: ActivityState;
  apps: SummaryApp[];
  screenshotCount: number;
}

export interface DailySummary {
  employeeId: string;
  date: string;
  activeSec: number;
  distractedSec: number;
  idleSec: number;
  breakSec: number;
  offlineSec: number;
  productiveSec: number;
  neutralSec: number;
  unproductiveSec: number;
  trackedSec: number;
  productivityScore: number | null;
  topApps: SummaryApp[];
  topSites: SummarySite[];
  hours: SummaryHour[];
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  eventCount: number;
  screenshotCount: number;
  keystrokes: number;
  clicks: number;
  longestFocusSec: number;
  appSwitches: number;
}

export interface TimelineSegment {
  state: ActivityState;
  startAt: string;
  endAt: string;
  durationSec: number;
  appName: string;
  category: Category;
}

export interface TimelineHour {
  hour: number;
  label: string;
  trackedSec: number;
  dominantState: ActivityState;
  segments: TimelineSegment[];
  apps: SummaryApp[];
  screenshotCount: number;
}

export interface TimelineResponse {
  employee: { id: string; name: string; designation: string };
  date: string;
  timezone: string;
  workWindow: { startAt: string; endAt: string };
  summary: DailySummary;
  hours: TimelineHour[];
}

export interface ActivityEvent {
  id: string;
  employeeId: string;
  sessionDate: string;
  rawState: RawState;
  state: ActivityState;
  appName: string;
  windowTitle: string;
  url: string;
  domain: string;
  category: Category;
  productId: string | null;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  keystrokes: number;
  mouseMoves: number;
  clicks: number;
  source: 'agent' | 'simulator' | 'manual';
}

export interface Screenshot {
  id: string;
  employeeId: string;
  employeeName?: string;
  sessionDate: string;
  capturedAt: string;
  state: ActivityState;
  appName: string;
  windowTitle: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  source: 'agent' | 'simulator' | 'seed';
  url: string;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  description: string;
  category: string;
  status: ProductStatus;
  ownerTeamId: string | null;
  ownerTeamName?: string | null;
  color: string;
  dailyTargetSec: number;
  trackedSec?: number;
  activeEmployees?: number;
}

export interface Company {
  id: string;
  name: string;
  legalName: string;
  domain: string;
  timezone: string;
  workStart: string;
  workEnd: string;
  workDays: number[];
  contactEmail: string;
  address: string;
  about: string;
}

export interface CompanyOverview {
  company: Company;
  stats: {
    employees: number;
    teams: number;
    products: number;
    devicesOnline: number;
    devicesTotal: number;
    todayAvgScore: number | null;
    todayActiveSec: number;
  };
  teams: Team[];
}

export interface AppRule {
  match: string;
  field: 'app' | 'title' | 'url';
  category: Category;
}

export interface Settings {
  idleThresholdSec: number;
  screenshotIntervalSec: number;
  captureScreenshots: boolean;
  trackWindowTitles: boolean;
  agentEnabled: boolean;
  retentionDays: number;
  eventRetentionDays: number;
  offlineAfterSec: number;
  neutralWeight: number;
  distractedWeight: number;
  idleWeight: number;
  appRules: AppRule[];
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface SeriesPoint {
  date: string;
  productivityScore: number | null;
  activeSec: number;
  distractedSec: number;
  idleSec: number;
  breakSec: number;
  trackedSec: number;
  employees: number;
}

export interface LeaderboardRow {
  employeeId: string;
  name: string;
  designation: string;
  teamName: string | null;
  avatarColor: string;
  productivityScore: number | null;
  activeSec: number;
  distractedSec: number;
  idleSec: number;
  breakSec: number;
  trackedSec: number;
  longestFocusSec: number;
  appSwitches: number;
  screenshotCount: number;
}

export interface AnalyticsOverview {
  range: { from: string; to: string };
  kpis: {
    employees: number;
    employeesWithActivity: number;
    devicesOnline: number;
    devicesIdle: number;
    devicesOffline: number;
    avgProductivityScore: number | null;
    activeSec: number;
    idleSec: number;
    breakSec: number;
    distractedSec: number;
    trackedSec: number;
    screenshots: number;
    events: number;
  };
  categories: Array<{ category: Category; durationSec: number; percent: number }>;
  series: SeriesPoint[];
  topApps: SummaryApp[];
  topSites: SummarySite[];
  leaderboard: LeaderboardRow[];
}

export interface LiveDevice {
  deviceId: string;
  employeeId: string;
  employeeName: string;
  teamName: string | null;
  status: DeviceStatus;
  lastState: string;
  lastApp: string;
  lastHeartbeatAt: string | null;
}

export interface TeamHistoryEntry {
  id: string;
  teamId: string;
  type: 'team_created' | 'member_added' | 'member_removed' | 'manager_changed' | 'team_renamed';
  note: string;
  at: string;
  actorName: string | null;
  targetName: string | null;
}

export interface TeamTrendPoint {
  date: string;
  productivityScore: number | null;
  activeSec: number;
  idleSec: number;
  breakSec: number;
  members: number;
}

export interface ReportRow {
  period: string;
  employeeId: string;
  employeeName: string;
  teamName: string | null;
  productivityScore: number | null;
  activeSec: number;
  distractedSec: number;
  idleSec: number;
  breakSec: number;
  trackedSec: number;
  screenshots: number;
  days: number;
}

export interface ProductUsage {
  product: Product;
  range: { from: string; to: string };
  series: Array<{ date: string; durationSec: number; employees: number }>;
  topEmployees: Array<{ employeeId: string; name: string; durationSec: number }>;
}

export interface PageMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  serverTime: string;
}

export interface ApiError {
  error?: { code?: string; message?: string; details?: Array<{ field?: string; issue: string }> };
}
