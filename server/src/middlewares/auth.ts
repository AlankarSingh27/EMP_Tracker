import { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, ZodTypeAny } from 'zod';
import { ERROR_CODES, Role } from '../config/constants';
import { ApiError } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';
import { UserModel } from '../models/User';
import { AuthContext, resolveScope } from '../services/scopeService';

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw ApiError.unauthorized();

  const claims = verifyAccessToken(token);
  const user = await UserModel.findById(claims.sub).lean();
  if (!user) throw ApiError.unauthorized(ERROR_CODES.TOKEN_INVALID, 'Account no longer exists');
  if (user.status !== 'active') throw ApiError.unauthorized(ERROR_CODES.AUTH_ACCOUNT_DISABLED, 'Account is disabled');
  if ((user.tokenVersion ?? 0) !== claims.ver) {
    throw ApiError.unauthorized(ERROR_CODES.TOKEN_INVALID, 'Session outdated, sign in again');
  }

  const scope = await resolveScope(String(user._id));
  if (!scope) throw ApiError.unauthorized(ERROR_CODES.AUTH_ACCOUNT_DISABLED, 'Account unavailable');

  (req as AuthedRequest).auth = scope;
  next();
});

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    const auth = (req as AuthedRequest).auth;
    if (!auth) return next(ApiError.unauthorized());
    if (!roles.includes(auth.role)) {
      return next(ApiError.forbidden(`Requires role: ${roles.join(' or ')}`));
    }
    next();
  };
}

export function authOf(req: Request): AuthContext {
  const auth = (req as AuthedRequest).auth;
  if (!auth) throw ApiError.unauthorized();
  return auth;
}

interface ValidationTargets {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(targets: ValidationTargets): RequestHandler {
  return (req, _res, next) => {
    try {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(targets) as Array<keyof ValidationTargets>) {
        const schema = targets[key];
        if (!schema) continue;
        out[key] = schema.parse(req[key]);
      }
      if (out.body) req.body = out.body;
      if (out.query) req.query = out.query as Request['query'];
      if (out.params) req.params = out.params as Request['params'];
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(
          ApiError.badRequest(
            'Request validation failed',
            err.issues.map((issue) => ({ field: issue.path.join('.'), issue: issue.message })),
          ),
        );
        return;
      }
      next(err);
    }
  };
}
