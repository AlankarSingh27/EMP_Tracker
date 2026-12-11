import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ERROR_CODES } from '../config/constants';
import { ApiError } from '../lib/errors';
import { ok } from '../lib/response';
import { asyncHandler, authOf, requireAuth, requireRole, validate } from '../middlewares/auth';
import { DeviceModel } from '../models/Device';
import { UserModel } from '../models/User';
import { deviceDto } from '../lib/serializers';
import { assertUserAccess, scopedEmployeeIds } from '../services/scopeService';
import { getSettings } from '../services/classifyService';
import { emitDeviceStatus } from '../sockets/hub';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { DeviceSchema } from '../openapi/schemas';

const router = Router();

const DeviceListEnvelope = envelope('DeviceListEnvelope', z.object({ items: z.array(DeviceSchema) }));
const DeviceEnvelope = envelope('DeviceEnvelope', DeviceSchema);

const AgentConfig = z.object({
  idleThresholdSec: z.number().int(),
  screenshotIntervalSec: z.number().int(),
  captureScreenshots: z.boolean(),
  trackWindowTitles: z.boolean(),
  agentEnabled: z.boolean(),
});

const RegisterResponse = envelope('DeviceRegisterEnvelope', z.object({ device: DeviceSchema, config: AgentConfig }));

const ListQuery = z.object({
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  status: z.enum(['online', 'idle', 'offline']).optional().openapi({ param: { name: 'status', in: 'query' } }),
});

const RegisterBody = z.object({
  deviceKey: z.string().min(8),
  hostname: z.string().default(''),
  platform: z.string().default(''),
  osVersion: z.string().default(''),
  agentVersion: z.string().default(''),
});

const HeartbeatBody = z.object({
  deviceKey: z.string().min(8),
  state: z.enum(['active', 'idle', 'break']).default('active'),
  appName: z.string().default(''),
  windowTitle: z.string().default(''),
});

const UpdateBody = z.object({ isActive: z.boolean() });

registry.registerPath({
  method: 'get',
  path: '/devices',
  tags: ['devices'],
  summary: 'Devices visible to the caller',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: ListQuery },
  responses: { 200: json(DeviceListEnvelope) },
});

registry.registerPath({
  method: 'post',
  path: '/devices/register',
  tags: ['devices'],
  summary: 'Register (or re-register) the laptop this agent runs on',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: RegisterBody } } } },
  responses: { 200: json(RegisterResponse), 409: errorJson('Device belongs to another employee') },
});

registry.registerPath({
  method: 'post',
  path: '/devices/heartbeat',
  tags: ['devices'],
  summary: 'Agent heartbeat — updates status, last app and last seen time',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: HeartbeatBody } } } },
  responses: {
    200: json(envelope('DeviceHeartbeatEnvelope', z.object({ ok: z.boolean(), config: AgentConfig }))),
    404: errorJson('Unknown device'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/devices/{id}',
  tags: ['devices'],
  summary: 'Enable or disable a device (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), body: { content: { 'application/json': { schema: UpdateBody } } } },
  responses: { 200: json(DeviceEnvelope), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'delete',
  path: '/devices/{id}',
  tags: ['devices'],
  summary: 'Remove a device (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('DeviceDeleteEnvelope', z.object({ ok: z.boolean() }))), 403: errorJson('Admin only') },
});

router.get(
  '/',
  requireAuth,
  validate({ query: ListQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const { employeeId, status } = req.query as unknown as z.infer<typeof ListQuery>;
    const employeeIds = await scopedEmployeeIds(auth, { employeeId });

    const filter: Record<string, unknown> = { employeeId: { $in: employeeIds } };
    if (status) filter.status = status;

    const [devices, users] = await Promise.all([
      DeviceModel.find(filter).sort({ lastHeartbeatAt: -1 }).lean(),
      UserModel.find({ _id: { $in: employeeIds } }).select('name').lean(),
    ]);
    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    ok(res, {
      items: devices.map((device) =>
        deviceDto(device as unknown as Parameters<typeof deviceDto>[0], nameById.get(String(device.employeeId))),
      ),
    });
  }),
);

router.post(
  '/register',
  requireAuth,
  validate({ body: RegisterBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof RegisterBody>;

    const existing = await DeviceModel.findOne({ deviceKey: body.deviceKey });
    if (existing && String(existing.employeeId) !== auth.userId) {
      throw ApiError.conflict('This device is already registered to another employee');
    }

    const device = await DeviceModel.findOneAndUpdate(
      { deviceKey: body.deviceKey },
      {
        $set: {
          employeeId: new Types.ObjectId(auth.userId),
          hostname: body.hostname,
          platform: body.platform,
          osVersion: body.osVersion,
          agentVersion: body.agentVersion,
          isActive: true,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    const settings = await getSettings();
    ok(res, {
      device: deviceDto(device),
      config: {
        idleThresholdSec: settings.idleThresholdSec,
        screenshotIntervalSec: settings.screenshotIntervalSec,
        captureScreenshots: settings.captureScreenshots,
        trackWindowTitles: settings.trackWindowTitles,
        agentEnabled: settings.agentEnabled,
      },
    });
  }),
);

router.post(
  '/heartbeat',
  requireAuth,
  validate({ body: HeartbeatBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof HeartbeatBody>;
    const settings = await getSettings();

    const device = await DeviceModel.findOne({ deviceKey: body.deviceKey, employeeId: auth.userId });
    if (!device) throw new ApiError(404, ERROR_CODES.DEVICE_UNKNOWN, 'Device is not registered for this account');

    if (!settings.agentEnabled || !device.isActive) {
      ok(res, {
        ok: false,
        config: {
          idleThresholdSec: settings.idleThresholdSec,
          screenshotIntervalSec: settings.screenshotIntervalSec,
          captureScreenshots: false,
          trackWindowTitles: settings.trackWindowTitles,
          agentEnabled: false,
        },
      });
      return;
    }

    const now = new Date();
    device.lastHeartbeatAt = now;
    device.status = body.state === 'idle' ? 'idle' : 'online';
    device.lastState = body.state;
    device.lastApp = body.appName;
    device.ipAddress = req.ip ?? device.ipAddress;
    await device.save();

    await emitDeviceStatus({
      deviceId: String(device._id),
      employeeId: auth.userId,
      status: device.status,
      lastState: device.lastState,
      lastApp: device.lastApp,
      lastHeartbeatAt: now.toISOString(),
    });

    ok(res, {
      ok: true,
      config: {
        idleThresholdSec: settings.idleThresholdSec,
        screenshotIntervalSec: settings.screenshotIntervalSec,
        captureScreenshots: settings.captureScreenshots,
        trackWindowTitles: settings.trackWindowTitles,
        agentEnabled: settings.agentEnabled,
      },
    });
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('admin'),
  validate({ body: UpdateBody }),
  asyncHandler(async (req, res) => {
    const device = await DeviceModel.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: (req.body as z.infer<typeof UpdateBody>).isActive } },
      { new: true },
    );
    if (!device) throw ApiError.notFound('Device not found');
    ok(res, deviceDto(device));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const device = await DeviceModel.findById(req.params.id);
    if (!device) throw ApiError.notFound('Device not found');
    await assertUserAccess(authOf(req), String(device.employeeId));
    await device.deleteOne();
    ok(res, { ok: true });
  }),
);

export default router;
