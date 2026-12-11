import cors from 'cors';
import express, { Express, type Request } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { ERROR_CODES } from './config/constants';
import { env } from './config/env';
import { ApiError } from './lib/errors';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middlewares/error';
import { mountSwagger } from './openapi/registry';
import routes from './routes';
import { connectedCount } from './sockets/hub';
import { isDbReady } from './db/mongo';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.CORS_ORIGINS.includes(origin)) return callback(null, true);
        callback(ApiError.forbidden(`Origin ${origin} is not listed in CORS_ORIGINS`));
      },
      credentials: true,
      maxAge: 600,
    }),
  );

  // screenshots arrive as base64 in a JSON body, so ingest routes need a larger limit than the rest
  app.use('/api/v1/activity/ingest', express.json({ limit: '25mb' }));
  app.use('/api/v1/screenshots', express.json({ limit: '25mb' }));
  app.use(express.json({ limit: '500kb' }));

  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req: Request) => req.url === '/health' },
      genReqId: (req: Request) => (req.headers['x-request-id'] as string) || randomUUID(),
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({
      status: isDbReady() ? 'ok' : 'starting',
      service: 'flowmetrics-api',
      version: '0.1.0',
      sockets: connectedCount(),
      time: new Date().toISOString(),
    });
  });

  app.use(
    '/api/v1',
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { code: ERROR_CODES.RATE_LIMITED, message: 'Too many requests' } },
    }),
  );
  app.use('/api/v1', routes);

  mountSwagger(app);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
