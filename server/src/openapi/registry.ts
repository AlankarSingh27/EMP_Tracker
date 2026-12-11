import { Express } from 'express';
import swaggerUi from 'swagger-ui-express';
import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { ERROR_CODES } from '../config/constants';

extendZodWithOpenApi(z);

export const registry = new OpenAPIRegistry();

export const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

export const IdParam = z.string().openapi({ param: { name: 'id', in: 'path' }, example: '675f1c2e8a1b2c3d4e5f6071' });

export const ErrorEnvelope = registry.register(
  'ErrorEnvelope',
  z
    .object({
      error: z.object({
        code: z.enum(Object.values(ERROR_CODES) as [string, ...string[]]),
        message: z.string(),
        requestId: z.string().optional(),
        details: z.array(z.object({ field: z.string().optional(), issue: z.string() })).optional(),
      }),
    })
    .openapi('ErrorEnvelope'),
);

export const PageMetaSchema = z.object({
  page: z.number().int().optional(),
  pageSize: z.number().int().optional(),
  total: z.number().int().optional(),
  serverTime: z.string(),
});

export function envelope(name: string, data: z.ZodTypeAny) {
  return registry.register(name, z.object({ data, meta: PageMetaSchema.optional() }).openapi(name));
}

export function json(data: z.ZodTypeAny, description = 'successful response') {
  return { description, content: { 'application/json': { schema: data } } };
}

export const errorJson = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorEnvelope } },
});

export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1).openapi({ param: { name: 'page', in: 'query' } }),
  pageSize: z.coerce.number().int().min(1).max(200).default(20).openapi({ param: { name: 'pageSize', in: 'query' } }),
};

export function mountSwagger(app: Express): void {
  const generator = new OpenApiGeneratorV3(registry.definitions);
  const spec = generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Sugmya Metrics API',
      version: '0.1.0',
      description:
        'Real-time employee activity and productivity monitoring: device registration, activity ingest, ' +
        'screenshots, analytics, reports and administration.',
    },
    servers: [{ url: '/api/v1' }],
    tags: [
      { name: 'auth', description: 'Sign in, refresh and current session' },
      { name: 'employees', description: 'Employee accounts and profiles' },
      { name: 'teams', description: 'Teams and team history' },
      { name: 'devices', description: 'Laptop registration, heartbeat and agent status' },
      { name: 'activity', description: 'Activity ingest, timeline and raw events' },
      { name: 'screenshots', description: 'Screenshot capture and retrieval' },
      { name: 'analytics', description: 'Aggregated productivity analytics' },
      { name: 'reports', description: 'Daily, weekly and monthly productivity reports' },
      { name: 'company', description: 'Company profile and working hours' },
      { name: 'products', description: 'Products / projects tracked against activity' },
      { name: 'settings', description: 'Tracking, scoring and retention configuration' },
    ],
  });

  app.get('/docs/openapi.json', (_req, res) => res.json(spec));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'Sugmya Metrics API' }));
}

export { registry as default };
