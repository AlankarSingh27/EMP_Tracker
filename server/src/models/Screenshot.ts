import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { ActivityState } from '../config/constants';

export type ScreenshotStorage = 'local' | 'cloudinary';

export interface IScreenshot {
  employeeId: Types.ObjectId;
  deviceId: Types.ObjectId | null;
  sessionDate: string;
  capturedAt: Date;
  state: ActivityState;
  appName: string;
  windowTitle: string;
  storage: ScreenshotStorage;
  /** path relative to SCREENSHOT_DIR — empty for cloud assets */
  filePath: string;
  /** Cloudinary public id, including the folder */
  publicId: string;
  /** delivery URL for cloud assets */
  cloudUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  source: 'agent' | 'simulator' | 'seed';
}

const screenshotSchema = new Schema<IScreenshot>(
  {
    employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: Schema.Types.ObjectId, ref: 'Device', default: null },
    sessionDate: { type: String, required: true },
    capturedAt: { type: Date, required: true },
    state: { type: String, default: 'active' },
    appName: { type: String, default: '' },
    windowTitle: { type: String, default: '' },
    storage: { type: String, enum: ['local', 'cloudinary'], default: 'local' },
    filePath: { type: String, default: '' },
    publicId: { type: String, default: '' },
    cloudUrl: { type: String, default: '' },
    mimeType: { type: String, default: 'image/jpeg' },
    sizeBytes: { type: Number, default: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    source: { type: String, enum: ['agent', 'simulator', 'seed'], default: 'agent' },
  },
  { versionKey: false },
);

screenshotSchema.index({ employeeId: 1, sessionDate: 1, capturedAt: -1 });
screenshotSchema.index({ capturedAt: -1 });

export type ScreenshotDoc = HydratedDocument<IScreenshot>;
export const ScreenshotModel = model<IScreenshot>('Screenshot', screenshotSchema);
