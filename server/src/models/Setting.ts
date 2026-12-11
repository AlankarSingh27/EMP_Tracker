import { Schema, model, HydratedDocument } from 'mongoose';
import { Category } from '../config/constants';

export interface AppRule {
  /** case-insensitive substring matched against the chosen field */
  match: string;
  field: 'app' | 'title' | 'url';
  category: Category;
}

export interface ISettings {
  idleThresholdSec: number;
  screenshotIntervalSec: number;
  captureScreenshots: boolean;
  trackWindowTitles: boolean;
  agentEnabled: boolean;
  retentionDays: number;
  eventRetentionDays: number;
  offlineAfterSec: number;
  /** score = (productive + neutralWeight*neutral) / (active + distractedWeight*distracted + idleWeight*idle) */
  neutralWeight: number;
  distractedWeight: number;
  idleWeight: number;
  appRules: AppRule[];
}

const appRuleSchema = new Schema<AppRule>(
  {
    match: { type: String, required: true, lowercase: true, trim: true },
    field: { type: String, enum: ['app', 'title', 'url'], default: 'app' },
    category: { type: String, enum: ['productive', 'neutral', 'unproductive'], required: true },
  },
  { _id: false },
);

const settingsSchema = new Schema<ISettings>(
  {
    idleThresholdSec: { type: Number, default: 300 },
    screenshotIntervalSec: { type: Number, default: 600 },
    captureScreenshots: { type: Boolean, default: true },
    trackWindowTitles: { type: Boolean, default: true },
    agentEnabled: { type: Boolean, default: true },
    retentionDays: { type: Number, default: 3 },
    eventRetentionDays: { type: Number, default: 120 },
    offlineAfterSec: { type: Number, default: 120 },
    neutralWeight: { type: Number, default: 0.5 },
    distractedWeight: { type: Number, default: 1 },
    idleWeight: { type: Number, default: 1 },
    appRules: { type: [appRuleSchema], default: [] },
  },
  { timestamps: true },
);

export type SettingsDoc = HydratedDocument<ISettings>;
export const SettingsModel = model<ISettings>('Setting', settingsSchema);
