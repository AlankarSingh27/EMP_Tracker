import { z } from 'zod';
import { registry } from './registry';
import { ACTIVITY_STATES, CATEGORIES, DEVICE_STATUSES, PRODUCT_STATUSES, ROLES } from '../config/constants';

export const RoleSchema = z.enum(ROLES);
export const CategorySchema = z.enum(CATEGORIES);
export const ActivityStateSchema = z.enum(ACTIVITY_STATES);
export const DeviceStatusSchema = z.enum(DEVICE_STATUSES);
export const ProductStatusSchema = z.enum(PRODUCT_STATUSES);

export const UserSchema = registry.register(
  'User',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().email(),
    role: RoleSchema,
    status: z.enum(['active', 'disabled']),
    employeeCode: z.string(),
    designation: z.string(),
    department: z.string(),
    teamId: z.string().nullable(),
    teamName: z.string().nullable().optional(),
    avatarColor: z.string(),
    joinedAt: z.string(),
    lastLoginAt: z.string().nullable(),
  }),
);

export const DeviceSchema = registry.register(
  'Device',
  z.object({
    id: z.string(),
    employeeId: z.string(),
    employeeName: z.string().optional(),
    deviceKey: z.string(),
    hostname: z.string(),
    platform: z.string(),
    osVersion: z.string(),
    agentVersion: z.string(),
    status: DeviceStatusSchema,
    lastState: z.enum(['active', 'idle', 'break']),
    lastApp: z.string(),
    ipAddress: z.string(),
    lastHeartbeatAt: z.string().nullable(),
    isActive: z.boolean(),
  }),
);

export const TeamSchema = registry.register(
  'Team',
  z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    description: z.string(),
    managerId: z.string().nullable(),
    managerName: z.string().nullable().optional(),
    color: z.string(),
    isActive: z.boolean(),
    memberCount: z.number().int().optional(),
  }),
);

export const SummaryAppSchema = z.object({
  appName: z.string(),
  category: CategorySchema,
  durationSec: z.number(),
  percent: z.number(),
});

export const SummaryHourSchema = z.object({
  hour: z.number().int(),
  activeSec: z.number(),
  distractedSec: z.number(),
  idleSec: z.number(),
  breakSec: z.number(),
  offlineSec: z.number(),
  trackedSec: z.number(),
  dominantState: ActivityStateSchema,
  apps: z.array(SummaryAppSchema),
  screenshotCount: z.number().int(),
});

export const DailySummarySchema = registry.register(
  'DailySummary',
  z.object({
    employeeId: z.string(),
    date: z.string(),
    activeSec: z.number(),
    distractedSec: z.number(),
    idleSec: z.number(),
    breakSec: z.number(),
    offlineSec: z.number(),
    productiveSec: z.number(),
    neutralSec: z.number(),
    unproductiveSec: z.number(),
    trackedSec: z.number(),
    productivityScore: z.number().nullable(),
    topApps: z.array(SummaryAppSchema),
    topSites: z.array(z.object({ domain: z.string(), category: CategorySchema, durationSec: z.number() })),
    hours: z.array(SummaryHourSchema),
    firstActivityAt: z.string().nullable(),
    lastActivityAt: z.string().nullable(),
    eventCount: z.number().int(),
    screenshotCount: z.number().int(),
    keystrokes: z.number().int(),
    clicks: z.number().int(),
    longestFocusSec: z.number(),
    appSwitches: z.number().int(),
  }),
);

export const TimelineSegmentSchema = z.object({
  state: ActivityStateSchema,
  startAt: z.string(),
  endAt: z.string(),
  durationSec: z.number(),
  appName: z.string(),
  category: CategorySchema,
});

export const TimelineHourSchema = z.object({
  hour: z.number().int(),
  label: z.string(),
  trackedSec: z.number(),
  dominantState: ActivityStateSchema,
  segments: z.array(TimelineSegmentSchema),
  apps: z.array(SummaryAppSchema),
  screenshotCount: z.number().int(),
});

export const ActivityEventSchema = registry.register(
  'ActivityEvent',
  z.object({
    id: z.string(),
    employeeId: z.string(),
    sessionDate: z.string(),
    rawState: z.enum(['active', 'idle', 'break']),
    state: ActivityStateSchema,
    appName: z.string(),
    windowTitle: z.string(),
    url: z.string(),
    domain: z.string(),
    category: CategorySchema,
    productId: z.string().nullable(),
    startedAt: z.string(),
    endedAt: z.string(),
    durationSec: z.number(),
    keystrokes: z.number().int(),
    mouseMoves: z.number().int(),
    clicks: z.number().int(),
    source: z.enum(['agent', 'simulator', 'manual']),
  }),
);

export const ScreenshotSchema = registry.register(
  'Screenshot',
  z.object({
    id: z.string(),
    employeeId: z.string(),
    employeeName: z.string().optional(),
    sessionDate: z.string(),
    capturedAt: z.string(),
    state: ActivityStateSchema,
    appName: z.string(),
    windowTitle: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int(),
    width: z.number().int(),
    height: z.number().int(),
    source: z.enum(['agent', 'simulator', 'seed']),
    url: z.string(),
  }),
);

export const ProductSchema = registry.register(
  'Product',
  z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    description: z.string(),
    category: z.string(),
    status: ProductStatusSchema,
    ownerTeamId: z.string().nullable(),
    ownerTeamName: z.string().nullable().optional(),
    color: z.string(),
    dailyTargetSec: z.number(),
    trackedSec: z.number().optional(),
    activeEmployees: z.number().int().optional(),
  }),
);

export const CompanySchema = registry.register(
  'Company',
  z.object({
    id: z.string(),
    name: z.string(),
    legalName: z.string(),
    domain: z.string(),
    timezone: z.string(),
    workStart: z.string(),
    workEnd: z.string(),
    workDays: z.array(z.number().int()),
    contactEmail: z.string(),
    address: z.string(),
    about: z.string(),
  }),
);

export const AppRuleSchema = z.object({
  match: z.string(),
  field: z.enum(['app', 'title', 'url']),
  category: CategorySchema,
});

export const SettingsSchema = registry.register(
  'Settings',
  z.object({
    idleThresholdSec: z.number().int(),
    screenshotIntervalSec: z.number().int(),
    captureScreenshots: z.boolean(),
    trackWindowTitles: z.boolean(),
    agentEnabled: z.boolean(),
    retentionDays: z.number().int(),
    eventRetentionDays: z.number().int(),
    offlineAfterSec: z.number().int(),
    neutralWeight: z.number(),
    distractedWeight: z.number(),
    idleWeight: z.number(),
    appRules: z.array(AppRuleSchema),
  }),
);

export const AuthSessionSchema = registry.register(
  'AuthSession',
  z.object({
    accessToken: z.string(),
    refreshToken: z.string(),
    user: UserSchema,
  }),
);
