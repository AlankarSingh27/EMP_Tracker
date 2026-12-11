import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { created, ok, pageMeta } from '../lib/response';
import { asyncHandler, authOf, requireAuth, requireRole, validate } from '../middlewares/auth';
import { DailySummaryModel } from '../models/DailySummary';
import { DeviceModel } from '../models/Device';
import { RefreshTokenModel } from '../models/RefreshToken';
import { TeamHistoryModel } from '../models/TeamHistory';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { deviceDto, userDto } from '../lib/serializers';
import { assertUserAccess, visibleUserFilter } from '../services/scopeService';
import { getCompany } from '../services/classifyService';
import { todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json, paginationQuery } from '../openapi/registry';
import { DeviceSchema, UserSchema } from '../openapi/schemas';

const router = Router();

const EmployeeRow = registry.register(
  'EmployeeRow',
  UserSchema.extend({
    device: DeviceSchema.nullable().optional(),
    today: z
      .object({
        productivityScore: z.number().nullable(),
        activeSec: z.number(),
        idleSec: z.number(),
        breakSec: z.number(),
        trackedSec: z.number(),
        screenshotCount: z.number().int(),
      })
      .nullable()
      .optional(),
  }),
);

const EmployeeListEnvelope = envelope('EmployeeListEnvelope', z.object({ items: z.array(EmployeeRow) }));
const EmployeeEnvelope = envelope('EmployeeEnvelope', EmployeeRow);

const ListQuery = z.object({
  search: z.string().trim().optional().openapi({ param: { name: 'search', in: 'query' } }),
  teamId: z.string().optional().openapi({ param: { name: 'teamId', in: 'query' } }),
  role: z.enum(['admin', 'manager', 'employee']).optional().openapi({ param: { name: 'role', in: 'query' } }),
  status: z.enum(['active', 'disabled']).optional().openapi({ param: { name: 'status', in: 'query' } }),
  ...paginationQuery,
});

const CreateBody = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['admin', 'manager', 'employee']).default('employee'),
  employeeCode: z.string().min(2),
  designation: z.string().default(''),
  department: z.string().default(''),
  teamId: z.string().nullable().optional(),
  avatarColor: z.string().default('#0f766e'),
});

const UpdateBody = CreateBody.partial().omit({ password: true }).extend({
  status: z.enum(['active', 'disabled']).optional(),
});

const ResetPasswordBody = z.object({ newPassword: z.string().min(8) });

registry.registerPath({
  method: 'get',
  path: '/employees',
  tags: ['employees'],
  summary: 'List employees visible to the caller',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: ListQuery },
  responses: { 200: json(EmployeeListEnvelope), 401: errorJson('Authentication required') },
});

registry.registerPath({
  method: 'get',
  path: '/employees/{id}',
  tags: ['employees'],
  summary: 'One employee with device and today summary',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(EmployeeEnvelope), 403: errorJson('No access'), 404: errorJson('Not found') },
});

registry.registerPath({
  method: 'post',
  path: '/employees',
  tags: ['employees'],
  summary: 'Create an employee (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: CreateBody } } } },
  responses: { 201: json(EmployeeEnvelope), 403: errorJson('Admin only'), 409: errorJson('Duplicate email or code') },
});

registry.registerPath({
  method: 'patch',
  path: '/employees/{id}',
  tags: ['employees'],
  summary: 'Update an employee (admin, or the employee editing their own profile)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), body: { content: { 'application/json': { schema: UpdateBody } } } },
  responses: { 200: json(EmployeeEnvelope), 403: errorJson('No access'), 404: errorJson('Not found') },
});

registry.registerPath({
  method: 'delete',
  path: '/employees/{id}',
  tags: ['employees'],
  summary: 'Deactivate an employee and revoke their sessions (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('EmployeeDeactivateEnvelope', z.object({ ok: z.boolean() }))), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'post',
  path: '/employees/{id}/reset-password',
  tags: ['employees'],
  summary: 'Set a new password for an employee (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string() }),
    body: { content: { 'application/json': { schema: ResetPasswordBody } } },
  },
  responses: { 200: json(envelope('EmployeeResetEnvelope', z.object({ ok: z.boolean() }))), 403: errorJson('Admin only') },
});

async function hydrateRows(users: Array<Record<string, unknown>>) {
  const ids = users.map((u) => u._id as Types.ObjectId);
  const company = await getCompany();
  const date = todayIn(company.timezone);

  const [teams, devices, summaries] = await Promise.all([
    TeamModel.find().select('name').lean(),
    DeviceModel.find({ employeeId: { $in: ids } }).lean(),
    DailySummaryModel.find({ employeeId: { $in: ids }, date }).lean(),
  ]);

  const teamName = new Map(teams.map((t) => [String(t._id), t.name]));
  const deviceByEmployee = new Map(devices.map((d) => [String(d.employeeId), d]));
  const summaryByEmployee = new Map(summaries.map((s) => [String(s.employeeId), s]));

  return users.map((raw) => {
    const user = raw as unknown as Parameters<typeof userDto>[0];
    const device = deviceByEmployee.get(String(user._id));
    const summary = summaryByEmployee.get(String(user._id));
    return {
      ...userDto(user, user.teamId ? (teamName.get(String(user.teamId)) ?? null) : null),
      device: device ? deviceDto(device as unknown as Parameters<typeof deviceDto>[0]) : null,
      today: summary
        ? {
            productivityScore: summary.productivityScore,
            activeSec: Math.round(summary.activeSec + summary.distractedSec),
            idleSec: Math.round(summary.idleSec),
            breakSec: Math.round(summary.breakSec + summary.offlineSec),
            trackedSec: Math.round(summary.trackedSec),
            screenshotCount: summary.screenshotCount,
          }
        : null,
    };
  });
}

router.get(
  '/',
  requireAuth,
  validate({ query: ListQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const { search, teamId, role, status, page, pageSize } = req.query as unknown as z.infer<typeof ListQuery>;

    const extra: Record<string, unknown> = {};
    if (teamId) extra.teamId = new Types.ObjectId(teamId);
    if (role) extra.role = role;
    if (status) extra.status = status;
    if (search) {
      const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      extra.$or = [{ name: pattern }, { email: pattern }, { employeeCode: pattern }];
    }

    const filter = { $and: [visibleUserFilter(auth), extra] };
    const [users, total] = await Promise.all([
      UserModel.find(filter).sort({ name: 1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
      UserModel.countDocuments(filter),
    ]);

    ok(res, { items: await hydrateRows(users as unknown as Array<Record<string, unknown>>) }, pageMeta(page, pageSize, total));
  }),
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    await assertUserAccess(auth, req.params.id);
    const user = await UserModel.findById(req.params.id).lean();
    if (!user) throw ApiError.notFound('Employee not found');
    const [row] = await hydrateRows([user as unknown as Record<string, unknown>]);
    ok(res, row);
  }),
);

router.post(
  '/',
  requireAuth,
  requireRole('admin'),
  validate({ body: CreateBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof CreateBody>;
    const user = await UserModel.create({
      name: body.name,
      email: body.email.toLowerCase(),
      passwordHash: await bcrypt.hash(body.password, 10),
      role: body.role,
      employeeCode: body.employeeCode,
      designation: body.designation,
      department: body.department,
      teamId: body.teamId ? new Types.ObjectId(body.teamId) : null,
      avatarColor: body.avatarColor,
    });

    if (body.teamId) {
      await TeamHistoryModel.create({
        teamId: new Types.ObjectId(body.teamId),
        type: 'member_added',
        actorId: new Types.ObjectId(authOf(req).userId),
        targetUserId: user._id,
        note: `${user.name} joined as ${user.designation || user.role}`,
      });
    }

    const [row] = await hydrateRows([user.toObject() as unknown as Record<string, unknown>]);
    created(res, row);
  }),
);

router.patch(
  '/:id',
  requireAuth,
  validate({ body: UpdateBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof UpdateBody>;
    await assertUserAccess(auth, req.params.id);
    if (auth.role !== 'admin' && (body.role || body.status || body.teamId !== undefined || body.employeeCode)) {
      throw ApiError.forbidden('Only an admin can change role, status, team or employee code');
    }

    const user = await UserModel.findById(req.params.id);
    if (!user) throw ApiError.notFound('Employee not found');

    const previousTeamId = user.teamId ? String(user.teamId) : null;
    if (body.name !== undefined) user.name = body.name;
    if (body.email !== undefined) user.email = body.email.toLowerCase();
    if (body.designation !== undefined) user.designation = body.designation;
    if (body.department !== undefined) user.department = body.department;
    if (body.avatarColor !== undefined) user.avatarColor = body.avatarColor;
    if (body.role !== undefined) user.role = body.role;
    if (body.status !== undefined) user.status = body.status;
    if (body.employeeCode !== undefined) user.employeeCode = body.employeeCode;
    if (body.teamId !== undefined) user.teamId = body.teamId ? new Types.ObjectId(body.teamId) : null;
    await user.save();

    const nextTeamId = user.teamId ? String(user.teamId) : null;
    if (previousTeamId !== nextTeamId) {
      const actorId = new Types.ObjectId(auth.userId);
      if (previousTeamId) {
        await TeamHistoryModel.create({
          teamId: new Types.ObjectId(previousTeamId),
          type: 'member_removed',
          actorId,
          targetUserId: user._id,
          note: `${user.name} moved out of the team`,
        });
      }
      if (nextTeamId) {
        await TeamHistoryModel.create({
          teamId: new Types.ObjectId(nextTeamId),
          type: 'member_added',
          actorId,
          targetUserId: user._id,
          note: `${user.name} joined the team`,
        });
      }
    }

    if (body.status === 'disabled' || body.role !== undefined) {
      user.tokenVersion += 1;
      await user.save();
      await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    }

    const [row] = await hydrateRows([user.toObject() as unknown as Record<string, unknown>]);
    ok(res, row);
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    if (req.params.id === auth.userId) throw ApiError.badRequest('You cannot deactivate your own account');

    const user = await UserModel.findById(req.params.id);
    if (!user) throw ApiError.notFound('Employee not found');

    user.status = 'disabled';
    user.tokenVersion += 1;
    await user.save();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    ok(res, { ok: true });
  }),
);

router.post(
  '/:id/reset-password',
  requireAuth,
  requireRole('admin'),
  validate({ body: ResetPasswordBody }),
  asyncHandler(async (req, res) => {
    const { newPassword } = req.body as z.infer<typeof ResetPasswordBody>;
    const user = await UserModel.findById(req.params.id);
    if (!user) throw ApiError.notFound('Employee not found');

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.tokenVersion += 1;
    await user.save();
    await RefreshTokenModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    ok(res, { ok: true });
  }),
);

export default router;
