import { Router } from 'express';
import fs from 'node:fs';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { created, ok, pageMeta } from '../lib/response';
import { asyncHandler, authOf, requireAuth, requireRole, validate } from '../middlewares/auth';
import { DeviceModel } from '../models/Device';
import { ScreenshotModel } from '../models/Screenshot';
import { UserModel } from '../models/User';
import { screenshotDto } from '../lib/serializers';
import { verifyAccessToken } from '../lib/tokens';
import { absoluteScreenshotPath, removeScreenshotAsset, storeScreenshot } from '../services/screenshotService';
import { assertUserAccess, resolveScope, scopedEmployeeIds } from '../services/scopeService';
import { getCompany } from '../services/classifyService';
import { emitScreenshotNew } from '../sockets/hub';
import { isDateString, sessionDate, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json, paginationQuery } from '../openapi/registry';
import { ScreenshotSchema } from '../openapi/schemas';

const router = Router();

const ListQuery = z.object({
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  date: z.string().optional().openapi({ param: { name: 'date', in: 'query' } }),
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
  state: z.enum(['active', 'distracted', 'idle', 'break']).optional().openapi({ param: { name: 'state', in: 'query' } }),
  ...paginationQuery,
});

const UploadBody = z.object({
  deviceKey: z.string().optional(),
  employeeId: z.string().optional(),
  capturedAt: z.string(),
  state: z.enum(['active', 'distracted', 'idle', 'break']).default('active'),
  appName: z.string().default(''),
  windowTitle: z.string().default(''),
  imageBase64: z.string().min(20),
  mimeType: z.string().default('image/jpeg'),
  width: z.number().int().default(0),
  height: z.number().int().default(0),
  source: z.enum(['agent', 'simulator', 'seed']).default('agent'),
});

const ScreenshotListEnvelope = envelope('ScreenshotListEnvelope', z.object({ items: z.array(ScreenshotSchema) }));
const ScreenshotEnvelope = envelope('ScreenshotEnvelope', ScreenshotSchema);

registry.registerPath({
  method: 'get',
  path: '/screenshots',
  tags: ['screenshots'],
  summary: 'Screenshots visible to the caller',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: ListQuery },
  responses: { 200: json(ScreenshotListEnvelope) },
});

registry.registerPath({
  method: 'post',
  path: '/screenshots',
  tags: ['screenshots'],
  summary: 'Agent screenshot upload (base64 image)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: UploadBody } } } },
  responses: { 201: json(ScreenshotEnvelope), 400: errorJson('Validation failed') },
});

registry.registerPath({
  method: 'get',
  path: '/screenshots/{id}/file',
  tags: ['screenshots'],
  summary: 'Stream the image — accepts the access token as ?token= so <img> can load it',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: { description: 'image bytes' }, 403: errorJson('No access'), 404: errorJson('Not found') },
});

registry.registerPath({
  method: 'delete',
  path: '/screenshots/{id}',
  tags: ['screenshots'],
  summary: 'Delete a screenshot (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('ScreenshotDeleteEnvelope', z.object({ ok: z.boolean() }))), 403: errorJson('Admin only') },
});

router.get(
  '/',
  requireAuth,
  validate({ query: ListQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const query = req.query as unknown as z.infer<typeof ListQuery>;
    const employeeIds = await scopedEmployeeIds(auth, { employeeId: query.employeeId });

    const filter: Record<string, unknown> = { employeeId: { $in: employeeIds } };
    if (query.date) filter.sessionDate = query.date;
    if (query.state) filter.state = query.state;
    if (query.from || query.to) {
      filter.sessionDate = {
        ...(query.from ? { $gte: query.from } : {}),
        ...(query.to ? { $lte: query.to } : {}),
      };
    }

    const [shots, total, users] = await Promise.all([
      ScreenshotModel.find(filter)
        .sort({ capturedAt: -1 })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean(),
      ScreenshotModel.countDocuments(filter),
      UserModel.find({ _id: { $in: employeeIds } }).select('name').lean(),
    ]);
    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    ok(
      res,
      {
        items: shots.map((shot) =>
          screenshotDto(shot as unknown as Parameters<typeof screenshotDto>[0], nameById.get(String(shot.employeeId))),
        ),
      },
      pageMeta(query.page, query.pageSize, total),
    );
  }),
);

router.post(
  '/',
  requireAuth,
  validate({ body: UploadBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof UploadBody>;

    const employeeId = body.employeeId ?? auth.userId;
    if (employeeId !== auth.userId) await assertUserAccess(auth, employeeId);

    const capturedAt = new Date(body.capturedAt);
    if (Number.isNaN(capturedAt.getTime())) throw ApiError.badRequest('capturedAt is not a valid timestamp');

    const company = await getCompany();
    const date = sessionDate(capturedAt, company.timezone);
    if (!isDateString(date)) throw ApiError.badRequest('capturedAt falls outside a valid day');

    const device = body.deviceKey
      ? await DeviceModel.findOne({ deviceKey: body.deviceKey, employeeId: new Types.ObjectId(employeeId) }).lean()
      : null;

    const shot = await storeScreenshot({
      employeeId,
      deviceId: device ? String(device._id) : null,
      sessionDate: date,
      capturedAt,
      state: body.state,
      appName: body.appName,
      windowTitle: body.windowTitle,
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
      width: body.width,
      height: body.height,
      source: body.source,
    });

    const dto = screenshotDto(shot as unknown as Parameters<typeof screenshotDto>[0], auth.name);
    await emitScreenshotNew({ employeeId, screenshot: dto });
    created(res, dto);
  }),
);

router.get(
  '/:id/file',
  asyncHandler(async (req, res) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const headerToken = (req.headers.authorization ?? '').replace('Bearer ', '').trim();
    const token = queryToken || headerToken;
    if (!token) throw ApiError.unauthorized();

    const claims = verifyAccessToken(token);
    const user = await UserModel.findById(claims.sub).select('status').lean();
    if (!user || user.status !== 'active') throw ApiError.unauthorized();

    const shot = await ScreenshotModel.findById(req.params.id).lean();
    if (!shot) throw ApiError.notFound('Screenshot not found');

    const scope = await resolveScope(claims.sub);
    if (!scope) throw ApiError.unauthorized();
    await assertUserAccess(scope, String(shot.employeeId));

    if (shot.storage === 'cloudinary') {
      if (!shot.cloudUrl) throw ApiError.notFound('Screenshot asset is missing');
      res.redirect(302, shot.cloudUrl);
      return;
    }

    const filePath = absoluteScreenshotPath(shot.filePath);
    if (!fs.existsSync(filePath)) throw ApiError.notFound('Screenshot file is no longer on disk');
    res.setHeader('Content-Type', shot.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const shot = await ScreenshotModel.findById(req.params.id);
    if (!shot) throw ApiError.notFound('Screenshot not found');
    await removeScreenshotAsset(shot);
    await shot.deleteOne();
    ok(res, { ok: true });
  }),
);

export default router;
