import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

function str(key: string, fallback: string): string {
  const value = process.env[key];
  return value === undefined || value === '' ? fallback : value;
}

function int(key: string, fallback: number): number {
  const value = Number(process.env[key]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function bool(key: string, fallback: boolean): boolean {
  const value = process.env[key];
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === '1' || value === 'yes';
}

export const env = {
  NODE_ENV: str('NODE_ENV', 'development'),
  isProd: str('NODE_ENV', 'development') === 'production',
  PORT: int('PORT', 4000),
  LOG_LEVEL: str('LOG_LEVEL', 'info'),
  MONGO_URI: str('MONGO_URI', ''),
  JWT_SECRET: str('JWT_SECRET', 'flowmetrics-insecure-dev-secret'),
  ACCESS_TOKEN_TTL: str('ACCESS_TOKEN_TTL', '15m'),
  REFRESH_TOKEN_TTL_DAYS: int('REFRESH_TOKEN_TTL_DAYS', 7),
  COMPANY_NAME: str('COMPANY_NAME', 'Sugmya Metrics'),
  COMPANY_TZ: str('COMPANY_TZ', 'Asia/Kolkata'),
  CORS_ORIGINS: str('CORS_ORIGINS', 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  SCREENSHOT_DIR: path.resolve(process.cwd(), str('SCREENSHOT_DIR', 'uploads/screenshots')),
  CLOUDINARY_URL: str('CLOUDINARY_URL', ''),
  CLOUDINARY_CLOUD_NAME: str('CLOUDINARY_CLOUD_NAME', ''),
  CLOUDINARY_API_KEY: str('CLOUDINARY_API_KEY', ''),
  CLOUDINARY_API_SECRET: str('CLOUDINARY_API_SECRET', ''),
  CLOUDINARY_FOLDER: str('CLOUDINARY_FOLDER', 'flowmetrics/screenshots'),
  RUN_JOBS: bool('RUN_JOBS', true),
  AUTO_SEED: bool('AUTO_SEED', true),
};
