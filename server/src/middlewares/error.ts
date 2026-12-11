import { NextFunction, Request, Response } from 'express';
import { ERROR_CODES } from '../config/constants';
import { ApiError } from '../lib/errors';
import { logger } from '../lib/logger';
import { env } from '../config/env';

interface ErrorWithCode extends Error {
  code?: string | number;
  keyValue?: Record<string, unknown>;
  path?: string;
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(ApiError.notFound(`No route for ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = (req.headers['x-request-id'] as string) ?? undefined;

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, details: err.details, requestId },
    });
    return;
  }

  const known = err as ErrorWithCode;

  if (known?.code === 11000 || (known?.name === 'MongoServerError' && /E11000/.test(known?.message ?? ''))) {
    res.status(409).json({
      error: {
        code: ERROR_CODES.CONFLICT,
        message: 'That record already exists',
        details: Object.keys(known.keyValue ?? {}).map((field) => ({ field, issue: 'must be unique' })),
        requestId,
      },
    });
    return;
  }

  if (known?.name === 'CastError') {
    res.status(400).json({
      error: {
        code: ERROR_CODES.VALIDATION_FAILED,
        message: `${known.path ?? 'id'} is not a valid identifier`,
        requestId,
      },
    });
    return;
  }

  logger.error({ err, method: req.method, path: req.originalUrl, requestId }, 'unhandled error');
  res.status(500).json({
    error: {
      code: ERROR_CODES.INTERNAL,
      message: env.isProd ? 'Unexpected server error' : (known?.message ?? 'Unexpected server error'),
      requestId,
    },
  });
}
