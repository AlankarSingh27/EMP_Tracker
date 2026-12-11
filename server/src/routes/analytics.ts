import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { ok } from '../lib/response';
import { asyncHandler, authOf, requireAuth, validate } from '../middlewares/auth';
import { DailySummaryModel, IDailySummary } from '../models/DailySummary';
import { DeviceModel } from '../models/Device';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { scopedEmployeeIds } from '../services/scopeService';
import { getCompany } from '../services/classifyService';
import { daysAgo, eachDate, isDateString, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';
import { CategorySchema } from '../openapi/schemas';

const router = Router();

const RangeQuery = z.object({
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
  teamId: z.string().optional().openapi({ param: { name: 'teamId', in: 'query' } }),
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  limit: z.coerce.number().int().min(1).max(50).default(10).openapi({ param: { name: 'limit', in: 'query' } }),
});

const AppUsage = z.object({
  appName: z.string(),
  category: CategorySchema,
  durationSec: z.number(),
  percent: z.number(),
});

const SiteUsage = z.object({ domain: z.string(), category: CategorySchema, durationSec: z.number() });

const SeriesPoint = z.object({
  date: z.string(),
  productivityScore: z.number().nullable(),
  activeSec: z.number(),
  distractedSec: z.number(),
  idleSec: z.number(),
  breakSec: z.number(),
  trackedSec: z.number(),
  employees: z.number().int(),
});

const LeaderboardRow = z.object({
  employeeId: z.string(),
  name: z.string(),
  designation: z.string(),
  teamName: z.string().nullable(),
  avatarColor: z.string(),
  productivityScore: z.number().nullable(),
  activeSec: z.number(),
  distractedSec: z.number(),
  idleSec: z.number(),
  breakSec: z.number(),
  trackedSec: z.number(),
  longestFocusSec: z.number(),
  appSwitches: z.number().int(),
  screenshotCount: z.number().int(),
});

const OverviewResponse = envelope(
  'AnalyticsOverviewEnvelope',
  z.object({
    range: z.object({ from: z.string(), to: z.string() }),
    kpis: z.object({
      employees: z.number().int(),
      employeesWithActivity: z.number().int(),
      devicesOnline: z.number().int(),
      devicesIdle: z.number().int(),
      devicesOffline: z.number().int(),
      avgProductivityScore: z.number().nullable(),
      activeSec: z.number(),
      idleSec: z.number(),
      breakSec: z.number(),
      distractedSec: z.number(),
      trackedSec: z.number(),
      screenshots: z.number().int(),
      events: z.number().int(),
    }),
    categories: z.array(z.object({ category: CategorySchema, durationSec: z.number(), percent: z.number() })),
    series: z.array(SeriesPoint),
    topApps: z.array(AppUsage),
    topSites: z.array(SiteUsage),
    leaderboard: z.array(LeaderboardRow),
  }),
);

const TrendsResponse = envelope('AnalyticsTrendsEnvelope', z.object({ items: z.array(SeriesPoint) }));
const AppsResponse = envelope('AnalyticsAppsEnvelope', z.object({ items: z.array(AppUsage) }));
const SitesResponse = envelope('AnalyticsSitesEnvelope', z.object({ items: z.array(SiteUsage) }));
const LeaderboardResponse = envelope('AnalyticsLeaderboardEnvelope', z.object({ items: z.array(LeaderboardRow) }));

const LiveResponse = envelope(
  'AnalyticsLiveEnvelope',
  z.object({
    devices: z.array(
      z.object({
        deviceId: z.string(),
        employeeId: z.string(),
        employeeName: z.string(),
        teamName: z.string().nullable(),
        status: z.enum(['online', 'idle', 'offline']),
        lastState: z.string(),
        lastApp: z.string(),
        lastHeartbeatAt: z.string().nullable(),
      }),
    ),
  }),
);

registry.registerPath({
  method: 'get',
  path: '/analytics/overview',
  tags: ['analytics'],
  summary: 'Headline KPIs, daily series, category split, top apps/sites and leaderboard',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: RangeQuery },
  responses: { 200: json(OverviewResponse), 403: errorJson('No access') },
});

registry.registerPath({
  method: 'get',
  path: '/analytics/trends',
  tags: ['analytics'],
  summary: 'Daily productivity trend',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: RangeQuery },
  responses: { 200: json(TrendsResponse) },
});

registry.registerPath({
  method: 'get',
  path: '/analytics/apps',
  tags: ['analytics'],
  summary: 'Most used applications',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: RangeQuery },
  responses: { 200: json(AppsResponse) },
});

registry.registerPath({
  method: 'get',
  path: '/analytics/websites',
  tags: ['analytics'],
  summary: 'Most visited websites',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: RangeQuery },
  responses: { 200: json(SitesResponse) },
});

registry.registerPath({
  method: 'get',
  path: '/analytics/employees',
  tags: ['analytics'],
  summary: 'Employee productivity leaderboard',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: RangeQuery },
  responses: { 200: json(LeaderboardResponse) },
});

registry.registerPath({
  method: 'get',
  path: '/analytics/live',
  tags: ['analytics'],
  summary: 'Current device and agent status for the live panel',
  security: [{ [bearerAuth.name]: [] }],
  responses: { 200: json(LiveResponse) },
});

interface Context {
  from: string;
  to: string;
  employeeIds: Types.ObjectId[];
  limit: number;
}

async function resolveContext(req: Parameters<typeof authOf>[0]): Promise<Context> {
  const auth = authOf(req);
  const query = req.query as unknown as z.infer<typeof RangeQuery>;
  const company = await getCompany();
  const to = query.to ?? todayIn(company.timezone);
  const from = query.from ?? daysAgo(6, company.timezone);
  const employeeIds = await scopedEmployeeIds(auth, { teamId: query.teamId, employeeId: query.employeeId });
  return { from, to, employeeIds, limit: query.limit };
}

function loadSummaries(ctx: Context): Promise<Array<IDailySummary & { _id: Types.ObjectId }>> {
  return DailySummaryModel.find({
    employeeId: { $in: ctx.employeeIds },
    date: { $gte: ctx.from, $lte: ctx.to },
  }).lean() as unknown as Promise<Array<IDailySummary & { _id: Types.ObjectId }>>;
}

function buildSeries(summaries: IDailySummary[], from: string, to: string) {
  const byDate = new Map<string, IDailySummary[]>();
  for (const summary of summaries) {
    byDate.set(summary.date, [...(byDate.get(summary.date) ?? []), summary]);
  }

  return eachDate(from, to).map((date) => {
    const daySummaries = byDate.get(date) ?? [];
    const scored = daySummaries.filter((s) => s.productivityScore !== null);
    return {
      date,
      productivityScore:
        scored.length > 0
          ? Math.round(scored.reduce((sum, s) => sum + (s.productivityScore ?? 0), 0) / scored.length)
          : null,
      activeSec: Math.round(daySummaries.reduce((sum, s) => sum + s.activeSec, 0)),
      distractedSec: Math.round(daySummaries.reduce((sum, s) => sum + s.distractedSec, 0)),
      idleSec: Math.round(daySummaries.reduce((sum, s) => sum + s.idleSec, 0)),
      breakSec: Math.round(daySummaries.reduce((sum, s) => sum + s.breakSec + s.offlineSec, 0)),
      trackedSec: Math.round(daySummaries.reduce((sum, s) => sum + s.trackedSec, 0)),
      employees: daySummaries.length,
    };
  });
}

function aggregateApps(summaries: IDailySummary[], limit: number) {
  const totals = new Map<string, { category: string; sec: number }>();
  let tracked = 0;
  for (const summary of summaries) {
    tracked += summary.trackedSec;
    for (const app of summary.topApps) {
      const current = totals.get(app.appName) ?? { category: app.category, sec: 0 };
      current.sec += app.durationSec;
      totals.set(app.appName, current);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1].sec - a[1].sec)
    .slice(0, limit)
    .map(([appName, value]) => ({
      appName,
      category: value.category as 'productive' | 'neutral' | 'unproductive',
      durationSec: Math.round(value.sec),
      percent: tracked > 0 ? Math.round((value.sec / tracked) * 1000) / 10 : 0,
    }));
}

function aggregateSites(summaries: IDailySummary[], limit: number) {
  const totals = new Map<string, { category: string; sec: number }>();
  for (const summary of summaries) {
    for (const site of summary.topSites) {
      const current = totals.get(site.domain) ?? { category: site.category, sec: 0 };
      current.sec += site.durationSec;
      totals.set(site.domain, current);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1].sec - a[1].sec)
    .slice(0, limit)
    .map(([domain, value]) => ({
      domain,
      category: value.category as 'productive' | 'neutral' | 'unproductive',
      durationSec: Math.round(value.sec),
    }));
}

async function buildLeaderboard(summaries: IDailySummary[], employeeIds: Types.ObjectId[]) {
  const [users, teams] = await Promise.all([
    UserModel.find({ _id: { $in: employeeIds } }).lean(),
    TeamModel.find().select('name').lean(),
  ]);
  const teamName = new Map(teams.map((t) => [String(t._id), t.name]));

  const byEmployee = new Map<string, IDailySummary[]>();
  for (const summary of summaries) {
    const key = String(summary.employeeId);
    byEmployee.set(key, [...(byEmployee.get(key) ?? []), summary]);
  }

  return users
    .map((user) => {
      const rows = byEmployee.get(String(user._id)) ?? [];
      const scored = rows.filter((r) => r.productivityScore !== null);
      return {
        employeeId: String(user._id),
        name: user.name,
        designation: user.designation ?? '',
        teamName: user.teamId ? (teamName.get(String(user.teamId)) ?? null) : null,
        avatarColor: user.avatarColor,
        productivityScore:
          scored.length > 0
            ? Math.round(scored.reduce((sum, r) => sum + (r.productivityScore ?? 0), 0) / scored.length)
            : null,
        activeSec: Math.round(rows.reduce((sum, r) => sum + r.activeSec, 0)),
        distractedSec: Math.round(rows.reduce((sum, r) => sum + r.distractedSec, 0)),
        idleSec: Math.round(rows.reduce((sum, r) => sum + r.idleSec, 0)),
        breakSec: Math.round(rows.reduce((sum, r) => sum + r.breakSec + r.offlineSec, 0)),
        trackedSec: Math.round(rows.reduce((sum, r) => sum + r.trackedSec, 0)),
        longestFocusSec: Math.round(Math.max(0, ...rows.map((r) => r.longestFocusSec ?? 0))),
        appSwitches: rows.reduce((sum, r) => sum + (r.appSwitches ?? 0), 0),
        screenshotCount: rows.reduce((sum, r) => sum + r.screenshotCount, 0),
      };
    })
    .sort((a, b) => (b.productivityScore ?? -1) - (a.productivityScore ?? -1));
}

router.get(
  '/overview',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const ctx = await resolveContext(req);
    const [summaries, devices, users] = await Promise.all([
      loadSummaries(ctx),
      DeviceModel.find({ employeeId: { $in: ctx.employeeIds } }).lean(),
      UserModel.find({ _id: { $in: ctx.employeeIds } }).select('_id').lean(),
    ]);

    const scored = summaries.filter((s) => s.productivityScore !== null);
    const productive = summaries.reduce((sum, s) => sum + s.productiveSec, 0);
    const neutral = summaries.reduce((sum, s) => sum + s.neutralSec, 0);
    const unproductive = summaries.reduce((sum, s) => sum + s.unproductiveSec, 0);
    const trackedTotal = productive + neutral + unproductive;

    ok(res, {
      range: { from: ctx.from, to: ctx.to },
      kpis: {
        employees: users.length,
        employeesWithActivity: new Set(summaries.map((s) => String(s.employeeId))).size,
        devicesOnline: devices.filter((d) => d.status === 'online').length,
        devicesIdle: devices.filter((d) => d.status === 'idle').length,
        devicesOffline: devices.filter((d) => d.status === 'offline').length,
        avgProductivityScore:
          scored.length > 0
            ? Math.round(scored.reduce((sum, s) => sum + (s.productivityScore ?? 0), 0) / scored.length)
            : null,
        activeSec: Math.round(summaries.reduce((sum, s) => sum + s.activeSec + s.distractedSec, 0)),
        idleSec: Math.round(summaries.reduce((sum, s) => sum + s.idleSec, 0)),
        breakSec: Math.round(summaries.reduce((sum, s) => sum + s.breakSec + s.offlineSec, 0)),
        distractedSec: Math.round(summaries.reduce((sum, s) => sum + s.distractedSec, 0)),
        trackedSec: Math.round(summaries.reduce((sum, s) => sum + s.trackedSec, 0)),
        screenshots: summaries.reduce((sum, s) => sum + s.screenshotCount, 0),
        events: summaries.reduce((sum, s) => sum + s.eventCount, 0),
      },
      categories: [
        { category: 'productive', durationSec: Math.round(productive), percent: pct(productive, trackedTotal) },
        { category: 'neutral', durationSec: Math.round(neutral), percent: pct(neutral, trackedTotal) },
        { category: 'unproductive', durationSec: Math.round(unproductive), percent: pct(unproductive, trackedTotal) },
      ],
      series: buildSeries(summaries, ctx.from, ctx.to),
      topApps: aggregateApps(summaries, ctx.limit),
      topSites: aggregateSites(summaries, ctx.limit),
      leaderboard: (await buildLeaderboard(summaries, ctx.employeeIds)).slice(0, ctx.limit),
    });
  }),
);

function pct(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 1000) / 10 : 0;
}

router.get(
  '/trends',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const ctx = await resolveContext(req);
    if (!isDateString(ctx.from) || !isDateString(ctx.to)) throw ApiError.badRequest('from and to must be YYYY-MM-DD');
    ok(res, { items: buildSeries(await loadSummaries(ctx), ctx.from, ctx.to) });
  }),
);

router.get(
  '/apps',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const ctx = await resolveContext(req);
    ok(res, { items: aggregateApps(await loadSummaries(ctx), ctx.limit) });
  }),
);

router.get(
  '/websites',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const ctx = await resolveContext(req);
    ok(res, { items: aggregateSites(await loadSummaries(ctx), ctx.limit) });
  }),
);

router.get(
  '/employees',
  requireAuth,
  validate({ query: RangeQuery }),
  asyncHandler(async (req, res) => {
    const ctx = await resolveContext(req);
    ok(res, { items: await buildLeaderboard(await loadSummaries(ctx), ctx.employeeIds) });
  }),
);

router.get(
  '/live',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const employeeIds = await scopedEmployeeIds(auth);
    const [devices, users, teams] = await Promise.all([
      DeviceModel.find({ employeeId: { $in: employeeIds } }).sort({ lastHeartbeatAt: -1 }).lean(),
      UserModel.find({ _id: { $in: employeeIds } }).select('name teamId').lean(),
      TeamModel.find().select('name').lean(),
    ]);
    const teamName = new Map(teams.map((t) => [String(t._id), t.name]));
    const userById = new Map(users.map((u) => [String(u._id), u]));

    ok(res, {
      devices: devices.map((device) => {
        const user = userById.get(String(device.employeeId));
        return {
          deviceId: String(device._id),
          employeeId: String(device.employeeId),
          employeeName: user?.name ?? 'Unknown',
          teamName: user?.teamId ? (teamName.get(String(user.teamId)) ?? null) : null,
          status: device.status,
          lastState: device.lastState,
          lastApp: device.lastApp,
          lastHeartbeatAt: device.lastHeartbeatAt ? new Date(device.lastHeartbeatAt).toISOString() : null,
        };
      }),
    });
  }),
);

export default router;
