import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env';
import { ApiError } from '../lib/errors';
import { ActivityState } from '../config/constants';
import { ScreenshotModel, IScreenshot } from '../models/Screenshot';
import { cloudStorageEnabled, destroyImage, uploadImage } from './cloudinary';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

export interface ScreenshotInput {
  employeeId: string;
  deviceId: string | null;
  sessionDate: string;
  capturedAt: Date;
  state: ActivityState;
  appName: string;
  windowTitle: string;
  imageBase64: string;
  mimeType: string;
  width?: number;
  height?: number;
  source: 'agent' | 'simulator' | 'seed';
}

export async function storeScreenshot(input: ScreenshotInput): Promise<IScreenshot> {
  const mimeType = EXTENSIONS[input.mimeType] ? input.mimeType : 'image/jpeg';
  const extension = EXTENSIONS[mimeType];
  const payload = input.imageBase64.includes(',')
    ? input.imageBase64.slice(input.imageBase64.indexOf(',') + 1)
    : input.imageBase64;
  const buffer = Buffer.from(payload, 'base64');
  if (buffer.length === 0) throw ApiError.badRequest('Screenshot payload is empty');

  const relativeDir = path.join(input.sessionDate, input.employeeId);
  const baseName = `${input.capturedAt.getTime()}-${crypto.randomBytes(4).toString('hex')}`;

  if (cloudStorageEnabled()) {
    const uploaded = await uploadImage(buffer, {
      folder: `${env.CLOUDINARY_FOLDER}/${input.sessionDate}/${input.employeeId}`,
      fileName: baseName,
      mimeType,
    });

    const doc = await ScreenshotModel.create({
      employeeId: input.employeeId,
      deviceId: input.deviceId,
      sessionDate: input.sessionDate,
      capturedAt: input.capturedAt,
      state: input.state,
      appName: input.appName,
      windowTitle: input.windowTitle,
      storage: 'cloudinary',
      filePath: '',
      publicId: uploaded.publicId,
      cloudUrl: uploaded.url,
      mimeType,
      sizeBytes: uploaded.bytes || buffer.length,
      width: uploaded.width || (input.width ?? 0),
      height: uploaded.height || (input.height ?? 0),
      source: input.source,
    });

    return doc.toObject();
  }

  const fileName = `${baseName}.${extension}`;
  const absoluteDir = path.join(env.SCREENSHOT_DIR, relativeDir);
  await fs.mkdir(absoluteDir, { recursive: true });
  await fs.writeFile(path.join(absoluteDir, fileName), buffer);

  const doc = await ScreenshotModel.create({
    employeeId: input.employeeId,
    deviceId: input.deviceId,
    sessionDate: input.sessionDate,
    capturedAt: input.capturedAt,
    state: input.state,
    appName: input.appName,
    windowTitle: input.windowTitle,
    storage: 'local',
    filePath: path.join(relativeDir, fileName).split(path.sep).join('/'),
    publicId: '',
    cloudUrl: '',
    mimeType,
    sizeBytes: buffer.length,
    width: input.width ?? 0,
    height: input.height ?? 0,
    source: input.source,
  });

  return doc.toObject();
}

export function absoluteScreenshotPath(filePath: string): string {
  const resolved = path.resolve(env.SCREENSHOT_DIR, filePath);
  if (!resolved.startsWith(env.SCREENSHOT_DIR)) throw ApiError.forbidden('Invalid screenshot path');
  return resolved;
}

/** Removes the stored bytes — the Cloudinary asset or the local file — ignoring anything already gone. */
export async function removeScreenshotAsset(shot: {
  storage?: string;
  filePath?: string;
  publicId?: string;
}): Promise<void> {
  if (shot.storage === 'cloudinary') {
    await destroyImage(shot.publicId ?? '');
    return;
  }
  if (!shot.filePath) return;
  try {
    await fs.unlink(absoluteScreenshotPath(shot.filePath));
  } catch {
    // the metadata row is authoritative; a missing file is not worth failing the request
  }
}
