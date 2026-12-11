import { Router } from 'express';
import dayjs from 'dayjs';
import { z } from 'zod';
import { ApiError } from '../lib/errors';
import { ok } from '../lib/response';
import { asyncHandler, authOf, requireAuth, validate } from '../middlewares/auth';
import { DailySummaryModel, IDailySummary } from '../models/DailySummary';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { scopedEmployeeIds } from '../services/scopeService';
import { getCompany } from '../services/classifyService';
import { daysAgo, isDateString, todayIn } from '../lib/time';
import { registry, bearerAuth, envelope, errorJson, json } from '../openapi/registry';

const router = Router();

const ReportQuery = z.object({
  period: z.enum(['daily', 'weekly', 'monthly']).default('daily').openapi({ param: { name: 'period', in: 'query' } }),
  from: z.string().optional().openapi({ param: { name: 'from', in: 'query' } }),
  to: z.string().optional().openapi({ param: { name: 'to', in: 'query' } }),
  teamId: z.string().optional().openapi({ param: { name: 'teamId', in: 'query' } }),
  employeeId: z.string().optional().openapi({ param: { name: 'employeeId', in: 'query' } }),
  format: z.enum(['json', 'csv']).default('json').openapi({ param: { name: 'format', in: 'query' } }),
});

const ReportRow = z.object({
  period: z.string(),
  employeeId: z.string(),
  employeeName: z.string(),
  teamName: z.string().nullable(),
  productivityScore: z.number().nullable(),
  activeSec: z.number(),
  distractedSec: z.number(),
  idleSec: z.number(),
  breakSec: z.number(),
  trackedSec: z.number(),
  screenshots: z.number().int(),
  days: z.number().int(),
});

const ReportEnvelope = envelope(
  'ProductivityReportEnvelope',
  z.object({
    period: z.enum(['daily', 'weekly', 'monthly']),
    range: z.object({ from: z.string(), to: z.string() }),
    items: z.array(ReportRow),
  }),
);

registry.registerPath({
  method: 'get',
  path: '/reports/productivity',
  tags: ['reports'],
  summary: 'Daily, weekly or monthly productivity report (JSON or CSV)',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: ReportQuery },
  responses: {
    200: json(ReportEnvelope, 'Report rows, or a CSV download when format=csv'),
    400: errorJson('Invalid range'),
  },
});

function periodKey(date: string, period: 'daily' | 'weekly' | 'monthly'): string {
  if (period === 'daily') return date;
  const day = dayjs(date);
  if (period === 'monthly') return day.format('YYYY-MM');
  const start = day.startOf('week');
  return `${start.format('YYYY-MM-DD')} → ${start.add(6, 'day').format('YYYY-MM-DD')}`;
}

function csvCell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

router.get(
  '/productivity',
  requireAuth,
  validate({ query: ReportQuery }),
  asyncHandler(async (req, res) => {
    const auth = authOf(req);
    const query = req.query as unknown as z.infer<typeof ReportQuery>;
    const company = await getCompany();

    const to = query.to ?? todayIn(company.timezone);
    const from = query.from ?? daysAgo(query.period === 'daily' ? 6 : query.period === 'weekly' ? 27 : 89, company.timezone);
    if (!isDateString(from) || !isDateString(to)) throw ApiError.badRequest('from and to must be YYYY-MM-DD');

    const employeeIds = await scopedEmployeeIds(auth, { teamId: query.teamId, employeeId: query.employeeId });
    const [summaries, users, teams] = await Promise.all([
      DailySummaryModel.find({ employeeId: { $in: employeeIds }, date: { $gte: from, $lte: to } }).lean(),
      UserModel.find({ _id: { $in: employeeIds } }).lean(),
      TeamModel.find().select('name').lean(),
    ]);

    const teamName = new Map(teams.map((t) => [String(t._id), t.name]));
    const userById = new Map(users.map((u) => [String(u._id), u]));

    const grouped = new Map<string, IDailySummary[]>();
    for (const summary of summaries) {
      const key = `${periodKey(summary.date, query.period)}::${String(summary.employeeId)}`;
      grouped.set(key, [...(grouped.get(key) ?? []), summary]);
    }

    const items = [...grouped.entries()]
      .map(([key, rows]) => {
        const [period, employeeId] = key.split('::');
        const user = userById.get(employeeId);
        const scored = rows.filter((r) => r.productivityScore !== null);
        return {
          period,
          employeeId,
          employeeName: user?.name ?? 'Unknown',
          teamName: user?.teamId ? (teamName.get(String(user.teamId)) ?? null) : null,
          productivityScore:
            scored.length > 0
              ? Math.round(scored.reduce((sum, r) => sum + (r.productivityScore ?? 0), 0) / scored.length)
              : null,
          activeSec: Math.round(rows.reduce((sum, r) => sum + r.activeSec + r.distractedSec, 0)),
          distractedSec: Math.round(rows.reduce((sum, r) => sum + r.distractedSec, 0)),
          idleSec: Math.round(rows.reduce((sum, r) => sum + r.idleSec, 0)),
          breakSec: Math.round(rows.reduce((sum, r) => sum + r.breakSec + r.offlineSec, 0)),
          trackedSec: Math.round(rows.reduce((sum, r) => sum + r.trackedSec, 0)),
          screenshots: rows.reduce((sum, r) => sum + r.screenshotCount, 0),
          days: rows.length,
        };
      })
      .sort((a, b) => (a.period === b.period ? b.activeSec - a.activeSec : a.period < b.period ? 1 : -1));

    if (query.format === 'csv') {
      const header = [
        'Period',
        'Employee',
        'Team',
        'Productivity score',
        'Active hours',
        'Distracted hours',
        'Idle hours',
        'Break hours',
        'Tracked hours',
        'Screenshots',
        'Days',
      ];
      const lines = [header.join(',')];
      for (const row of items) {
        lines.push(
          [
            row.period,
            row.employeeName,
            row.teamName,
            row.productivityScore,
            (row.activeSec / 3600).toFixed(2),
            (row.distractedSec / 3600).toFixed(2),
            (row.idleSec / 3600).toFixed(2),
            (row.breakSec / 3600).toFixed(2),
            (row.trackedSec / 3600).toFixed(2),
            row.screenshots,
            row.days,
          ]
            .map(csvCell)
            .join(','),
        );
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="productivity-${query.period}-${from}_to_${to}.csv"`);
      res.send(lines.join('\n'));
      return;
    }

    ok(res, { period: query.period, range: { from, to }, items });
  }),
);

export default router;
