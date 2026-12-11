import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';
import { ApiError } from '../lib/errors';
import { logger } from '../lib/logger';

let configured = false;

/** Screenshots go to Cloudinary whenever credentials are present; otherwise they stay on local disk. */
export function cloudStorageEnabled(): boolean {
  if (env.CLOUDINARY_URL) return true;
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
}

function ensureConfigured(): void {
  if (configured) return;
  if (env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
  } else {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }
  configured = true;
}

export interface CloudImage {
  publicId: string;
  url: string;
  bytes: number;
  width: number;
  height: number;
}

export async function uploadImage(
  buffer: Buffer,
  options: { folder: string; fileName: string; mimeType: string },
): Promise<CloudImage> {
  ensureConfigured();
  const dataUri = `data:${options.mimeType};base64,${buffer.toString('base64')}`;

  try {
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: options.folder,
      public_id: options.fileName,
      resource_type: 'image',
      overwrite: true,
      tags: ['flowmetrics-screenshot'],
    });
    return {
      publicId: result.public_id,
      url: result.secure_url,
      bytes: result.bytes,
      width: result.width,
      height: result.height,
    };
  } catch (err) {
    logger.error({ err, folder: options.folder }, 'cloudinary upload failed');
    throw ApiError.internal('Screenshot upload to cloud storage failed');
  }
}

export async function destroyImage(publicId: string): Promise<void> {
  if (!publicId) return;
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
  } catch (err) {
    logger.error({ err, publicId }, 'cloudinary delete failed');
  }
}
