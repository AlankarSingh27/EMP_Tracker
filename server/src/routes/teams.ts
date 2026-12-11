import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { created, ok } from '../lib/response';
import { asyncHandler, authOf, requireAuth, requireRole, validate } from '../middlewares/auth';
import { DailySummaryModel } from '../models/DailySummary';
import { TeamHistoryModel } from '../models/TeamHistory';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { teamDto, userDto } from '../lib/serializers';
import { getCompany } from '../services/classifyService';
import { daysAgo, eachDate, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { TeamSchema, UserSchema } from '../openapi/schemas';

const router = Router();

const TeamRow = TeamSchema.extend({
  todayScore: z.number().nullable().optional(),
  activeMembers: z.number().int().optional(),
});

const TeamListEnvelope = envelope('TeamListEnvelope', z.object({ items: z.array(TeamRow) }));
const TeamEnvelope = envelope('TeamEnvelope', TeamRow);

const HistoryEntry = registry.register(
  'TeamHistoryEntry',
  z.object({
    id: z.string(),
    teamId: z.string(),
    type: z.enum(['team_created', 'member_added', 'member_removed', 'manager_changed', 'team_renamed']),
    note: z.string(),
    at: z.string(),
    actorName: z.string().nullable(),
    targetName: z.string().nullable(),
  }),
);

const HistoryEnvelope = envelope('TeamHistoryEnvelope', z.object({ items: z.array(HistoryEntry) }));

const TrendPoint = z.object({
  date: z.string(),
  productivityScore: z.number().nullable(),
  activeSec: z.number(),
  idleSec: z.number(),
  breakSec: z.number(),
  members: z.number().int(),
});

const TrendEnvelope = envelope('TeamTrendEnvelope', z.object({ items: z.array(TrendPoint) }));

const CreateTeamBody = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(12),
  description: z.string().default(''),
  managerId: z.string().nullable().optional(),
  color: z.string().default('#0f766e'),
});

const UpdateTeamBody = CreateTeamBody.partial();

const RangeQuery = z.object({
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
  limit: z.coerce.number().int().min(1).max(200).default(50).openapi({ param: { name: 'limit', in: 'query' } }),
});

registry.registerPath({
  method: 'get',
  path: '/teams',
  tags: ['teams'],
  summary: 'Teams visible to the caller',
  security: [{ [bearerAuth.name]: [] }],
  responses: { 200: json(TeamListEnvelope) },
});

registry.registerPath({
  method: 'post',
  path: '/teams',
  tags: ['teams'],
  summary: 'Create a team (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: CreateTeamBody } } } },
  responses: { 201: json(TeamEnvelope), 403: errorJson('Admin only') },
});

registry.registerPath({
  method: 'patch',
  path: '/teams/{id}',
  tags: ['teams'],
  summary: 'Update a team (admin or the team manager)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), body: { content: { 'application/json': { schema: UpdateTeamBody } } } },
  responses: { 200: json(TeamEnvelope), 403: errorJson('No access') },
});

registry.registerPath({
  method: 'delete',
  path: '/teams/{id}',
  tags: ['teams'],
  summary: 'Delete an empty team (admin)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('TeamDeleteEnvelope', z.object({ ok: z.boolean() }))), 400: errorJson('Team has members') },
});

registry.registerPath({
  method: 'get',
  path: '/teams/{id}/members',
  tags: ['teams'],
  summary: 'Members of a team',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }) },
  responses: { 200: json(envelope('TeamMembersEnvelope', z.object({ items: z.array(UserSchema) }))) },
});

registry.registerPath({
  method: 'get',
  path: '/teams/{id}/history',
  tags: ['teams'],
  summary: 'Membership and manager change log for a team',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), query: RangeQuery },
  responses: { 200: json(HistoryEnvelope) },
});

registry.registerPath({
  method: 'get',
  path: '/teams/{id}/trend',
  tags: ['teams'],
  summary: 'Daily productivity trend for a team',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: z.object({ id: z.string() }), query: RangeQuery },
  responses: { 200: json(TrendEnvelope) },
});

async function visibleTeams(auth: ReturnType<typeof authOf>) {
  if (auth.role === 'admin') return TeamModel.find().sort({ name: 1 }).lean();
  const ids = [...auth.managedTeamIds, ...(auth.teamId ? [auth.teamId] : [])];
  return TeamModel.find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }).sort({ name: 1 }).lean();
}

function assertTeamAccess(auth: ReturnType<typeof authOf>, teamId: string): void {
  if (auth.role === 'admin') return;
  if (auth.managedTeamIds.includes(teamId) || auth.teamId === teamId) return;
  throw ApiError.forbidden('You do not have access to this team');
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const teams = await visibleTeams(auth);
    const teamIds = teams.map((t) => t._id);

    const [members, managers, company] = await Promise.all([
      UserModel.find({ teamId: { $in: teamIds } }).select('_id name teamId').lean(),
      UserModel.find({ _id: { $in: teams.map((t) => t.managerId).filter(Boolean) } }).select('_id name').lean(),
      getCompany(),
    ]);

    const today = todayIn(company.timezone);
    const summaries = await DailySummaryModel.find({ employeeId: { $in: members.map((m) => m._id) }, date: today }).lean();

    const managerName = new Map(managers.map((m) => [String(m._id), m.name]));
    const membersByTeam = new Map<string, Types.ObjectId[]>();
    for (const member of members) {
      const key = String(member.teamId);
      membersByTeam.set(key, [...(membersByTeam.get(key) ?? []), member._id as Types.ObjectId]);
    }

    const items = teams.map((team) => {
      const teamMembers = membersByTeam.get(String(team._id)) ?? [];
      const teamSummaries = summaries.filter((s) => teamMembers.some((id) => String(id) === String(s.employeeId)));
      const scored = teamSummaries.filter((s) => s.productivityScore !== null);
      const avg =
        scored.length > 0
          ? Math.round(scored.reduce((sum, s) => sum + (s.productivityScore ?? 0), 0) / scored.length)
          : null;

      return {
        ...teamDto(
          team as unknown as Parameters<typeof teamDto>[0],
          team.managerId ? (managerName.get(String(team.managerId)) ?? null) : null,
          teamMembers.length,
        ),
        todayScore: avg,
        activeMembers: teamSummaries.length,
      };
    });

    ok(res, { items });
  }),
);

router.post(
  '/',
  requireAuth,
  requireRole('admin'),
  validate({ body: CreateTeamBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof CreateTeamBody>;
    const team = await TeamModel.create({
      name: body.name,
      code: body.code.toUpperCase(),
      description: body.description,
      managerId: body.managerId ? new Types.ObjectId(body.managerId) : null,
      color: body.color,
    });

    await TeamHistoryModel.create({
      teamId: team._id,
      type: 'team_created',
      actorId: new Types.ObjectId(auth.userId),
      note: `Team created as ${team.name}`,
    });

    created(res, teamDto(team, null, 0));
  }),
);

router.patch(
  '/:id',
  requireAuth,
  validate({ body: UpdateTeamBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof UpdateTeamBody>;
    assertTeamAccess(auth, req.params.id);
    if (auth.role !== 'admin' && (body.managerId !== undefined || body.code !== undefined)) {
      throw ApiError.forbidden('Only an admin can change the manager or team code');
    }

    const team = await TeamModel.findById(req.params.id);
    if (!team) throw ApiError.notFound('Team not found');

    const previousManager = team.managerId ? String(team.managerId) : null;
    const previousName = team.name;

    if (body.name !== undefined) team.name = body.name;
    if (body.code !== undefined) team.code = body.code.toUpperCase();
    if (body.description !== undefined) team.description = body.description;
    if (body.color !== undefined) team.color = body.color;
    if (body.managerId !== undefined) team.managerId = body.managerId ? new Types.ObjectId(body.managerId) : null;
    await team.save();

    const actorId = new Types.ObjectId(auth.userId);
    if (body.managerId !== undefined && previousManager !== (team.managerId ? String(team.managerId) : null)) {
      const manager = team.managerId ? await UserModel.findById(team.managerId).select('name').lean() : null;
      await TeamHistoryModel.create({
        teamId: team._id,
        type: 'manager_changed',
        actorId,
        targetUserId: team.managerId,
        note: manager ? `${manager.name} became the team manager` : 'Team manager cleared',
      });
    } else if (body.name !== undefined && body.name !== previousName) {
      await TeamHistoryModel.create({
        teamId: team._id,
        type: 'team_renamed',
        actorId,
        note: `Renamed from ${previousName} to ${team.name}`,
      });
    }

    const manager = team.managerId ? await UserModel.findById(team.managerId).select('name').lean() : null;
    const memberCount = await UserModel.countDocuments({ teamId: team._id });
    ok(res, teamDto(team, manager?.name ?? null, memberCount));
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const memberCount = await UserModel.countDocuments({ teamId: new Types.ObjectId(req.params.id) });
    if (memberCount > 0) throw ApiError.badRequest('Move the members to another team before deleting it');

    await TeamModel.deleteOne({ _id: req.params.id });
    await TeamHistoryModel.deleteMany({ teamId: new Types.ObjectId(req.params.id) });
    ok(res, { ok: true });
  }),
);

router.get(
  '/:id/members',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    assertTeamAccess(auth, req.params.id);
    const members = await UserModel.find({ teamId: new Types.ObjectId(req.params.id) }).sort({ name: 1 }).lean();
    const team = await TeamModel.findById(req.params.id).select('name').lean();
    ok(res, { items: members.map((m) => userDto(m as unknown as Parameters<typeof userDto>[0], team?.name ?? null)) });
  }),
);

router.get(
  '/:id/history',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    assertTeamAccess(auth, req.params.id);
    const { limit } = req.query as unknown as z.infer<typeof RangeQuery>;

    const entries = await TeamHistoryModel.find({ teamId: new Types.ObjectId(req.params.id) })
      .sort({ at: -1 })
      .limit(limit)
      .lean();

    const userIds = [
      ...entries.map((e) => e.actorId).filter(Boolean),
      ...entries.map((e) => e.targetUserId).filter(Boolean),
    ] as Types.ObjectId[];
    const users = await UserModel.find({ _id: { $in: userIds } }).select('name').lean();
    const nameById = new Map(users.map((u) => [String(u._id), u.name]));

    ok(res, {
      items: entries.map((entry) => ({
        id: String(entry._id),
        teamId: String(entry.teamId),
        type: entry.type,
        note: entry.note,
        at: new Date(entry.at).toISOString(),
        actorName: entry.actorId ? (nameById.get(String(entry.actorId)) ?? null) : null,
        targetName: entry.targetUserId ? (nameById.get(String(entry.targetUserId)) ?? null) : null,
      })),
    });
  }),
);

router.get(
  '/:id/trend',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    assertTeamAccess(auth, req.params.id);
    const company = await getCompany();
    const query = req.query as unknown as z.infer<typeof RangeQuery>;
    const to = query.to ?? todayIn(company.timezone);
    const from = query.from ?? daysAgo(13, company.timezone);

    const members = await UserModel.find({ teamId: new Types.ObjectId(req.params.id) }).select('_id').lean();
    const memberIds = members.map((m) => m._id as Types.ObjectId);
    const summaries = await DailySummaryModel.find({
      employeeId: { $in: memberIds },
      date: { $gte: from, $lte: to },
    }).lean();

    const byDate = new Map<string, typeof summaries>();
    for (const summary of summaries) {
      byDate.set(summary.date, [...(byDate.get(summary.date) ?? []), summary]);
    }

    const items = eachDate(from, to).map((date) => {
      const daySummaries = byDate.get(date) ?? [];
      const scored = daySummaries.filter((s) => s.productivityScore !== null);
      return {
        date,
        productivityScore:
          scored.length > 0
            ? Math.round(scored.reduce((sum, s) => sum + (s.productivityScore ?? 0), 0) / scored.length)
            : null,
        activeSec: Math.round(daySummaries.reduce((sum, s) => sum + s.activeSec + s.distractedSec, 0)),
        idleSec: Math.round(daySummaries.reduce((sum, s) => sum + s.idleSec, 0)),
        breakSec: Math.round(daySummaries.reduce((sum, s) => sum + s.breakSec + s.offlineSec, 0)),
        members: daySummaries.length,
      };
    });

    ok(res, { items });
  }),
);

export default router;
