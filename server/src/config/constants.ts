export const ERROR_CODES = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  AUTH_FAILED: 'AUTH_FAILED',
  AUTH_ACCOUNT_DISABLED: 'AUTH_ACCOUNT_DISABLED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  DEVICE_UNKNOWN: 'DEVICE_UNKNOWN',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ROLES = ['admin', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

/** What the agent reports. The server derives `distracted` from the app classification rules. */
export const RAW_STATES = ['active', 'idle', 'break'] as const;
export type RawState = (typeof RAW_STATES)[number];

/** What the timeline and summaries work with. */
export const ACTIVITY_STATES = ['active', 'distracted', 'idle', 'break', 'offline'] as const;
export type ActivityState = (typeof ACTIVITY_STATES)[number];

export const CATEGORIES = ['productive', 'neutral', 'unproductive'] as const;
export type Category = (typeof CATEGORIES)[number];

export const DEVICE_STATUSES = ['online', 'idle', 'offline'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

export const PRODUCT_STATUSES = ['active', 'paused', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
