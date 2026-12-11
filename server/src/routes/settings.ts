import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../lib/response';
import { asyncHandler, requireAuth, requireRole, validate } from '../middlewares/auth';
import { SettingsModel } from '../models/Setting';
import { settingsDto } from '../lib/serializers';
import { getSettings } from '../services/classifyService';
import { emitSettingsUpdated } from '../sockets/hub';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { SettingsSchema } from '../openapi/schemas';

const router = Router();

const SettingsEnvelope = envelope('SettingsEnvelope', SettingsSchema);

const UpdateBody = z.object({
  idleThresholdSec: z.number().int().min(30).max(3600).optional(),
  screenshotIntervalSec: z.number().int().min(60).max(7200).optional(),
  captureScreenshots: z.boolean().optional(),
  trackWindowTitles: z.boolean().optional(),
  agentEnabled: z.boolean().optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
  eventRetentionDays: z.number().int().min(1).max(730).optional(),
  offlineAfterSec: z.number().int().min(60).max(1800).optional(),
  neutralWeight: z.number().min(0).max(1).optional(),
  distractedWeight: z.number().min(0).max(3).optional(),
  idleWeight: z.number().min(0).max(3).optional(),
  appRules: z
    .array(
      z.object({
        match: z.string().min(1),
        field: z.enum(['app', 'title', 'url']),
        category: z.enum(['productive', 'neutral', 'unproductive']),
      }),
    )
    .optional(),
});

registry.registerPath({
  method: 'get',
  path: '/settings',
  tags: ['settings'],
  summary: 'Tracking, scoring and retention configuration',
  security: [{ [bearerAuth.name]: [] }],
  responses: { 200: json(SettingsEnvelope) },
});

registry.registerPath({
  method: 'patch',
  path: '/settings',
  tags: ['settings'],
  summary: 'Update configuration (admin) — agents pick the change up on their next heartbeat',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: UpdateBody } } } },
  responses: { 200: json(SettingsEnvelope), 403: errorJson('Admin only') },
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    ok(res, settingsDto(settings as unknown as Parameters<typeof settingsDto>[0]));
  }),
);

router.patch(
  '/',
  requireAuth,
  requireRole('admin'),
  validate({ body: UpdateBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof UpdateBody>;
    await getSettings();

    const settings = await SettingsModel.findOne();
    if (!settings) throw new Error('settings document missing');

    if (body.appRules) settings.appRules = body.appRules.map((rule) => ({ ...rule, match: rule.match.toLowerCase() }));
    const { appRules: _ignored, ...scalars } = body;
    Object.assign(settings, scalars);
    await settings.save();

    const dto = settingsDto(settings as unknown as Parameters<typeof settingsDto>[0]);
    emitSettingsUpdated(dto);
    ok(res, dto);
  }),
);

export default router;
