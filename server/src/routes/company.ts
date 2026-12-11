import { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { ok } from '../lib/response';
import { asyncHandler, requireAuth, requireRole, validate } from '../middlewares/auth';
import { CompanyModel } from '../models/Company';
import { DailySummaryModel } from '../models/DailySummary';
import { DeviceModel } from '../models/Device';
import { ProductModel } from '../models/Product';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { companyDto } from '../lib/serializers';
import { getCompany } from '../services/classifyService';
import { todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { CompanySchema, TeamSchema } from '../openapi/schemas';

const router = Router();

const CompanyResponse = envelope(
  'CompanyOverviewEnvelope',
  z.object({
    company: CompanySchema,
    stats: z.object({
      employees: z.number().int(),
      teams: z.number().int(),
      products: z.number().int(),
      devicesOnline: z.number().int(),
      devicesTotal: z.number().int(),
      todayAvgScore: z.number().nullable(),
      todayActiveSec: z.number(),
    }),
    teams: z.array(TeamSchema),
  }),
);

const UpdateCompanyBody = z.object({
  name: z.string().min(2).optional(),
  legalName: z.string().optional(),
  domain: z.string().optional(),
  timezone: z.string().optional(),
  workStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  workEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  workDays: z.array(z.number().int().min(0).max(6)).optional(),
  contactEmail: z.string().optional(),
  address: z.string().optional(),
  about: z.string().optional(),
});

registry.registerPath({
  method: 'get',
  path: '/company',
  tags: ['company'],
  summary: 'Company profile, working hours and headline counts',
  security: [{ [bearerAuth.name]: [] }],
  responses: { 200: json(CompanyResponse) },
});

registry.registerPath({
  method: 'patch',
  path: '/company',
  tags: ['company'],
  summary: 'Update the company profile and working hours (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: UpdateCompanyBody } } } },
  responses: { 200: json(envelope('CompanyEnvelope', CompanySchema)), 403: errorJson('Admin only') },
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const company = await getCompany();
    const date = todayIn(company.timezone);

    const teams = await TeamModel.find().sort({ name: 1 }).lean();
    const managerIds = teams.map((t) => t.managerId).filter((id): id is NonNullable<typeof id> => Boolean(id));

    const [employees, products, devices, summaries, managers] = await Promise.all([
      UserModel.countDocuments({ status: 'active' }),
      ProductModel.countDocuments({ status: 'active' }),
      DeviceModel.find().select('status').lean(),
      DailySummaryModel.find({ date }).lean(),
      UserModel.find({ _id: { $in: managerIds } }).select('name').lean(),
    ]);

    const managerName = new Map(managers.map((m) => [String(m._id), m.name]));
    const scored = summaries.filter((s) => s.productivityScore !== null);

    ok(res, {
      company: companyDto(company as unknown as Parameters<typeof companyDto>[0]),
      stats: {
        employees,
        teams: teams.length,
        products,
        devicesOnline: devices.filter((d) => d.status === 'online').length,
        devicesTotal: devices.length,
        todayAvgScore:
          scored.length > 0
            ? Math.round(scored.reduce((sum, s) => sum + (s.productivityScore ?? 0), 0) / scored.length)
            : null,
        todayActiveSec: Math.round(summaries.reduce((sum, s) => sum + s.activeSec + s.distractedSec, 0)),
      },
      teams: teams.map((team) => ({
        id: String(team._id),
        name: team.name,
        code: team.code,
        description: team.description ?? '',
        managerId: team.managerId ? String(team.managerId) : null,
        managerName: team.managerId ? (managerName.get(String(team.managerId)) ?? null) : null,
        color: team.color,
        isActive: team.isActive,
      })),
    });
  }),
);

router.patch(
  '/',
  requireAuth,
  requireRole('admin'),
  validate({ body: UpdateCompanyBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof UpdateCompanyBody>;
    const existing = await CompanyModel.findOne();
    if (!existing) throw ApiError.notFound('Company profile is missing');

    Object.assign(existing, body);
    await existing.save();

    ok(res, companyDto(existing as unknown as Parameters<typeof companyDto>[0]));
  }),
);

export default router;
