import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { ActivityState, Category, RawState } from '../config/constants';

export interface IActivityEvent {
  employeeId: Types.ObjectId;
  deviceId: Types.ObjectId | null;
  /** local calendar day in the company timezone */
  sessionDate: string;
  /** what the agent reported */
  rawState: RawState;
  /** what the timeline shows — `distracted` is derived from the classification rules */
  state: ActivityState;
  appName: string;
  windowTitle: string;
  url: string;
  domain: string;
  category: Category;
  productId: Types.ObjectId | null;
  startedAt: Date;
  endedAt: Date;
  durationSec: number;
  keystrokes: number;
  mouseMoves: number;
  clicks: number;
  source: 'agent' | 'simulator' | 'manual';
}

const activityEventSchema = new Schema<IActivityEvent>(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: Schema.Types.ObjectId, ref: 'Device', default: null },
    sessionDate: { type: String, required: true },
    rawState: { type: String, enum: ['active', 'idle', 'break'], required: true },
    state: {
      type: String,
      enum: ['active', 'distracted', 'idle', 'break', 'offline'],
      required: true,
      index: true,
    },
    appName: { type: String, default: '' },
    windowTitle: { type: String, default: '' },
    url: { type: String, default: '' },
    domain: { type: String, default: '' },
    category: { type: String, enum: ['productive', 'neutral', 'unproductive'], default: 'neutral', index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null, index: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, required: true },
    durationSec: { type: Number, required: true, min: 0 },
    keystrokes: { type: Number, default: 0 },
    mouseMoves: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    source: { type: String, enum: ['agent', 'simulator', 'manual'], default: 'agent' },
  },
  { versionKey: false },
);

activityEventSchema.index({ employeeId: 1, sessionDate: 1, startedAt: 1 });
activityEventSchema.index({ employeeId: 1, startedAt: -1 });
activityEventSchema.index({ sessionDate: 1, state: 1 });

export type ActivityEventDoc = HydratedDocument<IActivityEvent>;
export const ActivityEventModel = model<IActivityEvent>('ActivityEvent', activityEventSchema);
