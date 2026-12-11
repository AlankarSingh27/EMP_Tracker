import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ERROR_CODES, Role } from '../config/constants';
import { ApiError } from './errors';

export interface AccessClaims {
  sub: string;
  role: Role;
  /** bumped on password change / role change so old access tokens stop working */
  ver: number;
}

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign(claims, env.JWT_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'] });
}

export function verifyAccessToken(token: string): AccessClaims {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'string') throw new Error('unexpected payload');
    return decoded as AccessClaims;
  } catch (err) {
    const expired = (err as Error).name === 'TokenExpiredError';
    throw ApiError.unauthorized(
      expired ? ERROR_CODES.TOKEN_EXPIRED : ERROR_CODES.TOKEN_INVALID,
      expired ? 'Access token expired' : 'Access token rejected',
    );
  }
}

export function newRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(48).toString('base64url');
  return { token, hash: hashToken(token) };
}

/** Refresh tokens are random, so a plain SHA-256 is enough at rest. */
export function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function refreshExpiry(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}
