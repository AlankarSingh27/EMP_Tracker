import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ActivityState, Category, RawState } from '../config/constants';
import { ApiError } from '../lib/errors';
import { created, ok, pageMeta } from '../lib/response';
import { asyncHandler, authOf, requireAuth, validate } from '../middlewares/auth';
import { ActivityEventModel } from '../models/ActivityEvent';
import { DailySummaryModel } from '../models/DailySummary';
import { DeviceModel } from '../models/Device';
import { UserModel } from '../models/User';
import { eventDto, summaryDto } from '../lib/serializers';
import { classifyActivity, domainFromUrl, getCompany, getSettings } from '../services/classifyService';
import { assertUserAccess, scopedEmployeeIds } from '../services/scopeService';
import { buildDay, Interval, recomputeDailySummary } from '../services/summaryService';
import { emitActivityIngested, emitSummaryUpdated } from '../sockets/hub';
import { daysAgo, hourBounds, hourLabel, hourOf, isDateString, sessionDate, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json, paginationQuery } from '../openapi/registry';
import { ActivityEventSchema, DailySummarySchema, TimelineHourSchema } from '../openapi/schemas';

const router = Router();

const IngestEvent = z.object({
  rawState: z.enum(['active', 'idle', 'break']),
  appName: z.string().default(''),
  windowTitle: z.string().default(''),
  url: z.string().default(''),
  productId: z.string().nullable().optional(),
  startedAt: z.string(),
  endedAt: z.string(),
  keystrokes: z.number().int().min(0).default(0),
  mouseMoves: z.number().int().min(0).default(0),
  clicks: z.number().int().min(0).default(0),
});

const IngestBody = z.object({
  deviceKey: z.string().optional(),
  employeeId: z.string().optional(),
  source: z.enum(['agent', 'simulator', 'manual']).default('agent'),
  events: z.array(IngestEvent).min(1).max(500),
});

const IngestResponse = envelope(
  'ActivityIngestEnvelope',
  z.object({
    ingested: z.number().int(),
    dates: z.array(z.string()),
    summaries: z.array(DailySummarySchema),
  }),
);

const TimelineResponse = envelope(
  'ActivityTimelineEnvelope',
  z.object({
    employee: z.object({ id: z.string(), name: z.string(), designation: z.string() }),
    date: z.string(),
    timezone: z.string(),
    workWindow: z.object({ startAt: z.string(), endAt: z.string() }),
    summary: DailySummarySchema,
    hours: z.array(TimelineHourSchema),
  }),
);

const EventsResponse = envelope('ActivityEventsEnvelope', z.object({ items: z.array(ActivityEventSchema) }));
const SummariesResponse = envelope('ActivitySummariesEnvelope', z.object({ items: z.array(DailySummarySchema) }));

const TimelineQuery = z.object({
  employeeId: z.string().openapi({ param: { name: 'employeeId', in: 'query' } }),
  date: z.string().optional().openapi({ param: { name: 'date', in: 'query' } }),
});

const EventsQuery = z.object({
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  date: z.string().optional().openapi({ param: { name: 'date', in: 'query' } }),
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
  state: z.enum(['active', 'distracted', 'idle', 'break']).optional().openapi({ param: { name: 'state', in: 'query' } }),
  appName: z.string().optional().openapi({ param: { name: 'appName', in: 'query' } }),
  ...paginationQuery,
});

const SummaryQuery = z.object({
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
});

registry.registerPath({
  method: 'post',
  path: '/activity/ingest',
  tags: ['activity'],
  summary: 'Agent batch ingest — stores events, classifies them and refreshes the daily rollup',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: IngestBody } } } },
  responses: { 201: json(IngestResponse), 400: errorJson('Validation failed'), 403: errorJson('No access') },
});

registry.registerPath({
  method: 'get',
  path: '/activity/timeline',
  tags: ['activity'],
  summary: 'Hour-by-hour timeline for one employee on one day',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: TimelineQuery },
  responses: { 200: json(TimelineResponse), 403: errorJson('No access'), 404: errorJson('Employee not found') },
});

registry.registerPath({
  method: 'get',
  path: '/activity/events',
  tags: ['activity'],
  summary: 'Raw activity events',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: EventsQuery },
  responses: { 200: json(EventsResponse) },
});

registry.registerPath({
  method: 'get',
  path: '/activity/summary',
  tags: ['activity'],
  summary: 'Stored daily summaries for a date range',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: SummaryQuery },
  responses: { 200: json(SummariesResponse) },
});

function deriveState(rawState: RawState, category: Category): ActivityState {
  if (rawState === 'idle') return 'idle';
  if (rawState === 'break') return 'break';
  return category === 'unproductive' ? 'distracted' : 'active';
}

type Slice = Interval & { durationSec: number };

function slicesForHour(intervals: Interval[], bounds: { start: Date; end: Date }): Slice[] {
  const slices: Slice[] = [];
  for (const interval of intervals) {
    const start = Math.max(interval.start.getTime(), bounds.start.getTime());
    const end = Math.min(interval.end.getTime(), bounds.end.getTime());
    if (end <= start) continue;
    slices.push({ ...interval, start: new Date(start), end: new Date(end), durationSec: (end - start) / 1000 });
  }
  return slices;
}

/** Adjacent slices of the same state and app are one bar on the timeline. */
function mergeSlices(slices: Slice[]): Slice[] {
  const merged: Slice[] = [];
  for (const slice of slices) {
    const previous = merged[merged.length - 1];
    if (
      previous &&
      previous.state === slice.state &&
      previous.appName === slice.appName &&
      previous.end.getTime() === slice.start.getTime()
    ) {
      previous.end = slice.end;
      previous.durationSec += slice.durationSec;
      continue;
    }
    merged.push({ ...slice });
  }
  return merged;
}

router.post(
  '/ingest',
  requireAuth,
  validate({ body: IngestBody }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const body = req.body as z.infer<typeof IngestBody>;

    const employeeId = body.employeeId ?? auth.userId;
    if (employeeId !== auth.userId) await assertUserAccess(auth, employeeId);

    const [settings, company] = await Promise.all([getSettings(), getCompany()]);
    const device = body.deviceKey
      ? await DeviceModel.findOne({ deviceKey: body.deviceKey, employeeId: new Types.ObjectId(employeeId) }).lean()
      : null;

    const docs = body.events.map((event) => {
      const startedAt = new Date(event.startedAt);
      const endedAt = new Date(event.endedAt);
      if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime()) || endedAt <= startedAt) {
        throw ApiError.badRequest('Each event needs a valid startedAt before endedAt');
      }
      const category = classifyActivity(event, settings.appRules);
      return {
        employeeId: new Types.ObjectId(employeeId),
        deviceId: device ? device._id : null,
        sessionDate: sessionDate(startedAt, company.timezone),
        rawState: event.rawState,
        state: deriveState(event.rawState, category),
        appName: event.appName,
        windowTitle: settings.trackWindowTitles ? event.windowTitle : '',
        url: event.url,
        domain: domainFromUrl(event.url),
        category,
        productId: event.productId ? new Types.ObjectId(event.productId) : null,
        startedAt,
        endedAt,
        durationSec: Math.round((endedAt.getTime() - startedAt.getTime()) / 1000),
        keystrokes: event.keystrokes,
        mouseMoves: event.mouseMoves,
        clicks: event.clicks,
        source: body.source,
      };
    });

    await ActivityEventModel.insertMany(docs);

    const dates = [...new Set(docs.map((doc) => doc.sessionDate))];
    const summaries = [];
    for (const date of dates) {
      const summary = await recomputeDailySummary(employeeId, date);
      if (!summary) continue;
      summaries.push(summaryDto(summary));
      await emitSummaryUpdated({
        employeeId,
        date,
        productivityScore: summary.productivityScore,
        activeSec: Math.round(summary.activeSec + summary.distractedSec),
        idleSec: Math.round(summary.idleSec),
        breakSec: Math.round(summary.breakSec + summary.offlineSec),
      });
    }

    await emitActivityIngested({ employeeId, date: dates[0], eventCount: docs.length });
    created(res, { ingested: docs.length, dates, summaries });
  }),
);

router.get(
  '/timeline',
  requireAuth,
  validate({ query: TimelineQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const { employeeId, date: rawDate } = req.query as unknown as z.infer<typeof TimelineQuery>;
    await assertUserAccess(auth, employeeId);

    const company = await getCompany();
    const date = rawDate ?? todayIn(company.timezone);
    if (!isDateString(date)) throw ApiError.badRequest('date must be YYYY-MM-DD');

    const user = await UserModel.findById(employeeId).lean();
    if (!user) throw ApiError.notFound('Employee not found');

    const { summary, intervals, workWindow, timezone } = await buildDay(employeeId, date);
    const bounds = hourBounds(date, timezone);

    const workStartHour = Number(company.workStart.split(':')[0]);
    const workEndHour = Number(company.workEnd.split(':')[0]);
    const firstHour = summary.firstActivityAt ? hourOf(new Date(summary.firstActivityAt), timezone) : workStartHour;
    const lastHour = summary.lastActivityAt ? hourOf(new Date(summary.lastActivityAt), timezone) : workEndHour;
    const fromHour = Math.max(0, Math.min(workStartHour, firstHour));
    const toHour = Math.min(23, Math.max(workEndHour, lastHour));

    const hours = [];
    for (let hour = fromHour; hour <= toHour; hour += 1) {
      const hourSummary = summary.hours[hour];
      hours.push({
        hour,
        label: hourLabel(hour),
        trackedSec: Math.round(hourSummary.trackedSec),
        dominantState: hourSummary.dominantState,
        segments: mergeSlices(slicesForHour(intervals, bounds[hour])).map((segment) => ({
          state: segment.state,
          startAt: segment.start.toISOString(),
          endAt: segment.end.toISOString(),
          durationSec: Math.round(segment.durationSec),
          appName: segment.appName,
          category: segment.category,
        })),
        apps: hourSummary.apps,
        screenshotCount: hourSummary.screenshotCount,
      });
    }

    ok(res, {
      employee: { id: String(user._id), name: user.name, designation: user.designation ?? '' },
      date,
      timezone,
      workWindow: { startAt: workWindow.start.toISOString(), endAt: workWindow.end.toISOString() },
      summary: summaryDto(summary),
      hours,
    });
  }),
);

router.get(
  '/events',
  requireAuth,
  validate({ query: EventsQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const query = req.query as unknown as z.infer<typeof EventsQuery>;
    const employeeIds = await scopedEmployeeIds(auth, { employeeId: query.employeeId });

    const filter: Record<string, unknown> = { employeeId: { $in: employeeIds } };
    if (query.date) filter.sessionDate = query.date;
    if (query.state) filter.state = query.state;
    if (query.appName) filter.appName = query.appName;
    if (query.from || query.to) {
      filter.startedAt = {
        ...(query.from ? { $gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
        ...(query.to ? { $lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
      };
    }

    const [events, total] = await Promise.all([
      ActivityEventModel.find(filter)
        .sort({ startedAt: -1 })
        .skip((query.page - 1) * query.pageSize)
        .limit(query.pageSize)
        .lean(),
      ActivityEventModel.countDocuments(filter),
    ]);

    ok(
      res,
      { items: events.map((event) => eventDto(event as unknown as Parameters<typeof eventDto>[0])) },
      pageMeta(query.page, query.pageSize, total),
    );
  }),
);

router.get(
  '/summary',
  requireAuth,
  validate({ query: SummaryQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const query = req.query as unknown as z.infer<typeof SummaryQuery>;
    const company = await getCompany();
    const employeeIds = await scopedEmployeeIds(auth, { employeeId: query.employeeId });
    const from = query.from ?? daysAgo(6, company.timezone);
    const to = query.to ?? todayIn(company.timezone);

    const summaries = await DailySummaryModel.find({
      employeeId: { $in: employeeIds },
      date: { $gte: from, $lte: to },
    })
      .sort({ date: -1 })
      .lean();

    ok(res, { items: summaries.map((summary) => summaryDto(summary as unknown as Parameters<typeof summaryDto>[0])) });
  }),
);

export default router;
