import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { created, ok } from '../lib/response';
import { asyncHandler, requireAuth, requireRole, validate } from '../middlewares/auth';
import { ActivityEventModel } from '../models/ActivityEvent';
import { ProductModel } from '../models/Product';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { productDto } from '../lib/serializers';
import { getCompany } from '../services/classifyService';
import { daysAgo, eachDate, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { ProductSchema } from '../openapi/schemas';

const router = Router();

const ListQuery = z.object({
  status: z.enum(['active', 'paused', 'archived']).optional().openapi({ param: { name: 'status', in: 'query' } }),
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
});

const CreateBody = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(16),
  description: z.string().default(''),
  category: z.string().default('Product'),
  status: z.enum(['active', 'paused', 'archived']).default('active'),
  ownerTeamId: z.string().nullable().optional(),
  color: z.string().default('#0f766e'),
  dailyTargetSec: z.number().int().min(0).default(14400),
});

const UpdateBody = CreateBody.partial();

const ProductListEnvelope = envelope('ProductListEnvelope', z.object({ items: z.array(ProductSchema) }));
const ProductEnvelope = envelope('ProductEnvelope', ProductSchema);

const UsageResponse = envelope(
  'ProductUsageEnvelope',
  z.object({
    product: ProductSchema,
    range: z.object({ from: z.string(), to: z.string() }),
    series: z.array(z.object({ date: z.string(), durationSec: z.number(), employees: z.number().int() })),
    topEmployees: z.array(
      z.object({ employeeId: z.string(), name: z.string(), durationSec: z.number() }),
    ),
  }),
);

registry.registerPath({
  method: 'get',
  path: '/products',
  tags: ['products'],
  summary: 'Products with the time tracked against them',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: ListQuery },
  responses: { 200: json(ProductListEnvelope) },
});

registry.registerPath({
  method: 'post',
  path: '/products',
  tags: ['products'],
  summary: 'Create a product (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: CreateBody } } } },
  responses: { 201: json(ProductEnvelope), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'patch',
  path: '/products/{id}',
  tags: ['products'],
  summary: 'Update a product (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), body: { content: { 'application/json': { schema: UpdateBody } } } },
  responses: { 200: json(ProductEnvelope), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'delete',
  path: '/products/{id}',
  tags: ['products'],
  summary: 'Archive a product (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('ProductArchiveEnvelope', z.object({ ok: z.boolean() }))), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'get',
  path: '/products/{id}/usage',
  tags: ['products'],
  summary: 'Daily usage and top contributors for a product',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), query: ListQuery },
  responses: { 200: json(UsageResponse), 404: errorJson('Not found') },
});

async function resolveRange(query: z.infer<typeof ListQuery>) {
  const company = await getCompany();
  return {
    from: query.from ?? daysAgo(13, company.timezone),
    to: query.to ?? todayIn(company.timezone),
  };
}

router.get(
  '/',
  requireAuth,
  validate({ query: ListQuery }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as z.infer<typeof ListQuery>;
    const { from, to } = await resolveRange(query);
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;

    const [products, teams] = await Promise.all([ProductModel.find(filter).sort({ name: 1 }).lean(), TeamModel.find().select('name').lean()]);
    const teamName = new Map(teams.map((t) => [String(t._id), t.name]));

    const usage = await ActivityEventModel.aggregate<{ _id: Types.ObjectId; durationSec: number; employees: string[] }>([
      { $match: { productId: { $in: products.map((p) => p._id) }, sessionDate: { $gte: from, $lte: to } } },
      { $group: { _id: '$productId', durationSec: { $sum: '$durationSec' }, employees: { $addToSet: '$employeeId' } } },
    ]);
    const usageByProduct = new Map(usage.map((row) => [String(row._id), row]));

    ok(res, {
      items: products.map((product) => {
        const row = usageByProduct.get(String(product._id));
        return {
          ...productDto(
            product as unknown as Parameters<typeof productDto>[0],
            product.ownerTeamId ? (teamName.get(String(product.ownerTeamId)) ?? null) : null,
          ),
          trackedSec: row?.durationSec ?? 0,
          activeEmployees: row?.employees.length ?? 0,
        };
      }),
    });
  }),
);

router.post(
  '/',
  requireAuth,
  requireRole('admin'),
  validate({ body: CreateBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof CreateBody>;
    const product = await ProductModel.create({
      ...body,
      code: body.code.toUpperCase(),
      ownerTeamId: body.ownerTeamId ? new Types.ObjectId(body.ownerTeamId) : null,
    });
    created(res, productDto(product));
  }),
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('admin'),
  validate({ body: UpdateBody }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof UpdateBody>;
    const product = await ProductModel.findById(req.params.id);
    if (!product) throw ApiError.notFound('Product not found');

    if (body.name !== undefined) product.name = body.name;
    if (body.code !== undefined) product.code = body.code.toUpperCase();
    if (body.description !== undefined) product.description = body.description;
    if (body.category !== undefined) product.category = body.category;
    if (body.status !== undefined) product.status = body.status;
    if (body.color !== undefined) product.color = body.color;
    if (body.dailyTargetSec !== undefined) product.dailyTargetSec = body.dailyTargetSec;
    if (body.ownerTeamId !== undefined) {
      product.ownerTeamId = body.ownerTeamId ? new Types.ObjectId(body.ownerTeamId) : null;
    }
    await product.save();

    const team = product.ownerTeamId ? await TeamModel.findById(product.ownerTeamId).select('name').lean() : null;
    ok(res, productDto(product, team?.name ?? null));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const product = await ProductModel.findById(req.params.id);
    if (!product) throw ApiError.notFound('Product not found');
    product.status = 'archived';
    await product.save();
    ok(res, { ok: true });
  }),
);

router.get(
  '/:id/usage',
  requireAuth,
  validate({ query: ListQuery }),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as z.infer<typeof ListQuery>;
    const { from, to } = await resolveRange(query);
    const product = await ProductModel.findById(req.params.id);
    if (!product) throw ApiError.notFound('Product not found');

    const productId = product._id as Types.ObjectId;
    const [byDate, byEmployee] = await Promise.all([
      ActivityEventModel.aggregate<{ _id: string; durationSec: number; employees: string[] }>([
        { $match: { productId, sessionDate: { $gte: from, $lte: to } } },
        { $group: { _id: '$sessionDate', durationSec: { $sum: '$durationSec' }, employees: { $addToSet: '$employeeId' } } },
      ]),
      ActivityEventModel.aggregate<{ _id: Types.ObjectId; durationSec: number }>([
        { $match: { productId, sessionDate: { $gte: from, $lte: to } } },
        { $group: { _id: '$employeeId', durationSec: { $sum: '$durationSec' } } },
        { $sort: { durationSec: -1 } },
        { $limit: 8 },
      ]),
    ]);

    const dateTotals = new Map(byDate.map((row) => [row._id, row]));
    const users = await UserModel.find({ _id: { $in: byEmployee.map((row) => row._id) } }).select('name').lean();
    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    ok(res, {
      product: productDto(product),
      range: { from, to },
      series: eachDate(from, to).map((date) => ({
        date,
        durationSec: dateTotals.get(date)?.durationSec ?? 0,
        employees: dateTotals.get(date)?.employees.length ?? 0,
      })),
      topEmployees: byEmployee.map((row) => ({
        employeeId: String(row._id),
        name: nameById.get(String(row._id)) ?? 'Unknown',
        durationSec: row.durationSec,
      })),
    });
  }),
);

export default router;
