import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { ActivityState, Category } from '../config/constants';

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

export interface IDailySummary {
  employeeId: Types.ObjectId;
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
  firstActivityAt: Date | null;
  lastActivityAt: Date | null;
  eventCount: number;
  screenshotCount: number;
  keystrokes: number;
  clicks: number;
  /** longest uninterrupted stretch of `active` time */
  longestFocusSec: number;
  appSwitches: number;
}

const appSchema = new Schema<SummaryApp>(
  {
    appName: { type: String, required: true },
    category: { type: String, enum: ['productive', 'neutral', 'unproductive'], default: 'neutral' },
    durationSec: { type: Number, default: 0 },
    percent: { type: Number, default: 0 },
  },
  { _id: false },
);

const siteSchema = new Schema<SummarySite>(
  {
    domain: { type: String, required: true },
    category: { type: String, enum: ['productive', 'neutral', 'unproductive'], default: 'neutral' },
    durationSec: { type: Number, default: 0 },
  },
  { _id: false },
);

const hourSchema = new Schema<SummaryHour>(
  {
    hour: { type: Number, required: true },
    activeSec: { type: Number, default: 0 },
    distractedSec: { type: Number, default: 0 },
    idleSec: { type: Number, default: 0 },
    breakSec: { type: Number, default: 0 },
    offlineSec: { type: Number, default: 0 },
    trackedSec: { type: Number, default: 0 },
    dominantState: { type: String, default: 'offline' },
    apps: { type: [appSchema], default: [] },
    screenshotCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const dailySummarySchema = new Schema<IDailySummary>(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    activeSec: { type: Number, default: 0 },
    distractedSec: { type: Number, default: 0 },
    idleSec: { type: Number, default: 0 },
    breakSec: { type: Number, default: 0 },
    offlineSec: { type: Number, default: 0 },
    productiveSec: { type: Number, default: 0 },
    neutralSec: { type: Number, default: 0 },
    unproductiveSec: { type: Number, default: 0 },
    trackedSec: { type: Number, default: 0 },
    productivityScore: { type: Number, default: null },
    topApps: { type: [appSchema], default: [] },
    topSites: { type: [siteSchema], default: [] },
    hours: { type: [hourSchema], default: [] },
    firstActivityAt: { type: Date, default: null },
    lastActivityAt: { type: Date, default: null },
    eventCount: { type: Number, default: 0 },
    screenshotCount: { type: Number, default: 0 },
    keystrokes: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    longestFocusSec: { type: Number, default: 0 },
    appSwitches: { type: Number, default: 0 },
  },
  { timestamps: true },
);

dailySummarySchema.index({ employeeId: 1, date: 1 }, { unique: true });
dailySummarySchema.index({ date: 1, productivityScore: -1 });

export type DailySummaryDoc = HydratedDocument<IDailySummary>;
export const DailySummaryModel = model<IDailySummary>('DailySummary', dailySummarySchema);
