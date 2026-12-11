import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ERROR_CODES } from '../config/constants';
import { ApiError } from '../lib/errors';
import { ok, created } from '../lib/response';
import { hashToken, newRefreshToken, refreshExpiry, signAccessToken, verifyAccessToken } from '../lib/tokens';
import { asyncHandler, authOf, requireAuth, validate } from '../middlewares/auth';
import { RefreshTokenModel } from '../models/RefreshToken';
import { UserModel } from '../models/User';
import { TeamModel } from '../models/Team';
import { userDto } from '../lib/serializers';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { AuthSessionSchema, UserSchema } from '../openapi/schemas';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: ERROR_CODES.RATE_LIMITED, message: 'Too many sign-in attempts, try again later' } },
});

const LoginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const RefreshBody = z.object({ refreshToken: z.string().min(10) });

const PasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Use at least 8 characters'),
});

const AuthSessionEnvelope = envelope('AuthSessionEnvelope', AuthSessionSchema);
const UserEnvelope = envelope('AuthUserEnvelope', UserSchema);
const OkEnvelope = envelope('AuthOkEnvelope', z.object({ ok: z.boolean() }));

registry.registerPath({
  method: 'post',
  path: '/auth/login',
  tags: ['auth'],
  summary: 'Sign in with email and password',
  request: { body: { content: { 'application/json': { schema: LoginBody } } } },
  responses: {
    200: json(AuthSessionEnvelope, 'Access token, refresh token and the signed-in user'),
    401: errorJson('Invalid credentials'),
    429: errorJson('Too many attempts'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/auth/refresh',
  tags: ['auth'],
  summary: 'Exchange a refresh token for a new session',
  request: { body: { content: { 'application/json': { schema: RefreshBody } } } },
  responses: { 200: json(AuthSessionEnvelope), 401: errorJson('Refresh token rejected') },
});

registry.registerPath({
  method: 'post',
  path: '/auth/logout',
  tags: ['auth'],
  summary: 'Revoke a refresh token',
  request: { body: { content: { 'application/json': { schema: RefreshBody } } } },
  responses: { 200: json(OkEnvelope), 401: errorJson('Authentication required') },
});

registry.registerPath({
  method: 'get',
  path: '/auth/me',
  tags: ['auth'],
  summary: 'Current signed-in user',
  security: [{ [bearerAuth.name]: [] }],
  responses: { 200: json(UserEnvelope), 401: errorJson('Authentication required') },
});

registry.registerPath({
  method: 'patch',
  path: '/auth/password',
  tags: ['auth'],
  summary: 'Change your own password',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: PasswordBody } } } },
  responses: { 200: json(OkEnvelope), 400: errorJson('Validation failed'), 401: errorJson('Wrong current password') },
});

async function issueSession(userId: string, tokenVersion: number, role: string, userAgent: string) {
  const accessToken = signAccessToken({ sub: userId, role: role as 'admin' | 'manager' | 'employee', ver: tokenVersion });
  const refresh = newRefreshToken();
  await RefreshTokenModel.create({
    userId,
    hash: refresh.hash,
    userAgent,
    expiresAt: refreshExpiry(),
  });
  return { accessToken, refreshToken: refresh.token };
}

router.post(
  '/login',
  loginLimiter,
  validate({ body: LoginBody }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof LoginBody>;
    const user = await UserModel.findOne({ email: email.toLowerCase() });
    if (!user) throw ApiError.unauthorized(ERROR_CODES.AUTH_FAILED, 'Invalid email or password');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw ApiError.unauthorized(ERROR_CODES.AUTH_FAILED, 'Invalid email or password');
    if (user.status !== 'active') {
      throw ApiError.unauthorized(ERROR_CODES.AUTH_ACCOUNT_DISABLED, 'This account is disabled');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const tokens = await issueSession(String(user._id), user.tokenVersion, user.role, req.headers['user-agent'] ?? '');
    const team = user.teamId ? await TeamModel.findById(user.teamId).lean() : null;
    ok(res, { ...tokens, user: userDto(user, team?.name ?? null) });
  }),
);

router.post(
  '/refresh',
  validate({ body: RefreshBody }),
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body as z.infer<typeof RefreshBody>;
    const stored = await RefreshTokenModel.findOne({ hash: hashToken(refreshToken) });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      throw ApiError.unauthorized(ERROR_CODES.TOKEN_INVALID, 'Refresh token rejected');
    }

    const user = await UserModel.findById(stored.userId);
    if (!user || user.status !== 'active') {
      throw ApiError.unauthorized(ERROR_CODES.AUTH_ACCOUNT_DISABLED, 'Account unavailable');
    }

    stored.revokedAt = new Date();
    await stored.save();

    const tokens = await issueSession(String(user._id), user.tokenVersion, user.role, req.headers['user-agent'] ?? '');
    const team = user.teamId ? await TeamModel.findById(user.teamId).lean() : null;
    ok(res, { ...tokens, user: userDto(user, team?.name ?? null) });
  }),
);

router.post(
  '/logout',
  requireAuth,
  validate({ body: RefreshBody }),
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body as z.infer<typeof RefreshBody>;
    await RefreshTokenModel.updateOne({ hash: hashToken(refreshToken) }, { $set: { revokedAt: new Date() } });
    ok(res, { ok: true });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const user = await UserModel.findById(auth.userId);
    if (!user) throw ApiError.unauthorized();
    const team = user.teamId ? await TeamModel.findById(user.teamId).lean() : null;
    ok(res, userDto(user, team?.name ?? null));
  }),
);

router.patch(
  '/password',
  requireAuth,
  validate({ body: PasswordBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const { currentPassword, newPassword } = req.body as z.infer<typeof PasswordBody>;
    const user = await UserModel.findById(auth.userId);
    if (!user) throw ApiError.unauthorized();

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw ApiError.unauthorized(ERROR_CODES.AUTH_FAILED, 'Current password is wrong');

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.tokenVersion += 1;
    await user.save();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    ok(res, { ok: true });
  }),
);

export default router;
